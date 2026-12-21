/** The largest flat face of each Part, where a picture can be drawn on it (Footage `on` a Part). */
import type { Face, Vec3 } from '../model.ts';
import type { Shape } from './shapes.ts';

/** Below this share of a Part's surface, its largest flat face is a facet of a curve, not a face. */
const SMALLEST_SHARE = 0.06;
/** Triangles whose planes agree to this, in normal and in Assembly units, lie in the same one. */
const NORMAL_STEP = 1e-3;
const OFFSET_STEP = 1e-4;
/** Faces whose areas agree to this share are equally large. */
const SAME_AREA = 1e-6;

interface Plane {
  key: string;
  area: number;
  /** The normals summed, each times the area of its triangle. */
  normal: Vec3;
  /** The middles summed in the same way. */
  middle: Vec3;
}

/**
 * The Part's largest flat face, as a rectangle around it that stands upright: its `right` is
 * horizontal where it can be, so a picture's top points up (on a face that lies flat, to the
 * back). Shapes are in Assembly units, whose middle is the origin. Coplanar pieces count as
 * one face. Of faces equally large, the one that faces out from the middle of the Assembly wins,
 * then the order of their planes, so the same Part always gets the same face. Null when the
 * largest is smaller than a sixteenth of the Part's surface, as on a ball.
 */
export function largestFlatFace(shapes: readonly Shape[]): Face | null {
  const planes = new Map<string, Plane>();
  let total = 0;
  for (const { attributes, indices } of shapes) {
    const p = attributes.get('POSITION')!.values;
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t]! * 3, indices[t + 1]! * 3, indices[t + 2]! * 3];
      const u: Vec3 = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v: Vec3 = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const cross = crossOf(u, v);
      const twice = Math.hypot(...cross);
      if (twice < 1e-12) continue;
      const area = twice / 2;
      total += area;
      const n = cross.map((x) => x / twice) as Vec3;
      const offset = n[0] * p[a]! + n[1] * p[a + 1]! + n[2] * p[a + 2]!;
      const key = [...n.map((x) => Math.round(x / NORMAL_STEP)), Math.round(offset / OFFSET_STEP)].map((x) => x || 0).join(' ');
      let plane = planes.get(key);
      if (plane === undefined) planes.set(key, (plane = { key, area: 0, normal: [0, 0, 0], middle: [0, 0, 0] }));
      plane.area += area;
      for (let i = 0; i < 3; i++) {
        plane.normal[i]! += n[i]! * area;
        plane.middle[i]! += ((p[a + i]! + p[b + i]! + p[c + i]!) / 3) * area;
      }
    }
  }
  const outwards = (plane: Plane) => dot(plane.middle, plane.normal) / (plane.area * plane.area);
  const best = [...planes.values()].sort((x, y) => {
    if (Math.abs(x.area - y.area) > SAME_AREA * Math.max(x.area, y.area)) return y.area - x.area;
    const out = outwards(y) - outwards(x);
    if (Math.abs(out) > 1e-9) return out;
    return x.key < y.key ? -1 : x.key > y.key ? 1 : 0;
  })[0];
  if (best === undefined || best.area < SMALLEST_SHARE * total) return null;
  return rectangle(best, shapes);
}

function rectangle(plane: Plane, shapes: readonly Shape[]): Face {
  const normal = unit(plane.normal);
  // Upright: the picture's top as near to up as the face allows; on a face that lies flat, to the back.
  const toward: Vec3 = Math.abs(normal[1]) < 0.99 ? [0, 1, 0] : [0, 0, -1];
  const up = unit(toward.map((x, i) => x - dot(toward, normal) * normal[i]!) as Vec3);
  const right = crossOf(up, normal);
  let [left, rightmost, bottom, top, depth, count] = [Infinity, -Infinity, Infinity, -Infinity, 0, 0];
  for (const { attributes, indices } of shapes) {
    const p = attributes.get('POSITION')!.values;
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [indices[t]! * 3, indices[t + 1]! * 3, indices[t + 2]! * 3];
      const [a, b, c] = corners.map((i) => [p[i]!, p[i + 1]!, p[i + 2]!] as Vec3) as [Vec3, Vec3, Vec3];
      const cross = crossOf(sub(b, a), sub(c, a));
      const twice = Math.hypot(...cross);
      if (twice < 1e-12) continue;
      const n = cross.map((x) => x / twice) as Vec3;
      if (dot(n, normal) < 1 - NORMAL_STEP || Math.abs(dot(a, n) - dot(plane.middle, normal) / plane.area) > OFFSET_STEP) continue;
      for (const point of [a, b, c]) {
        const [x, y] = [dot(point, right), dot(point, up)];
        [left, rightmost, bottom, top] = [Math.min(left, x), Math.max(rightmost, x), Math.min(bottom, y), Math.max(top, y)];
        depth += dot(point, normal);
        count++;
      }
    }
  }
  const [x, y, z] = [(left + rightmost) / 2, (bottom + top) / 2, depth / count];
  const centre = [0, 1, 2].map((i) => right[i]! * x + up[i]! * y + normal[i]! * z) as Vec3;
  return { centre: round(centre), normal: round(normal), right: round(right), size: [rounded(rightmost - left), rounded(top - bottom)] };
}

const crossOf = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: Vec3): Vec3 => a.map((x) => x / Math.hypot(...a)) as Vec3;
/** To a hundred-thousandth of the Assembly, which keeps the page data short. */
const rounded = (x: number) => Math.round(x * 1e5) / 1e5 || 0;
const round = (a: Vec3): Vec3 => a.map(rounded) as Vec3;
