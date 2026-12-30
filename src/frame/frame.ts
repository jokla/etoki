import { captions as captionList, type Caption } from '../captions/vtt.ts';
import type { ComponentRegistry, DrawContext, Picture } from '../components/component.ts';
import { arrowMarkerId, bounds, escape, num, toSvg, wrapText, type Box, type DisplayNode, type Group } from '../display/list.ts';
import { sceneComponents } from '../plugins/plugin.ts';
import { ProjectError } from '../project/problems.ts';
import { resolveStage, type ResolvedInstance, type Stage } from '../stage/stage.ts';
import { DIMMED, seenOpacity } from '../stage/state.ts';
import { dress } from '../styles/dress.ts';
import { kitOf } from '../styles/style.ts';
import { areaBox, captionBand, stageArea, type Scene } from './scene.ts';

export interface FrameOptions {
  /** Draw the caption text (default true). The band is reserved either way. */
  captions?: boolean;
  /** `@font-face` rules to embed (fonts as data URIs), built once per render. */
  fontFaceCss?: string;
  /**
   * Leave the groups of instances that are hidden empty, for the Presentation, which draws every frame while it is
   * watched: a Script holds the diagrams of all its Beats, and mostly shows one. It looks the same.
   */
  seenOnly?: boolean;
}

/** Draws the frame at `time` seconds as a complete SVG document. */
export type FrameFunction = (time: number, options?: FrameOptions) => string;

const CAPTION_FONT = 44;
const CAPTION_LINE = 56;

/** A picture within a frame: what its Component's painter draws, and how the frame shows it. */
export interface PictureLayer {
  kind: 'picture';
  /** The stage instance showing it. */
  instance: string;
  /** Its Component type, which names the painter. */
  component: string;
  /** What to show (`Picture.data`). */
  data: unknown;
  /** Where it goes in frame pixels, with the camera applied; may reach outside `clip`. */
  box: Box;
  /** Where it goes in stage coordinates, before the camera. */
  stageBox: Box;
  /** The stage area in frame pixels; nothing of the picture shows outside it. */
  clip: Box;
  /** 0..1, from appear, hide and dim. */
  opacity: number;
  /** Moved out of the way (`move`), and small there: company for what is explained, not what a presenter wants to turn. */
  aside?: true;
  /** Drawn in the project's Style (`Picture.styled`). */
  styled?: true;
  /** The pictures of other instances drawn on its elements (`on`), each while it is seen; absent when there are none. */
  surfaces?: SurfaceLayer[];
}

/** A picture drawn on an element of another instance's picture, such as Footage on a Part. */
export interface SurfaceLayer {
  /** The element it is drawn on. */
  element: string;
  /** The stage instance whose picture it is. */
  instance: string;
  /** Its Component type, which names the painter. */
  component: string;
  /** What to show (`Picture.data`). */
  data: unknown;
  /** Degrees, clockwise, to turn it on the element. */
  turn: 0 | 90 | 180 | 270;
  /** 0..1, from appear, hide and dim. */
  opacity: number;
}

/** A moved picture is aside when it takes up less than this share of the stage. */
const ASIDE = 0.1;

/** A frame's layers, bottom first: complete SVG documents the size of the frame, with pictures between them. */
export type FrameLayer = { kind: 'svg'; svg: string } | PictureLayer;

/**
 * The frame function. Prepare a Scene once (resolve the stage, split captions) and return the pure
 * frame function: same Scene, time and options give the same SVG, in Node or a browser.
 * Pictures are pixels, so they are not in this SVG; `layerRenderer` gives them too.
 *
 * Every addressable element is drawn with `data-etoki-id` (its canonical id),
 * `data-etoki-visibility` (hidden | showing | visible | hiding), `data-etoki-emphasis`
 * (normal | highlighted | dimmed: where its emphasis is heading), `data-etoki-highlight` and
 * `data-etoki-dim` (0..1 progress), `data-etoki-pulse` (0..1..0, only while pulsing),
 * `data-etoki-flow` (0..1 token position, only while flowing) and `data-etoki-box`
 * ("x y width height" in stage coordinates, which are frame pixels when the camera is home).
 * The stage is a nested `<svg data-etoki-role="stage">` over the area above the caption
 * band; its `viewBox` is the camera (`focus`), so the caption band never moves. The caption band is the group with
 * `data-etoki-role="caption-band"`.
 *
 * Components are the core ones plus those of the Plugins the Scene carries, unless a
 * registry is given. Throws ProjectError if the stage does not resolve (loadProject
 * reports this earlier).
 */
export function frameRenderer(scene: Scene, registry: ComponentRegistry = sceneComponents(scene.plugins)): FrameFunction {
  const prepare = framePreparer(scene, registry);
  return (time, options = {}) => {
    const { nodes, svg } = prepare(time, options);
    return svg(nodes, { background: true, band: true });
  };
}

/**
 * The frame function for a renderer that can also draw pictures: the frame as layers. A frame
 * without pictures is one layer, the same SVG `frameRenderer` gives. Otherwise each picture sits
 * at its instance's place in stage order, under what the instance draws itself, and the last
 * layer is an SVG that ends with the caption band.
 */
export function layerRenderer(scene: Scene, registry: ComponentRegistry = sceneComponents(scene.plugins)): (time: number, options?: FrameOptions) => FrameLayer[] {
  const prepare = framePreparer(scene, registry);
  return (time, options = {}) => {
    const { stage, nodes, view, svg } = prepare(time, options);
    const area = stageArea(scene.output);
    const layers: FrameLayer[] = [];
    let pending: DisplayNode[] = [];
    stage.instances.forEach((inst, i) => {
      // Drawn on another instance's picture, so not by itself.
      if (inst.on !== undefined) return;
      const opacity = seenOpacity(stage.stateAt(inst.id, time));
      const picture = opacity > 0 ? pictureOf(scene, stage, inst, time) : undefined;
      if (picture !== undefined) {
        const surfaces = surfacesOf(scene, stage, inst, time);
        if (pending.length > 0 || layers.length === 0) layers.push({ kind: 'svg', svg: svg(pending, { background: layers.length === 0, band: false }) });
        pending = [];
        const scale = area.width / view.width;
        const moved = movedBy(scene, stage, inst, time);
        const box = placed(picture.box, moved);
        layers.push({
          kind: 'picture',
          instance: inst.id,
          component: inst.component.type,
          data: picture.data,
          box: { x: area.x + (box.x - view.x) * scale, y: area.y + (box.y - view.y) * scale, width: box.width * scale, height: box.height * scale },
          stageBox: box,
          clip: area,
          opacity,
          ...(moved !== undefined && box.width * box.height < ASIDE * area.width * area.height ? { aside: true } : {}),
          ...(picture.styled === true ? { styled: true } : {}),
          ...(surfaces.length > 0 ? { surfaces } : {}),
        });
      }
      pending.push(nodes[i]!);
    });
    const untouched = layers.flatMap((layer) => (layer.kind === 'picture' && layer.styled !== true ? [layer] : []));
    layers.push({ kind: 'svg', svg: svg(pending, { background: layers.length === 0, band: true, untouched }) });
    return layers;
  };
}

/** What both frame functions share: draw the stage at a time, and write some of its nodes as an SVG the size of the frame. */
function framePreparer(scene: Scene, registry: ComponentRegistry) {
  const resolved = resolveStage(scene, registry);
  if (!resolved.ok) throw new ProjectError(resolved.problems);
  const stage = resolved.stage;
  const captions = captionList(scene.timeline);
  const { width, height } = scene.output;
  const kit = kitOf(scene);
  // What a Style puts behind and over everything is the same in every frame.
  const { backdrop, over } = !kit.styled ? { backdrop: `<rect width="${width}" height="${height}" fill="${escape(scene.theme.background)}"/>`, over: '' } : { backdrop: kit.material.backdrop(kit.look, width, height), over: kit.material.over?.(kit.look, width, height) ?? '' };

  return (time: number, options: FrameOptions) => {
    const drawCaptions = options.captions ?? true;
    const boxes = new Map<string, Box>();
    const nodes = drawStage(scene, stage, time, boxes, { seenOnly: options.seenOnly ?? false });
    const annotate = (key: string) => {
      const state = stage.stateAt(key, time);
      const box = boxes.get(key);
      return {
        'data-etoki-visibility': state.visibility,
        'data-etoki-emphasis': state.emphasis,
        'data-etoki-highlight': num(state.highlight),
        'data-etoki-dim': num(state.dim),
        ...(state.pulse > 0 ? { 'data-etoki-pulse': num(state.pulse) } : {}),
        ...(state.flow !== undefined ? { 'data-etoki-flow': num(state.flow) } : {}),
        ...(box !== undefined ? { 'data-etoki-box': `${num(box.x)} ${num(box.y)} ${num(box.width)} ${num(box.height)}` } : {}),
      };
    };
    const area = stageArea(scene.output);
    // The camera may look at, or come from, what is hidden.
    const boxOf = (key: string): Box | undefined => {
      const hidden = boxes.has(key) ? undefined : stage.instances.find(({ id }) => key === id || key.startsWith(`${id}.`));
      if (hidden !== undefined) drawInstance(scene, stage, hidden, time, boxes);
      return boxes.get(key);
    };
    const view = stage.cameraAt(time, area, boxOf);
    const svg = (shown: readonly DisplayNode[], parts: { background: boolean; band: boolean; untouched?: readonly PictureLayer[] }): string => {
      const arrows = new Set<string>();
      const body =
        `<svg data-etoki-role="stage" x="${num(area.x)}" y="${num(area.y)}" width="${num(area.width)}" height="${num(area.height)}" viewBox="${num(view.x)} ${num(view.y)} ${num(view.width)} ${num(view.height)}" overflow="hidden">` +
        shown.map((n) => toSvg(n, annotate, arrows)).join('') +
        `</svg>`;
      const arrowMarkers = [...arrows]
        .map(
          (colour) =>
            `<marker id="${arrowMarkerId(colour)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${escape(colour)}"/></marker>`,
        )
        .join('');
      const band = parts.band ? captionBandSvg(scene, drawCaptions ? captionAt(captions, time) : undefined, time) : '';
      const style = options.fontFaceCss ? `<style>${options.fontFaceCss}</style>` : '';
      return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${escape(scene.theme.font)}, sans-serif">` +
        style +
        `<defs><marker id="etoki-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker>${arrowMarkers}</defs>` +
        (parts.background ? backdrop : '') +
        body +
        (parts.band && over !== '' ? besidePictures(over, parts.untouched ?? [], width, height) : '') +
        band +
        `</svg>`
      );
    };
    return { stage, nodes, view, svg };
  };
}

/**
 * What an instance draws over its picture (`Component.picture`), drawn for data other than the
 * Script's: what the picture shows in the Presentation once turned by hand (`DrawContext.shown`).
 * Gives what goes inside each of its groups with the role `over-picture`, in their order, as SVG.
 */
export function overPictureRenderer(scene: Scene, registry: ComponentRegistry = sceneComponents(scene.plugins)): (time: number, instance: string, shown: unknown) => string[] {
  const resolved = resolveStage(scene, registry);
  if (!resolved.ok) throw new ProjectError(resolved.problems);
  const { stage } = resolved;
  return (time, instance, shown) => {
    const inst = stage.instances.find((i) => i.id === instance);
    if (inst === undefined) return [];
    const over = (node: DisplayNode): string[] => {
      if (node.role === 'over-picture') return [node.kind === 'group' ? node.children.map((child) => toSvg(child)).join('') : ''];
      return node.kind === 'group' ? node.children.flatMap(over) : [];
    };
    return over(dress(inst.component.draw({ ...drawContext(scene, stage, inst, time), shown }), kitOf(scene), { icons: scene.icons, key: inst.id }));
  };
}

/**
 * When each Beat's last animation ends, by Beat id, in seconds on the Script's clock. The
 * Presentation settles a Beat there. Throws ProjectError if the stage does not resolve.
 */
export function animationEnds(scene: Scene, registry: ComponentRegistry = sceneComponents(scene.plugins)): Map<string, number> {
  const resolved = resolveStage(scene, registry);
  if (!resolved.ok) throw new ProjectError(resolved.problems);
  const { stage } = resolved;
  return new Map(scene.timeline.chapters.flatMap((c) => c.beats).map((b) => [b.id, stage.animationEnd(b.id)]));
}

/** The box of every addressable element (canonical id) as laid out at `time`, in frame pixels, but for those of which nothing is drawn then, such as a node of another Version. */
export function elementBoxes(scene: Scene, stage: Stage, time: number): Map<string, Box> {
  const boxes = new Map<string, Box>();
  const leaveOut = (node: DisplayNode): void => {
    if (node.opacity === 0 && node.id !== undefined) boxes.delete(node.id);
    if (node.kind === 'group') node.children.forEach(leaveOut);
  };
  drawStage(scene, stage, time, boxes).forEach((inst) => inst.kind === 'group' && inst.children.forEach(leaveOut));
  return boxes;
}

/** The pictures drawn on an instance's elements at `time`, of those instances that are seen then. */
function surfacesOf(scene: Scene, stage: Stage, host: ResolvedInstance, time: number): SurfaceLayer[] {
  return stage.instances.flatMap((inst): SurfaceLayer[] => {
    if (inst.on?.instance !== host.id) return [];
    const opacity = seenOpacity(stage.stateAt(inst.id, time));
    const picture = opacity > 0 ? pictureOf(scene, stage, inst, time) : undefined;
    if (picture === undefined) return [];
    const { element, turn } = inst.on;
    return [{ element, instance: inst.id, component: inst.component.type, data: picture.data, turn, opacity }];
  });
}

/** What a Component is given to draw an instance at `time`. */
export function drawContext(scene: Scene, stage: Stage, inst: ResolvedInstance, time: number): DrawContext<any> {
  const key = (elementId?: string) => (elementId === undefined ? inst.id : `${inst.id}.${elementId}`);
  return {
    id: inst.id,
    params: inst.params,
    model: inst.model,
    area: areaBox(inst.area, stageArea(scene.output)),
    state: (elementId, at = time) => stage.stateAt(key(elementId), at),
    cues: (elementId) => stage.cuesAt(key(elementId), time),
    time,
    theme: scene.theme,
    ...(scene.style !== undefined ? { style: scene.style } : {}),
    since: (elementId) => stage.sinceAppeared(key(elementId), time),
    media: scene.media ?? {},
    ...(scene.sources !== undefined ? { sources: scene.sources } : {}),
    surfaces: stage.instances.flatMap((other) => (other.on?.instance === inst.id ? [other.on.element] : [])),
  };
}

/** How an instance's drawing, laid out in its own area, goes to where the instance is at `time`; undefined when that is its own area. */
export function movedTransform(scene: Scene, stage: Stage, inst: ResolvedInstance, time: number): Required<NonNullable<Group['transform']>> | undefined {
  return movedBy(scene, stage, inst, time);
}

/** How an instance's drawing, laid out in its own area, goes to where the instance is at `time`; undefined when that is its own area. */
function movedBy(scene: Scene, stage: Stage, inst: ResolvedInstance, time: number): Required<NonNullable<Group['transform']>> | undefined {
  const boxOf = (area: ResolvedInstance['area']) => areaBox(area, stageArea(scene.output));
  const home = boxOf(inst.area);
  const now = stage.boxAt(inst, time, boxOf);
  if (now.x === home.x && now.y === home.y && now.width === home.width) return undefined;
  const scale = now.width / home.width;
  return { x: now.x - home.x * scale, y: now.y - home.y * scale, scale };
}

const placed = (box: Box, by: ReturnType<typeof movedBy>): Box => (by === undefined ? box : { x: by.x + box.x * by.scale, y: by.y + box.y * by.scale, width: box.width * by.scale, height: box.height * by.scale });

/** What `pictureOf` last gave for each instance: a frame asks for it twice, and an Assembly takes a while to work out. */
const lastPicture = new WeakMap<ResolvedInstance, { time: number; picture: Picture | undefined }>();

/** The picture an instance shows at `time`, if its Component draws one. */
export function pictureAt(scene: Scene, stage: Stage, inst: ResolvedInstance, time: number): Picture | undefined {
  return pictureOf(scene, stage, inst, time);
}

/** The picture an instance shows at `time`, if its Component draws one. */
function pictureOf(scene: Scene, stage: Stage, inst: ResolvedInstance, time: number): Picture | undefined {
  if (inst.component.picture === undefined) return undefined;
  const last = lastPicture.get(inst);
  if (last?.time === time) return last.picture;
  const picture = inst.component.picture(drawContext(scene, stage, inst, time));
  lastPicture.set(inst, { time, picture });
  return picture;
}

/** Draw every instance, or leave the hidden ones empty (`seenOnly`), in the project's Style or `plainly`, in shapes alone. `boxes` gets the box of all that is drawn. */
export function drawStage(scene: Scene, stage: Stage, time: number, boxes: Map<string, Box>, { plainly = false, seenOnly = false }: { plainly?: boolean; seenOnly?: boolean } = {}): DisplayNode[] {
  return stage.instances.map((inst) => (seenOnly && seenOpacity(stage.stateAt(inst.id, time)) === 0 ? { kind: 'group', id: inst.id, opacity: 0, children: [] } : drawInstance(scene, stage, inst, time, boxes, plainly)));
}

/** Draw one instance, applying visibility and qualifying element ids. */
function drawInstance(scene: Scene, stage: Stage, inst: ResolvedInstance, time: number, boxes: Map<string, Box>, plainly = false): DisplayNode {
  const kit = kitOf(scene);
  const declared = new Set(inst.elements.map((e) => e.id));
  const moved = inst.on === undefined ? movedBy(scene, stage, inst, time) : undefined;
  const drawn = inst.component.draw(drawContext(scene, stage, inst, time));
  // A nested element is seen at its own dim level, not its container's too, so `dim` on a
  // block inside a lane keeps the block clear while the lane fades. An element holding other
  // elements therefore passes its dim fade down (`fade`) to its own shapes instead of
  // fading as a group; SVG opacity cannot brighten a child again.
  const holdsElements = (node: DisplayNode): boolean =>
    node.kind === 'group' && node.children.some((c) => (c.id !== undefined && declared.has(c.id)) || holdsElements(c));
  const qualify = (node: DisplayNode, fade = 1): DisplayNode => {
    let out = node;
    let inner = fade;
    if (node.id !== undefined && declared.has(node.id)) {
      const key = `${inst.id}.${node.id}`;
      const state = stage.stateAt(key, time);
      const nested = holdsElements(node);
      inner = nested ? 1 - DIMMED * state.dim : 1;
      out = <DisplayNode>{ ...node, id: key, opacity: (node.opacity ?? 1) * (nested ? state.opacity : seenOpacity(state)) };
      const box = bounds(node);
      if (box !== undefined) boxes.set(key, placed(box, moved));
    } else {
      if (node.id !== undefined) {
        // Ids a Component did not declare are not addressable; drop them so ids stay meaningful.
        const { id: _undeclared, ...rest } = node;
        out = rest as DisplayNode;
      }
      // Shapes of a dimmed container (with no element inside them) take its fade here.
      if (fade !== 1 && !holdsElements(out)) {
        out = <DisplayNode>{ ...out, opacity: (out.opacity ?? 1) * fade };
        inner = 1;
      }
    }
    return out.kind === 'group' ? { ...out, children: out.children.map((child) => qualify(child, inner)) } : out;
  };
  const content = qualify(drawn);
  // One drawn on another instance takes up no place on the stage.
  const box = inst.on !== undefined ? undefined : (pictureOf(scene, stage, inst, time)?.box ?? bounds(content));
  if (box !== undefined) boxes.set(inst.id, placed(box, moved));
  const opacity = seenOpacity(stage.stateAt(inst.id, time));
  return { kind: 'group', id: inst.id, opacity, ...(moved !== undefined ? { transform: moved } : {}), children: [dress(content, kit, { icons: scene.icons, key: inst.id, opacity, plainly })] };
}

/** The caption on screen at `time`, if any. */
function captionAt(captions: readonly Caption[], time: number): Caption | undefined {
  return captions.find((c) => time >= c.start && time < c.end);
}

/** What a Style lays over the frame, but not over pictures that are not in the Style: a video stays as it was filmed. */
function besidePictures(over: string, pictures: readonly PictureLayer[], width: number, height: number): string {
  if (pictures.length === 0) return over;
  const holes = pictures.map(({ box, opacity }) => `<rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" fill="#000" fill-opacity="${num(opacity)}"/>`);
  return `<mask id="etoki-beside" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${holes.join('')}</mask><g mask="url(#etoki-beside)">${over}</g>`;
}

function captionBandSvg(scene: Scene, caption: Caption | undefined, time: number): string {
  const kit = kitOf(scene);
  const band = captionBand(scene.output);
  const attrs = `data-etoki-role="caption-band" data-etoki-box="${band.x} ${band.y} ${band.width} ${band.height}"`;
  if (caption === undefined) return `<g ${attrs}/>`;
  const lines = kit.styled ? kit.wrap(caption.text, band.width * 0.8, CAPTION_FONT) : wrapText(caption.text, band.width * 0.8, CAPTION_FONT);
  const centre = band.y + band.height / 2;
  const firstBaseline = centre - ((lines.length - 1) * CAPTION_LINE) / 2 + CAPTION_FONT * 0.35;
  // Karaoke: each word turns the accent colour as it is spoken and stays that colour. The
  // wrapped lines hold the caption's words in order (narration words never contain spaces),
  // so a running index matches each one to its timing. A Style has accents of its own to look at,
  // so there a word goes from faint to full ink instead.
  const [said, unsaid] = kit.styled ? [scene.theme.caption, ' fill-opacity="0.42"'] : [scene.theme.accent, ''];
  const full = kit.styled ? ' fill-opacity="1"' : '';
  const spoken = caption.words.findLastIndex((w) => w.start <= time);
  let next = 0;
  const x = num(band.width / 2);
  const body = lines
    .map((line, i) => {
      const words = line.split(' ').map((text) => {
        const index = next++;
        return index <= spoken ? `<tspan data-etoki-role="spoken-word" fill="${escape(said)}"${full}>${escape(text)}</tspan>` : escape(text);
      });
      return `<tspan x="${x}" dy="${i === 0 ? 0 : num(CAPTION_LINE)}">${words.join(' ')}</tspan>`;
    })
    .join('');
  return `<g ${attrs}><text x="${x}" y="${num(firstBaseline)}" font-size="${num(CAPTION_FONT * kit.look.size)}" text-anchor="middle" fill="${escape(scene.theme.caption)}"${unsaid}>${body}</text></g>`;
}
