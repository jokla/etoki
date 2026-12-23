/** How an Assembly comes apart: where each Part goes, and when its turn is. */
import { longestAxis, moved, overlap, SAME, union, type Axis } from '../box.ts';
import type { Box3, Correction, Opening, Vec3 } from '../model.ts';

/** The space between Parts that are open, in Assembly units, and how much all of it together may be. */
const GAP = 0.1;
const GAPS = 1;

type Side = 1 | -1;

/** A Part to line up. */
interface Item {
  index: number;
  box: Box3;
  /** The only way it may go. */
  side?: Side;
}

/**
 * How the Parts open, null for one that is kept in place, and the number of turns that takes.
 *
 * Along the Assembly's longest side, all line up on both sides of the Part in the middle. A
 * correction changes only its own Part; those sent along another axis line up there, clear of
 * the rest. Parts kept in place are what the others have to go around.
 */
export function explosion(parts: readonly { box: Box3; explode: Correction | false | undefined }[]): { openings: (Opening | null)[]; steps: number } {
  const items = parts.map(({ box }, index): Item => ({ index, box }));
  const main = longestAxis(union(items.map(({ box }) => box)));
  const gap = Math.min(GAP, GAPS / parts.length);
  const kept = items.filter(({ index }) => parts[index]!.explode === false);
  const openings = lineUp(items, main, gap, { kept });

  const elsewhere = ([0, 1, 2] as const).map((axis) => ({ axis, items: items.flatMap((item) => sentAlong(axis, item, parts[item.index]!.explode, axis === main ? openings.get(item.index)! : undefined)) }));
  const corrected = new Map(openings);
  for (const { axis, items: sent } of elsewhere) {
    if (sent.length === 0) continue;
    const rest = items.filter(({ index }) => !sent.some((item) => item.index === index));
    // Along the main axis the rest is open; along another one it is as if closed.
    const boxes = rest.map(({ index, box }) => (axis === main && !kept.some((k) => k.index === index) ? moved(box, openings.get(index)!.offset) : box));
    for (const [index, { offset, order }] of lineUp(sent, axis, gap, { around: boxes.length > 0 ? union(boxes) : undefined })) {
      // Alone, a Part keeps its turn; together, the outermost goes first.
      corrected.set(index, { offset, order: sent.length > 1 ? order : openings.get(index)!.order });
    }
  }

  // Once every Part that moves is given its turn, those are all the turns: the others would be time in which nothing moves.
  const given = parts.every(({ explode }) => explode === false || explode?.order !== undefined);
  const last = given ? 0 : Math.max(...[...corrected.values()].map(({ order }) => order));
  // Turns after the last one come one by one, whatever their numbers.
  const later = [...new Set(parts.flatMap(({ explode }) => (explode && explode.order !== undefined && explode.order > last ? [explode.order] : [])))].sort((a, b) => a - b);
  return {
    steps: last + later.length,
    openings: parts.map(({ explode }, index) => {
      if (explode === false) return null;
      const { offset, order } = corrected.get(index)!;
      const turn = explode?.order ?? order;
      return { offset: explode?.distance === undefined ? offset : stretched(offset, explode.distance, main), order: turn > last ? last + 1 + later.indexOf(turn) : turn };
    }),
  };
}

/** The Part as it is sent along `axis` by its correction, or nothing if that leaves it where `automatic` has it. */
function sentAlong(axis: Axis, { index, box }: Item, explode: Correction | false | undefined, automatic: Opening | undefined): Item[] {
  if (!explode || explode.axis === undefined || 'xyz'.indexOf(explode.axis.at(-1)!) !== axis) return [];
  const side = explode.axis.length === 1 ? undefined : explode.axis.startsWith('-') ? -1 : 1;
  if (automatic !== undefined && (side === undefined || automatic.offset[axis] * side > 0)) return [];
  return [{ index, box, ...(side !== undefined ? { side } : {}) }];
}

/** The same way, but `distance` far; the Part in the middle goes along the main axis. */
function stretched(offset: Vec3, distance: number, main: Axis): Vec3 {
  const axis = offset.findIndex((x) => x !== 0);
  return offset.map((x, i) => (i === (axis < 0 ? main : axis) ? (x < 0 ? -distance : distance) : 0)) as Vec3;
}

/**
 * Line Parts up along an axis so that none shares a stretch of it with another, each outwards
 * from the middle and in the order they are stacked. The middle is what is `around`ed, or else the
 * Part that is there, which stays. Nothing ends up in what is `kept` in place. The result is by index.
 */
function lineUp(items: readonly Item[], axis: Axis, gap: number, { around, kept = [] }: { around?: Box3 | undefined; kept?: readonly Item[] }): Map<number, Opening> {
  const length = ({ box }: Item) => box.max[axis] - box.min[axis];
  const centreOf = (box: Box3) => (box.min[axis] + box.max[axis]) / 2;
  const isKept = (item: Item) => kept.some(({ index }) => index === item.index);
  const inTheWay = (item: Item, box: Box3) => kept.find((other) => other.index !== item.index && overlap(box, other.box));

  // Of the Parts that reach across the middle, the longest stays: the others are in it or around it.
  const across = items.filter((item) => around === undefined && item.side === undefined && (Math.abs(centreOf(item.box)) < SAME || (item.box.min[axis] < -SAME && item.box.max[axis] > SAME)) && (isKept(item) || inTheWay(item, item.box) === undefined));
  const staying = across.reduce<Item | undefined>((best, item) => (best === undefined || length(item) > length(best) + SAME ? item : best), undefined);
  const middle = around ?? staying?.box;

  // From the middle outwards on both sides; Parts at the very same place as the middle go to either side in turn.
  const centre = middle === undefined ? 0 : centreOf(middle);
  const away = (item: Item) => centreOf(item.box) - centre;
  const sides: Record<Side, Item[]> = { [1]: [], [-1]: [] };
  for (const item of items.filter((item) => item !== staying).sort((a, b) => Math.abs(away(a)) - Math.abs(away(b)) || length(a) - length(b) || a.index - b.index)) {
    const side = item.side ?? (Math.abs(away(item)) >= SAME ? (away(item) > 0 ? 1 : -1) : sides[1].length <= sides[-1].length ? 1 : -1);
    sides[side].push(item);
  }

  const openings = new Map<number, Opening>();
  if (staying !== undefined) openings.set(staying.index, { offset: [0, 0, 0], order: Math.max(1, sides[1].length, sides[-1].length) });
  for (const side of [1, -1] as const) {
    // Seen along this side: where a box begins and ends.
    const near = (box: Box3) => Math.min(side * box.min[axis], side * box.max[axis]);
    const far = (box: Box3) => Math.max(side * box.min[axis], side * box.max[axis]);
    const by = (distance: number): Vec3 => [0, 1, 2].map((i) => (i === axis ? side * distance : 0)) as Vec3;
    // Where the open Parts so far end, and how far the last one went.
    let end = middle === undefined ? -gap / 2 : far(middle);
    let gone = middle === undefined ? -gap / 2 : 0;
    // Those sent to the other side from where they are come first, so the ones that belong here stay in order.
    sides[side].sort((a, b) => side * away(a) - side * away(b));
    sides[side].forEach((item, i) => {
      gone = Math.max(gone, end - near(item.box)) + gap;
      for (let other; !isKept(item) && (other = inTheWay(item, moved(item.box, by(gone)))) !== undefined; ) gone = far(other.box) + gap - near(item.box);
      end = far(item.box) + gone;
      openings.set(item.index, { offset: by(gone), order: sides[side].length - i });
    });
  }
  return openings;
}
