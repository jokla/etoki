/**
 * Labels of Parts: SVG drawn over the picture, each with a leader line to a point of its Part
 * that can be seen. The `label` Cue shows and hides them; where they go is worked out from the
 * state of the picture at that moment, as plain maths, so labels follow the camera and the
 * explosion and are drawn without a browser.
 */
import { textWidth, type Box, type DisplayNode, type DrawContext, type Theme } from 'etoki';
import { corners, middle, sub, union } from './box.ts';
import { project, type Camera } from './camera.ts';
import { changeTo, cuesOn, extraWord, mixNumbers, valueAt } from './change.ts';
import type { Box3, PreparedAssembly, Vec3 } from './model.ts';
import { placed, pointAt } from './pose.ts';
import { isBefore } from './sight.ts';
import { boxNow, holdsPoint, solids, type Solid } from './space.ts';
import type { AssemblyState } from './state.ts';
import { beside, sweepAt, type Sweep } from './sweep.ts';

export const LABEL_ACTIONS = ['label'];

/** How far each Part's label is shown, 0..1, by the Parts' ids: `{drive label}` for one, `{device label}` for all, `off` to hide. */
export function labelsShown(context: DrawContext<unknown>): Record<string, number> {
  return Object.fromEntries(
    (context.model as PreparedAssembly).parts.map(({ name }) => {
      const told = cuesOn(context, [name], LABEL_ACTIONS).map(({ cue }) => changeTo(cue, cue.args.includes('off') ? 0 : 1));
      return [name, valueAt(0, told, context.time, mixNumbers)];
    }),
  );
}

/** What is wrong with the words of a `label` Cue, on the Assembly (`part` undefined) or a Part. */
export function checkLabel(part: string | undefined, args: readonly string[]): string | undefined {
  const words = args[0] === 'on' || args[0] === 'off' ? args.slice(1) : args;
  const extra = extraWord(words);
  const target = part ?? '...';
  return extra === undefined ? undefined : `"${extra}" is not something label takes; write {${target} label}, or {${target} label off}, and after it how long it takes, if you like (1s)`;
}

/** A Part as its label sees it. */
interface Labelled {
  text: string;
  /** Where the middle of its box is now. */
  centre: Vec3;
  /** 0..1: how far its label is shown, times how far the Part itself is. */
  shown: number;
}

/** A label laid out: where its leader line starts on the Part, and the box its words are in. */
export interface PlacedLabel {
  text: string;
  anchor: [number, number];
  box: Box;
  opacity: number;
  fontSize: number;
}

/** Of the picture's height, the size of the words, which shrink where many labels must fit. */
const FONT = 0.042;
/** What hides less than this is seen through: a Part faded in front of the viewed one, or xrayed. */
const SOLID = 0.5;

/** The labels of an Assembly, laid out over its picture in `area`; an empty group when none is shown. `stateOf` gives the state of the picture at a time, or, at Infinity, once all that was told so far has come to rest; it is only asked then. */
export function labelsOf(context: DrawContext<unknown>, stateOf: (time: number) => AssemblyState): DisplayNode {
  const shown = labelsShown(context);
  if (Object.values(shown).every((share) => share === 0)) return { kind: 'group', children: [] };
  return { kind: 'group', role: 'over-picture', children: placeLabels(context, stateOf(context.time), shown, stateOf(Infinity)).map((label) => labelNode(label, context.theme)) };
}

/** Where each shown label goes. `rest` is the state the picture is on its way to: it decides on which sides labels are, so that they do not change over and back while the camera moves. */
export function placeLabels(context: DrawContext<unknown>, state: AssemblyState, shown = labelsShown(context), rest = state): PlacedLabel[] {
  const { columns, anchored, product } = anchorsOf(context, rest, shown);
  const sweep = sweepAt(context);
  const now = rest === state && sweep === undefined ? { anchored, product } : anchorsOf(context, state, shown, sweep);
  // Every labelled Part may be out of the picture or behind others.
  if (now.anchored.length === 0) return [];
  // None may be left to be seen in the end, as when the camera goes elsewhere.
  return layOut(now.anchored, now.product, context.area, anchored.length === 0 ? inColumns(now.anchored, now.product, context.area) : columns);
}

/** The labels that can be shown in a state of the picture, where they point, and whether they fit in columns better than in rows. `sweep`: the Movement that plays in that state. */
function anchorsOf(context: DrawContext<unknown>, state: AssemblyState, shown: Record<string, number>, sweep?: Sweep): { anchored: Anchored[]; product: Box; columns: boolean } {
  const { area } = context;
  const { parts } = context.model as PreparedAssembly;
  const surfaces = parts.map(({ name, surface }) => solids(surface, state.parts[name]!.pose));
  // Only Parts that are there and not seen through hide others.
  const solid = parts.map(({ name }) => {
    const { look, clear } = state.parts[name]!;
    return look.opacity * clear * (1 - look.xray) > SOLID;
  });
  const visible = parts.flatMap(({ name }, i) => (state.parts[name]!.look.opacity > 0 ? [i] : []));
  const labelled: (Labelled & { index: number })[] = parts.flatMap(({ name, label, box }, i) => {
    const { look, clear, pose } = state.parts[name]!;
    const share = shown[name]! * look.opacity * clear;
    return share > 0 ? [{ text: label, centre: middle(placed(box, pose)), shown: share, index: i }] : [];
  });
  const anchored = labelled.flatMap((part) => {
    const blockers = surfaces.flatMap((surface, i) => (i !== part.index && solid[i] ? surface : []));
    const { name, points, filled = false } = parts[part.index]!;
    const anchor = anchorOf(state.camera, area, part.centre, filled, points.map((point) => pointAt(state.parts[name]!.pose, point)), blockers);
    if (anchor === undefined) return [];
    // Fades as its Part leaves the picture, rather than vanish at its edge.
    const inside = Math.min(anchor[0] - area.x, area.x + area.width - anchor[0], anchor[1] - area.y, area.y + area.height - anchor[1]);
    const opacity = part.shown * Math.min(1, Math.max(0, inside / (FONT * area.height)));
    return opacity > 0 ? [{ text: part.text, anchor, opacity }] : [];
  });
  const seen = (boxes: readonly Box3[]) => silhouette(state.camera, area, visible.map((i) => boxes[i]!));
  const product = sweep === undefined ? seen(parts.map((part) => boxNow(part, state.parts[part.name]!.pose))) : outlineBeside(sweep, seen);
  return { anchored, product, columns: anchored.length > 0 && inColumns(anchored, product, area) };
}

/**
 * The point of a Part to point at: the middle of its box if the Part can be seen there, else the
 * point of its surface that can, and is nearest to it in the picture. Undefined when none can be
 * seen, or the Part is behind the camera.
 */
function anchorOf(camera: Camera, area: Box, centre: Vec3, filled: boolean, points: readonly Vec3[], blockers: readonly Solid[]): [number, number] | undefined {
  const hiding = (point: Vec3) => {
    const along = sub(point, camera.position);
    return blockers.filter((other) => isBefore(other, camera.position, along));
  };
  const aim = project(camera, area, centre);
  if (aim === undefined) return undefined;
  if (filled && hiding(centre).length === 0) return [aim.x, aim.y];
  const byDistance = points
    .flatMap((point) => {
      const at = project(camera, area, point);
      return at === undefined ? [] : [{ point, at: [at.x, at.y] as [number, number], distance: Math.hypot(at.x - aim.x, at.y - aim.y) }];
    })
    .sort((a, b) => a.distance - b.distance);
  const clear = byDistance.find(({ point }) => hiding(point).length === 0);
  // Boxes are rough: one that holds the point does not tell which is in front, as with lenses in their rims.
  return (clear ?? byDistance.find(({ point }) => hiding(point).every((other) => holdsPoint(other, point))))?.at;
}

/** The outline of the product while a Movement plays, so that labels make room for it once, and not again with every turn of a Part. */
function outlineBeside({ share, boxes }: Sweep, seen: (boxes: readonly Box3[]) => Box): Box {
  const [start, end, all] = [boxes[0]!, boxes.at(-1)!, boxes[0]!.map((_, i) => union(boxes.map((each) => each[i]!)))].map(seen) as [Box, Box, Box];
  const [left, top] = [beside(share, start.x, end.x, all.x), beside(share, start.y, end.y, all.y)];
  const [right, bottom] = [beside(share, start.x + start.width, end.x + end.width, all.x + all.width), beside(share, start.y + start.height, end.y + end.height, all.y + all.height)];
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The box around the Parts that are there, in the picture, cut to its area. */
function silhouette(camera: Camera, area: Box, boxes: readonly Box3[]): Box {
  const points = boxes.flatMap(corners).flatMap((corner) => project(camera, area, corner) ?? []);
  if (points.length === 0) return { x: area.x + area.width / 2, y: area.y + area.height / 2, width: 0, height: 0 };
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  const xs = points.map((p) => clamp(p.x, area.x, area.x + area.width));
  const ys = points.map((p) => clamp(p.y, area.y, area.y + area.height));
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

interface Anchored {
  text: string;
  anchor: [number, number];
  opacity: number;
}

const sizeOf = ({ text }: Anchored, fontSize: number) => ({ width: textWidth(text, fontSize, 600) + fontSize * 1.1, height: fontSize * 1.7 });

/** Whether labels go in columns on the left and right of the product, rather than in rows above and below it: where there is more room. */
function inColumns(labels: readonly Anchored[], product: Box, area: Box): boolean {
  const base = FONT * area.height;
  const sizes = labels.map((label) => sizeOf(label, base));
  const room = {
    columns: (area.width - product.width) / (2 * Math.max(...sizes.map((s) => s.width + base))),
    rows: (area.height - product.height) / (2 * (sizes[0]!.height + base)),
  };
  // Where a close-up leaves no room on any side, labels must go over the picture: then across the way
  // the labelled Parts lie, so that none covers another's Part.
  const spread = (axis: 0 | 1) => Math.max(...labels.map((l) => l.anchor[axis])) - Math.min(...labels.map((l) => l.anchor[axis]));
  return Math.max(room.columns, room.rows) < 1 ? spread(1) > spread(0) : room.columns >= room.rows;
}

/** Whether a place comes before another one. Exactly in the middle it never does: rounding must not send a label from side to side.
 * The `.excalidraw` file is made in Node and the PNG in a browser, whose sums differ in the last digits: without this rule such
 * labels could be on the left in one and on the right in the other. */
const isBelow = (place: number, middle: number) => place < middle - 1e-6;

/**
 * Lays labels out beside the product, in a column on its left and right or a row above and below,
 * none overlapping another. In a close-up they go over its edges. Each goes to the side its Part is on, as near
 * its Part as the others let it, in the same order, so leader lines on one side do not cross.
 */
function layOut(labels: readonly Anchored[], product: Box, area: Box, columns: boolean): PlacedLabel[] {
  const base = FONT * area.height;
  const sizeAt = (fontSize: number) => labels.map((label) => sizeOf(label, fontSize));
  const centre = [product.x + product.width / 2, product.y + product.height / 2];
  // Along a column labels stack by height, along a row by width.
  const along = columns ? 1 : 0;
  const length = columns ? area.height : area.width;
  const gapOf = (fontSize: number) => fontSize * 0.35;
  // Shrink the words until each side holds its half.
  const need = (fontSize: number) => {
    const sizes = sizeAt(fontSize).map((s) => (columns ? s.height : s.width) + gapOf(fontSize)).sort((a, b) => b - a);
    return sizes.slice(0, Math.ceil(sizes.length / 2)).reduce((sum, s) => sum + s, 0);
  };
  const margin = base * 0.4;
  const fontSize = base * Math.min(1, (length - 2 * margin) / need(base));
  const gap = gapOf(fontSize);
  const sizes = sizeAt(fontSize);
  const items = labels.map((label, i) => ({ ...label, ...sizes[i]!, side: (isBelow(label.anchor[1 - along]!, centre[1 - along]!) ? 0 : 1) as 0 | 1, at: 0 }));

  // Too many on one side: those nearest the other side go over to it.
  const fill = (side: 0 | 1) => items.filter((item) => item.side === side).reduce((sum, item) => sum + (columns ? item.height : item.width) + gap, 0);
  for (const side of [0, 1] as const) {
    const other = (1 - side) as 0 | 1;
    while (fill(side) > length - 2 * margin) {
      const mine = items.filter((item) => item.side === side);
      if (mine.length === 0) break;
      const nearest = mine.reduce((a, b) => (Math.abs(b.anchor[1 - along]! - centre[1 - along]!) < Math.abs(a.anchor[1 - along]! - centre[1 - along]!) ? b : a));
      const size = (columns ? nearest.height : nearest.width) + gap;
      if (fill(other) + size > length - 2 * margin + 1e-9) break;
      nearest.side = other;
    }
  }

  // Across the line of labels: beside the product, or over it where the picture has no room.
  const across = (item: (typeof items)[number]) =>
    columns
      ? item.side === 0 ? Math.max(area.x + margin, product.x - base - item.width) : Math.min(area.x + area.width - margin - item.width, product.x + product.width + base)
      : item.side === 0 ? Math.max(area.y + margin, product.y - base - item.height) : Math.min(area.y + area.height - margin - item.height, product.y + product.height + base);
  const start = (columns ? area.y : area.x) + margin;
  const middleOf = start + length / 2 - margin;
  for (const side of [0, 1] as const) {
    const mine = items
      .filter((item) => item.side === side)
      .map((item) => {
        const [size, thick] = columns ? [item.height, item.width] : [item.width, item.height];
        const from = across(item);
        let want = item.anchor[along]!;
        // A label over its own Part stands aside, towards the middle, so as not to cover where its line ends.
        if (item.anchor[1 - along]! > from - base && item.anchor[1 - along]! < from + thick + base) want += (isBelow(want, middleOf) ? 1 : -1) * (size / 2 + base);
        return { item, want, size };
      })
      .sort((a, b) => a.want - b.want);
    const places = pack(mine, gap, start, start + length - 2 * margin);
    mine.forEach(({ item }, i) => (item.at = places[i]!));
  }

  return items.map((item) => {
    const { text, anchor, opacity, width, height, at } = item;
    const box = columns ? { x: across(item), y: at, width, height } : { x: at, y: across(item), width, height };
    return { text, anchor, box, opacity, fontSize };
  });
}

/**
 * Places things of `size` in a line from `low` to `high`, in the order given, `gap` apart, each as
 * near the place it wants (its middle) as the others let it. Returns where each starts. Moves
 * smoothly as the wanted places move.
 */
function pack(items: readonly { want: number; size: number }[], gap: number, low: number, high: number): number[] {
  // Runs of things that touch, each placed as a whole where its things want it on average.
  const runs: { first: number; count: number; start: number; length: number }[] = [];
  const place = (run: (typeof runs)[number]) => {
    let offset = 0;
    let sum = 0;
    for (let i = run.first; i < run.first + run.count; i++) {
      const { want, size } = items[i]!;
      sum += want - size / 2 - offset;
      offset += size + gap;
    }
    run.length = offset - gap;
    run.start = Math.max(low, Math.min(high - run.length, sum / run.count));
  };
  items.forEach((_, i) => {
    const run = { first: i, count: 1, start: 0, length: 0 };
    place(run);
    runs.push(run);
    while (runs.length > 1) {
      const [before, last] = [runs.at(-2)!, runs.at(-1)!];
      if (before.start + before.length + gap <= last.start) break;
      runs.pop();
      before.count += last.count;
      place(before);
    }
  });
  return runs.flatMap((run) => {
    let at = run.start;
    return items.slice(run.first, run.first + run.count).map(({ size }) => {
      const start = at;
      at += size + gap;
      return start;
    });
  });
}

/** Where the leader line meets the label: the middle of its side that faces its Part. */
function meets({ anchor, box }: PlacedLabel): [number, number] {
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const [dx, dy] = [anchor[0] - cx, anchor[1] - cy];
  // Whichever side the line leaves through.
  if (Math.abs(dx) * box.height >= Math.abs(dy) * box.width) return [dx < 0 ? box.x : box.x + box.width, cy];
  return [cx, dy < 0 ? box.y : box.y + box.height];
}

function labelNode(label: PlacedLabel, theme: Theme): DisplayNode {
  const { text, anchor, box, opacity, fontSize } = label;
  const line = fontSize * 0.09;
  return {
    kind: 'group',
    role: 'part-label',
    opacity,
    children: [
      { kind: 'line', points: [anchor, meets(label)], stroke: theme.ink, strokeWidth: line },
      { kind: 'ellipse', cx: anchor[0], cy: anchor[1], rx: fontSize * 0.2, ry: fontSize * 0.2, fill: theme.ink, stroke: theme.surface, strokeWidth: line },
      { kind: 'rect', ...box, radius: box.height / 2, fill: theme.surface, stroke: theme.ink, strokeWidth: line },
      { kind: 'text', x: box.x + box.width / 2, y: box.y + box.height / 2 + fontSize * 0.36, lines: [text], fontSize, fontWeight: 600, align: 'middle', fill: theme.ink },
    ],
  };
}
