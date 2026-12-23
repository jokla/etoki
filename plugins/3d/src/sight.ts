/** What stands between the camera and what it looks at. */
import { through } from './box.ts';
import type { Vec3 } from './model.ts';
import { pointAt } from './pose.ts';
import { lineTo, type Solid } from './space.ts';

/** Points looked for on each side of the box that faces the camera, along each of its edges. */
const GRID = 5;
/** What hides less than this of the box may stay, for it is seen well enough. */
const HIDDEN = 0.3;
/** Of what hides it together, a box that hides less than this is not to blame. */
const SLIVER = 0.05;

/**
 * Which of `others` hide the box `seen` from `eye`: indices into `others`. Each is given as the
 * boxes its surface is in, so a case around `seen` is in front of it, and a frame around it is not.
 */
export function inFront(eye: Vec3, seen: Solid, others: readonly (readonly Solid[])[]): Set<number> {
  const hides = others.map(() => 0);
  let [hidden, whole] = [0, 0];
  for (const { point, size } of facing(eye, seen)) {
    const along = point.map((x, i) => x - eye[i]!) as Vec3;
    whole += size;
    let any = false;
    others.forEach((surface, i) => {
      if (!surface.some((box) => isBefore(box, eye, along))) return;
      hides[i]! += size;
      any = true;
    });
    if (any) hidden += size;
  }
  if (hidden <= HIDDEN * whole) return new Set();
  return new Set(hides.flatMap((size, i) => (size > SLIVER * whole ? [i] : [])));
}

/** Whether a box is on the way from `eye` to the point `along` further on, up to the point itself: what touches it from behind does not hide it. */
export function isBefore(box: Solid, eye: Vec3, along: Vec3): boolean {
  const stretch = through(box, ...lineTo(box, eye, along));
  // Surfaces are given to a ten thousandth, so what lies against the point may seem to reach a little past it.
  return stretch !== undefined && stretch[1] > 0 && stretch[0] < 1 - 3e-4 / Math.hypot(...along);
}

/** Points all over the sides of a box that face `eye`, each with the size it is seen at. */
function facing(from: Vec3, { min, max, turned }: Solid): { point: Vec3; size: number }[] {
  const eye = turned === undefined ? from : pointAt(turned.back, from);
  return [0, 1, 2].flatMap((axis) => {
    const at = eye[axis]! > max[axis]! ? max[axis]! : eye[axis]! < min[axis]! ? min[axis]! : undefined;
    if (at === undefined) return [];
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3] as [number, number];
    const area = (max[u]! - min[u]!) * (max[v]! - min[v]!);
    return Array.from({ length: GRID * GRID }, (_, i) => {
      const point: Vec3 = [0, 0, 0];
      point[axis] = at;
      point[u] = min[u]! + ((max[u]! - min[u]!) * ((i % GRID) + 0.5)) / GRID;
      point[v] = min[v]! + ((max[v]! - min[v]!) * (Math.floor(i / GRID) + 0.5)) / GRID;
      const distance = Math.hypot(...point.map((x, j) => x - eye[j]!));
      return { point: turned === undefined ? point : pointAt(turned.pose, point), size: (area * Math.abs(eye[axis]! - at)) / distance ** 3 };
    });
  });
}
