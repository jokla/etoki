/** Where the camera stands to show a box, as plain maths. Lengths are in Assembly units. */
import type { Box3, Vec3 } from './model.ts';

export interface Camera {
  position: Vec3;
  /** The point it looks at; up on the screen is Y. */
  target: Vec3;
  /** The vertical field of view, in degrees. */
  fov: number;
}

/** From the front, a little to the right and above. */
export const DEFAULT_VIEW: Vec3 = [0.5, 0.4, 1];

/** Narrow, like a product photo: Parts far away do not look much smaller. */
const FOV = 28;
/** The share of the picture that what is framed may fill. */
const FILL = 0.86;

/** The camera that looks at the middle of `box` from the direction `from`, as near as it can be with all of it in the picture. */
export function frame(box: Box3, from: Vec3, aspect: number): Camera {
  const back = unit(from);
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  const target = box.min.map((low, i) => (low + box.max[i]!) / 2) as Vec3;
  const tall = Math.tan((FOV * Math.PI) / 360) * FILL;
  const wide = tall * aspect;
  let distance = 0;
  for (const x of [box.min[0], box.max[0]]) {
    for (const y of [box.min[1], box.max[1]]) {
      for (const z of [box.min[2], box.max[2]]) {
        const corner: Vec3 = [x - target[0], y - target[1], z - target[2]];
        distance = Math.max(distance, dot(corner, back) + Math.max(Math.abs(dot(corner, right)) / wide, Math.abs(dot(corner, up)) / tall));
      }
    }
  }
  return { position: target.map((t, i) => t + back[i]! * distance) as Vec3, target, fov: FOV };
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => a.map((x) => x / Math.hypot(...a)) as Vec3;
