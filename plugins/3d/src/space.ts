/** The space that Parts take up where they are now. A box along the axes of the Assembly says too much of one that is turned. */
import { add, holds, sub } from './box.ts';
import type { Box3, PreparedPart, Vec3 } from './model.ts';
import { inverse, onlySlid, placed, pointAt, type PartPose } from './pose.ts';

/** The box around a Part where it is. Of a round one that spins in place it is always the same. */
export function boxNow({ box, hull }: Pick<PreparedPart, 'box' | 'hull'>, pose: PartPose): Box3 {
  if (hull === undefined || onlySlid(pose)) return placed(box, pose);
  const [min, max]: [Vec3, Vec3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const point of hull) {
    pointAt(pose, point).forEach((x, i) => {
      min[i] = Math.min(min[i]!, x);
      max[i] = Math.max(max[i]!, x);
    });
  }
  return { min, max };
}

/** A box that may be turned and sized with its Part. */
export interface Solid extends Box3 {
  /** Where the Part has it, and the way back from there to the closed Assembly, where `min` and `max` are its corners. Absent for one along the axes of the Assembly. */
  turned?: { pose: PartPose; back: PartPose };
}

/** Boxes of the closed Part, where the Part is now. */
export function solids(boxes: readonly Box3[], pose: PartPose): Solid[] {
  const back = onlySlid(pose) ? undefined : inverse(pose);
  return back === undefined ? boxes.map((box) => placed(box, pose)) : boxes.map((box) => ({ ...box, turned: { pose, back } }));
}

/** A line as the box has it, straight to its sides: shares of the way along it stay the same. */
export function lineTo({ turned }: Solid, start: Vec3, along: Vec3): [start: Vec3, along: Vec3] {
  if (turned === undefined) return [start, along];
  const from = pointAt(turned.back, start);
  return [from, sub(pointAt(turned.back, add(start, along)), from)];
}

export const holdsPoint = (solid: Solid, point: Vec3): boolean => holds(solid, solid.turned === undefined ? point : pointAt(solid.turned.back, point));

/** How far a point is from a box. */
export function distanceFrom({ min, max, turned }: Solid, point: Vec3): number {
  if (turned === undefined) return Math.hypot(...point.map((x, i) => Math.max(min[i]! - x, 0, x - max[i]!)));
  const nearest = pointAt(turned.back, point).map((x, i) => Math.min(max[i]!, Math.max(min[i]!, x))) as Vec3;
  return Math.hypot(...sub(pointAt(turned.pose, nearest), point));
}
