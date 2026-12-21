/** Sums on boxes, as plain maths. */
import type { Box3, Vec3 } from './model.ts';

/** The box around several boxes. */
export function union(boxes: readonly Box3[]): Box3 {
  const side = (pick: 'min' | 'max', i: 0 | 1 | 2) => Math[pick](...boxes.map((b) => b[pick][i]));
  return { min: [side('min', 0), side('min', 1), side('min', 2)], max: [side('max', 0), side('max', 1), side('max', 2)] };
}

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
