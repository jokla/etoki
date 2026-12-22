/** Sums on boxes, as plain maths. */
import type { Box3, Vec3 } from './model.ts';

/** The box around several boxes. */
export function union(boxes: readonly Box3[]): Box3 {
  const side = (pick: 'min' | 'max', i: 0 | 1 | 2) => Math[pick](...boxes.map((b) => b[pick][i]));
  return { min: [side('min', 0), side('min', 1), side('min', 2)], max: [side('max', 0), side('max', 1), side('max', 2)] };
}

/** A box moved by `by`. */
export const moved = ({ min, max }: Box3, by: Vec3): Box3 => ({ min: min.map((x, i) => x + by[i]!) as Vec3, max: max.map((x, i) => x + by[i]!) as Vec3 });

export type Axis = 0 | 1 | 2;

/** Lengths closer than this, in Assembly units, are the same: positions in a file are not exact. */
export const SAME = 1e-5;

/** The axis of a box's longest side: the first of them if several are as long. */
export function longestAxis({ min, max }: Box3): Axis {
  const sizes = max.map((high, i) => high - min[i]!);
  return sizes.findIndex((size) => size > Math.max(...sizes) - SAME) as Axis;
}

/** Whether two boxes share some space; touching is not sharing. */
export const overlap = (a: Box3, b: Box3): boolean => a.min.every((low, i) => low < b.max[i]! - SAME && b.min[i]! < a.max[i]! - SAME);

export const middle = ({ min, max }: Box3): Vec3 => min.map((low, i) => (low + max[i]!) / 2) as Vec3;

export const corners = ({ min, max }: Box3): Vec3[] => [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z): Vec3 => [x, y, z])));

export const holds = ({ min, max }: Box3, point: Vec3): boolean => point.every((x, i) => x > min[i]! && x < max[i]!);

/**
 * The stretch of the line from `start` along `along` that is inside a box, in multiples of
 * `along`; undefined if the line misses the box or only touches it.
 */
export function through({ min, max }: Box3, start: Vec3, along: Vec3): [enters: number, leaves: number] | undefined {
  // Asked thousands of times for one view, so it makes no arrays on the way and stops at the first miss.
  let enters = -Infinity;
  let leaves = Infinity;
  for (let i = 0; i < 3; i++) {
    const from = start[i]!;
    const by = along[i]!;
    const low = min[i]!;
    const high = max[i]!;
    if (by === 0) {
      if (from <= low || from >= high) return undefined;
      continue;
    }
    const a = (low - from) / by;
    const b = (high - from) / by;
    enters = Math.max(enters, a < b ? a : b);
    leaves = Math.min(leaves, a < b ? b : a);
    if (enters >= leaves) return undefined;
  }
  return enters < leaves ? [enters, leaves] : undefined;
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, by: number): Vec3 => [a[0] * by, a[1] * by, a[2] * by];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
