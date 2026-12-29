/**
 * Settled-frame readability checks run by `etoki check` (and before every render).
 * Inspects the drawn display list at each Beat's settled frame in Node—no browser needed—and
 * reports small text, low contrast, overlapping text/Elements, out-of-frame text, empty Stages,
 * and duplicate Element ids.
 */
import { bounds, mixColour, textWidth, type Box, type DisplayNode, type Text } from '../display/list.ts';
import { drawContext, drawStage, movedTransform, pictureAt } from '../frame/frame.ts';
import { settledTime, stageArea, type Scene } from '../frame/scene.ts';
import type { ResolvedInstance, Stage } from '../stage/stage.ts';
import { seenOpacity } from '../stage/state.ts';
import { contrast } from '../styles/colour.ts';
import { kitOf } from '../styles/style.ts';

export interface ReadabilityOptions {
  /** Element or instance keys already reported by `bandProblems` for crossing into the caption band. */
  bandReported?: ReadonlySet<string>;
}

interface CollectedText {
  instId: string;
  elKey: string;
  preview: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  fill: string;
  fontSize: number;
  opacity: number;
  ownOpacity: number;
  fadingGroup: object | undefined;
  paintOrder: number;
  hasRim: boolean;
  dimmed: boolean;
  optOutSmallText: boolean;
  optOutContrast: boolean;
  optOutOverlap: boolean;
  optOutOutOfFrame: boolean;
  isMovedShrunk: boolean;
}

interface CollectedShape {
  elKey: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ground: string | undefined;
  opacity: number;
  ownOpacity: number;
  fadingGroup: object | undefined;
  paintOrder: number;
  optOutOverlap: boolean;
}

interface CollectedPicture {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  paintOrder: number;
}

const MIN_FONT_1080 = 24;
const MIN_CONTRAST = 3.0;
const OVERLAP_TOL = 4;
const EDGE_TOL = 2;
const UNKNOWN_LETTER = 0.6;

/** Named CSS colours commonly used in Components/Plugins. */
const NAMED_COLOURS: Readonly<Record<string, string>> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  cyan: '#00ffff',
  aqua: '#00ffff',
  magenta: '#ff00ff',
  fuchsia: '#ff00ff',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  orange: '#ffa500',
  purple: '#800080',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  navy: '#000080',
  teal: '#008080',
  lime: '#00ff00',
  maroon: '#800000',
  olive: '#808000',
};

const toHexByte = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');

/** Parse a CSS colour string into 6-digit `#rrggbb` + alpha (0..1), or undefined for `none`/gradients/unknown. */
function parseColour(raw: string): { hex: string; alpha: number } | undefined {
  const s = raw.trim().toLowerCase();
  if (s === '' || s === 'none' || s.startsWith('url(')) return undefined;
  if (s === 'transparent') return { hex: '#000000', alpha: 0 };
  if (s in NAMED_COLOURS) return { hex: NAMED_COLOURS[s]!, alpha: 1 };
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return { hex: `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`, alpha: 1 };
  }
  if (/^#[0-9a-f]{4}$/.test(s)) {
    return { hex: `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`, alpha: parseInt(`${s[4]}${s[4]}`, 16) / 255 };
  }
  if (/^#[0-9a-f]{6}$/.test(s)) {
    return { hex: s, alpha: 1 };
  }
  if (/^#[0-9a-f]{8}$/.test(s)) {
    return { hex: s.slice(0, 7), alpha: parseInt(s.slice(7, 9), 16) / 255 };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(s);
  if (rgb) {
    const hex = `#${toHexByte(Number(rgb[1]))}${toHexByte(Number(rgb[2]))}${toHexByte(Number(rgb[3]))}`;
    const alpha = rgb[4] === undefined ? 1 : Math.min(1, Math.max(0, Number(rgb[4]) / (rgb[5] === '%' ? 100 : 1)));
    return { hex, alpha };
  }
  return undefined;
}

function previewText(lines: readonly string[]): string {
  const joined = lines.map((l) => l.trim()).filter(Boolean).join(' ');
  return joined.length <= 40 ? joined : `${joined.slice(0, 37)}...`;
}

function intersects(x0: number, y0: number, x1: number, y1: number, box: Box): boolean {
  return x1 >= box.x && x0 <= box.x + box.width && y1 >= box.y && y0 <= box.y + box.height;
}

function covers(shape: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): boolean {
  return x >= shape.x0 && x <= shape.x1 && y >= shape.y0 && y <= shape.y1;
}

function transformBox(box: Box, tx: number, ty: number, scale: number) {
  return {
    x0: tx + box.x * scale,
    y0: ty + box.y * scale,
    x1: tx + (box.x + box.width) * scale,
    y1: ty + (box.y + box.height) * scale,
  };
}

/**
 * Width of one already-dressed line of text. In a Style, `dress()` has already applied
 * casing, fit-scaling, and `look.size`/`look.headingSize` to `node.fontSize`, so we sum
 * the font's letter fractions times `node.fontSize` directly.
 */
function dressedLineWidth(line: string, node: Text, scene: Scene): number {
  const style = scene.style;
  if (style === undefined) return textWidth(line, node.fontSize, node.fontWeight);
  const letters = node.fontWeight === 600 ? style.letters.heading : style.letters.body;
  let sum = 0;
  for (const ch of line) sum += letters[ch] ?? UNKNOWN_LETTER;
  return sum * node.fontSize;
}

/** Ink-tight bounding box of a dressed `Text` node in Stage coordinates. */
function textInkBox(node: Text, scene: Scene, tx: number, ty: number, scale: number) {
  const w = Math.max(0, ...node.lines.map((line) => dressedLineWidth(line, node, scene)));
  const align = node.align ?? 'start';
  const lx0 = align === 'middle' ? node.x - w / 2 : align === 'end' ? node.x - w : node.x;
  const lineHeight = node.lineHeight ?? node.fontSize * 1.25;
  const top = node.y - node.fontSize * 0.72;
  const last = node.lines.at(-1) ?? '';
  const descent = /[gjpqy,;()[\]{}|_]/.test(last) ? node.fontSize * 0.2 : node.fontSize * 0.04;
  const bottom = node.y + lineHeight * (node.lines.length - 1) + descent;
  let x0 = lx0;
  let y0 = top;
  let x1 = lx0 + w;
  let y1 = bottom;
  if (node.turn) {
    const rad = (node.turn * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const corners: [number, number][] = [
      [lx0, top],
      [lx0 + w, top],
      [lx0 + w, bottom],
      [lx0, bottom],
    ];
    const rotated = corners.map(([px, py]) => {
      const dx = px - node.x;
      const dy = py - node.y;
      return [node.x + dx * cos - dy * sin, node.y + dx * sin + dy * cos] as const;
    });
    x0 = Math.min(...rotated.map((p) => p[0]));
    y0 = Math.min(...rotated.map((p) => p[1]));
    x1 = Math.max(...rotated.map((p) => p[0]));
    y1 = Math.max(...rotated.map((p) => p[1]));
  }
  return transformBox({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, tx, ty, scale);
}

/** Count `node.id` occurrences in a Component's raw display list, skipping completely invisible branches. */
function countRawIds(node: DisplayNode, counts: Map<string, number>): void {
  if (node.opacity === 0) return;
  if (node.id !== undefined) counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
  if (node.kind === 'group') {
    for (const child of node.children) countRawIds(child, counts);
  }
}

function isRimPair(prev: DisplayNode | undefined, cur: Text): boolean {
  return (
    prev?.kind === 'text' &&
    prev.decorative === true &&
    prev.stroke !== undefined &&
    prev.x === cur.x &&
    prev.y === cur.y &&
    prev.lines.length === cur.lines.length &&
    prev.lines.every((line, i) => line === cur.lines[i])
  );
}

/** Inspect every Beat's settled frame and return all readability and structural problems found. */
export function readabilityProblems(scene: Scene, stage: Stage, options: ReadabilityOptions = {}): string[] {
  const problems: string[] = [];
  const reportedDup = new Set<string>();
  const reportedSmall = new Set<string>();
  const reportedContrast = new Set<string>();
  const reportedOutOfFrame = new Set<string>();
  const reportedOverlap = new Set<string>();
  const bandReported = options.bandReported;

  // 1. Static duplicate Element declarations (cannot be opted out).
  for (const inst of stage.instances) {
    const counts = new Map<string, number>();
    for (const el of inst.elements) counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
    for (const [id, count] of counts) {
      if (count > 1) {
        problems.push(`stage "${inst.id}": Element id "${id}" is declared ${count} times by Component "${inst.component.type}"; every Element id must be unique`);
      }
    }
  }

  const area = stageArea(scene.output);
  const kit = kitOf(scene);
  const minFont = MIN_FONT_1080 * (scene.output.height / 1080);

  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      const time = settledTime(beat, scene.output.fps);
      const boxes = new Map<string, Box>();
      const dressedNodes = drawStage(scene, stage, time, boxes);
      const view = stage.cameraAt(time, area, (key) => boxes.get(key));
      const cameraScale = area.width / Math.max(view.width, 1e-6);

      let hasVisibleDrawing = false;
      let paintOrder = 0;
      const texts: CollectedText[] = [];
      const shapes: CollectedShape[] = [];
      const pictures: CollectedPicture[] = [];

      const checkRuntimeDuplicates = (inst: ResolvedInstance) => {
        const raw = inst.component.draw(drawContext(scene, stage, inst, time));
        const counts = new Map<string, number>();
        countRawIds(raw, counts);
        for (const [id, count] of counts) {
          if (count <= 1) continue;
          const dupKey = `${inst.id}:${id}`;
          if (reportedDup.has(dupKey)) continue;
          reportedDup.add(dupKey);
          problems.push(`beat "${beat.id}": "${inst.id}" draws Element id "${id}" ${count} times; every Element id in a Component must be unique`);
        }
      };

      stage.instances.forEach((inst, i) => {
        const instState = stage.stateAt(inst.id, time);
        const instOpacity = seenOpacity(instState);
        if (instOpacity <= 0) return;

        // Surface instances live on their host's picture, not on the Stage directly,
        // but we still check them for duplicate Element ids.
        checkRuntimeDuplicates(inst);
        if (inst.on !== undefined) return;

        const moved = movedTransform(scene, stage, inst, time);
        const isMovedShrunk = moved !== undefined && moved.scale < 1;
        const checks = inst.component.checks;
        const optOutSmallText = checks?.smallText === false;
        const optOutContrast = checks?.contrast === false;
        const optOutOverlap = checks?.overlap === false;
        const optOutOutOfFrame = checks?.outOfFrame === false;

        const pic = pictureAt(scene, stage, inst, time);
        if (pic !== undefined) {
          const picBox = moved === undefined ? pic.box : { x: moved.x + pic.box.x * moved.scale, y: moved.y + pic.box.y * moved.scale, width: pic.box.width * moved.scale, height: pic.box.height * moved.scale };
          const tbox = transformBox(picBox, 0, 0, 1);
          if (intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
          pictures.push({ ...tbox, paintOrder: paintOrder++ });
        }

        const walk = (
          node: DisplayNode,
          elKey: string,
          parentOpacity: number,
          fadingGroup: object | undefined,
          tx: number,
          ty: number,
          scale: number,
          decorative: boolean,
          parentDimmed: boolean,
          hasRim: boolean,
        ) => {
          const op = parentOpacity * (node.opacity ?? 1);
          if (op <= 0) return;

          const curKey = node.id ?? elKey;
          const dimmed = node.id !== undefined ? stage.stateAt(node.id, time).dim > 0 : parentDimmed;

          if (node.kind === 'group') {
            const t = node.transform;
            const ns = scale * (t?.scale ?? 1);
            const nx = tx + (t?.x ?? 0) * scale;
            const ny = ty + (t?.y ?? 0) * scale;
            const isDec = decorative || node.decorative === true;
            const nextFading = (node.opacity ?? 1) < 1 ? node : fadingGroup;
            node.children.forEach((child, idx) => {
              const rim = child.kind === 'text' && isRimPair(node.children[idx - 1], child);
              walk(child, curKey, op, nextFading, nx, ny, ns, isDec, dimmed, rim);
            });
            return;
          }

          const order = paintOrder++;

          if (node.kind === 'text') {
            const blank = node.lines.every((l) => l.trim() === '');
            if (blank) return;
            const box = textInkBox(node, scene, tx, ty, scale);
            if (intersects(box.x0, box.y0, box.x1, box.y1, view)) hasVisibleDrawing = true;
            if (decorative || node.decorative === true) return;
            texts.push({
              instId: inst.id,
              elKey: curKey,
              preview: previewText(node.lines),
              ...box,
              fill: node.fill ?? '#000000',
              fontSize: node.fontSize * scale,
              opacity: op,
              ownOpacity: node.opacity ?? 1,
              fadingGroup,
              paintOrder: order,
              hasRim,
              dimmed,
              optOutSmallText,
              optOutContrast,
              optOutOverlap,
              optOutOutOfFrame,
              isMovedShrunk,
            });
            return;
          }

          if (node.kind === 'art') {
            if (node.svg === '') return;
            const tbox = transformBox(node.box, tx, ty, scale);
            if (intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
            if (node.ground !== undefined && tbox.x1 > tbox.x0 && tbox.y1 > tbox.y0 && op > 0.1) {
              shapes.push({ elKey: curKey, ...tbox, ground: node.ground, opacity: op, ownOpacity: node.opacity ?? 1, fadingGroup, paintOrder: order, optOutOverlap });
            }
            return;
          }

          const rawBox = bounds(node);
          if (rawBox === undefined) return;
          const tbox = transformBox(rawBox, tx, ty, scale);

          if (node.kind === 'line') {
            if (node.points.length >= 2 && (node.stroke !== undefined || node.fill !== undefined)) {
              if (intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
            }
            return;
          }

          if (node.kind === 'path') {
            if (node.d.trim() !== '' && (node.stroke !== undefined || node.fill !== undefined)) {
              if (intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
            }
            return;
          }

          if (node.kind === 'rect' || node.kind === 'ellipse') {
            const hasFill = node.fill !== undefined && node.fill !== 'none';
            const hasStroke = node.stroke !== undefined && node.stroke !== 'none';
            if ((hasFill || hasStroke) && intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
            if (hasFill && tbox.x1 > tbox.x0 && tbox.y1 > tbox.y0 && op > 0.1) {
              shapes.push({ elKey: curKey, ...tbox, ground: node.fill, opacity: op, ownOpacity: node.opacity ?? 1, fadingGroup, paintOrder: order, optOutOverlap });
            }
          }
        };

        const root = dressedNodes[i]!;
        walk(root, inst.id, 1, undefined, 0, 0, 1, false, false, false);
      });

      // 2. Empty Stage check.
      if (!hasVisibleDrawing) {
        problems.push(
          `beat "${beat.id}": the Stage is empty at the end of the Beat; show a Component or Element (set visible: true or add an appear Cue) so the viewer does not pause on a blank frame`,
        );
        continue;
      }

      // 3. Small text, low contrast, and out-of-frame checks.
      const defaultBg = parseColour(scene.theme.background)?.hex ?? '#ffffff';
      for (const tx of texts) {
        const inView = intersects(tx.x0, tx.y0, tx.x1, tx.y1, view);

        if (inView && !tx.optOutSmallText && !tx.isMovedShrunk) {
          const effectiveSize = tx.fontSize * cameraScale;
          if (effectiveSize < minFont - 0.05) {
            const key = `${tx.instId}:${tx.preview}`;
            if (!reportedSmall.has(key)) {
              reportedSmall.add(key);
              problems.push(
                `beat "${beat.id}": "${tx.instId}" draws text "${tx.preview}" at ${effectiveSize.toFixed(1)} px (minimum readable size is ${Math.round(minFont)} px for ${scene.output.width}×${scene.output.height}); increase its fontSize or give the Component more room`,
              );
            }
          }
        }

        if (inView && !tx.optOutContrast && !tx.dimmed) {
          const parsedFg = parseColour(tx.fill);
          if (parsedFg !== undefined) {
            let behind = defaultBg;
            let skipOverPicture = false;
            let fgOpacity = tx.opacity;
            if (tx.hasRim) {
              behind = parseColour(kit.look.paper)?.hex ?? defaultBg;
            } else {
              const cx = (tx.x0 + tx.x1) / 2;
              const cy = (tx.y0 + tx.y1) / 2;
              let lastPictureOrder = -1;
              for (const pic of pictures) {
                if (pic.paintOrder < tx.paintOrder && covers(pic, cx, cy) && pic.paintOrder > lastPictureOrder) {
                  lastPictureOrder = pic.paintOrder;
                }
              }
              const sharedFadingBacking =
                tx.fadingGroup !== undefined &&
                shapes.some((sh) => sh.paintOrder < tx.paintOrder && sh.ground !== undefined && covers(sh, cx, cy) && sh.fadingGroup === tx.fadingGroup);
              let lastBackingOrder = -1;
              for (const sh of shapes) {
                if (sh.paintOrder >= tx.paintOrder || sh.ground === undefined || !covers(sh, cx, cy)) continue;
                const parsedBg = parseColour(sh.ground);
                if (parsedBg === undefined) continue;
                const shapeOpacity = sharedFadingBacking && sh.fadingGroup === tx.fadingGroup ? sh.ownOpacity : sh.opacity;
                behind = mixColour(behind, parsedBg.hex, parsedBg.alpha * shapeOpacity);
                lastBackingOrder = sh.paintOrder;
              }
              if (sharedFadingBacking) fgOpacity = tx.ownOpacity;
              skipOverPicture = lastPictureOrder > lastBackingOrder;
            }
            if (!skipOverPicture) {
              const fg = mixColour(behind, parsedFg.hex, parsedFg.alpha * fgOpacity);
              const ratio = contrast(fg, behind);
              if (ratio < MIN_CONTRAST - 0.01) {
                const key = `${tx.instId}:${tx.preview}`;
                if (!reportedContrast.has(key)) {
                  reportedContrast.add(key);
                  problems.push(
                    `beat "${beat.id}": "${tx.instId}" draws text "${tx.preview}" with low contrast (${ratio.toFixed(2)}:1 against ${behind}, minimum is ${MIN_CONTRAST.toFixed(1)}:1); use a higher-contrast fill or backing surface`,
                  );
                }
              }
            }
          }
        }

        if (!tx.optOutOutOfFrame) {
          const edges: [string, number][] = [
            ['left', area.x - tx.x0],
            ['top', area.y - tx.y0],
            ['right', tx.x1 - (area.x + area.width)],
            ['bottom', bandReported?.has(tx.elKey) || bandReported?.has(tx.instId) ? 0 : tx.y1 - (area.y + area.height)],
          ];
          const [edge, overshoot] = edges.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
          if (overshoot > EDGE_TOL) {
            const key = `${tx.instId}:${tx.preview}:${edge}`;
            if (!reportedOutOfFrame.has(key)) {
              reportedOutOfFrame.add(key);
              problems.push(
                `beat "${beat.id}": "${tx.instId}" draws text "${tx.preview}" outside the Stage (${Math.round(overshoot)} px past the ${edge} edge); shorten the text, reduce fontSize, or adjust its position`,
              );
            }
          }
        }
      }

      // 4. Text-vs-text overlaps.
      for (let i = 0; i < texts.length; i++) {
        const a = texts[i]!;
        if (a.optOutOverlap || !intersects(a.x0, a.y0, a.x1, a.y1, view)) continue;
        for (let j = i + 1; j < texts.length; j++) {
          const b = texts[j]!;
          if (b.optOutOverlap || !intersects(b.x0, b.y0, b.x1, b.y1, view)) continue;
          const ox = (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * cameraScale;
          const oy = (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) * cameraScale;
          if (ox <= OVERLAP_TOL || oy <= OVERLAP_TOL) continue;
          const pair = [`${a.elKey}:${a.preview}`, `${b.elKey}:${b.preview}`].sort().join('||');
          if (reportedOverlap.has(pair)) continue;
          reportedOverlap.add(pair);
          problems.push(
            `beat "${beat.id}": text "${a.preview}" (in "${a.instId}") overlaps text "${b.preview}" (in "${b.instId}") by ${Math.round(ox)}×${Math.round(oy)} px; adjust positions, shorten labels, or increase spacing`,
          );
        }
      }

      // 5. Text-vs-foreign-Element shape overlaps.
      for (const tx of texts) {
        if (tx.optOutOverlap || !intersects(tx.x0, tx.y0, tx.x1, tx.y1, view)) continue;
        for (const sh of shapes) {
          if (tx.elKey === sh.elKey || sh.optOutOverlap) continue;
          // A shape drawn behind the text that completely encloses it is a background container (e.g. a lane band).
          const encloses = sh.paintOrder < tx.paintOrder && sh.x0 <= tx.x0 + 2 && sh.y0 <= tx.y0 + 2 && sh.x1 >= tx.x1 - 2 && sh.y1 >= tx.y1 - 2;
          if (encloses) continue;
          const ox = (Math.min(tx.x1, sh.x1) - Math.max(tx.x0, sh.x0)) * cameraScale;
          const oy = (Math.min(tx.y1, sh.y1) - Math.max(tx.y0, sh.y0)) * cameraScale;
          if (ox <= OVERLAP_TOL || oy <= OVERLAP_TOL) continue;
          const key = `sh::${tx.elKey}:${tx.preview}::${sh.elKey}`;
          if (reportedOverlap.has(key)) continue;
          reportedOverlap.add(key);
          problems.push(
            `beat "${beat.id}": text "${tx.preview}" (in "${tx.elKey}") overlaps Element "${sh.elKey}" by ${Math.round(ox)}×${Math.round(oy)} px; adjust positions or give each Element more room`,
          );
        }
      }
    }
  }

  return problems;
}
