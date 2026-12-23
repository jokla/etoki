/** Where a Part is, how it is turned and how large, as one piece of plain data: a matrix. */
import { cross, dot } from './box.ts';
import type { Box3, Quaternion, Vec3 } from './model.ts';

/**
 * What takes a Part from its place in the closed Assembly to where it is now: 16 numbers, a matrix column by column, as
 * glTF and three.js have it. A matrix and not a place, a turn and a size, because it also says around which point and
 * along which axes, and everything that belongs to a Part (its box, its face, a point on it) is moved by it alike.
 */
export type PartPose = readonly number[];

/** Where the closed Assembly has the Part. Whatever has come all the way back has this one. */
export const IN_PLACE: PartPose = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Not turned at all. */
export const NO_TURN: Quaternion = [0, 0, 0, 1];

/** A Part that only slid. */
export const slid = ([x, y, z]: Vec3): PartPose => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** Whether a Part is as the closed Assembly has it but for its place: neither turned nor sized. */
export const onlySlid = (pose: PartPose): boolean => pose === IN_PLACE || IN_PLACE.every((x, i) => (i > 11 && i < 15) || pose[i] === x);

/** First `b`, then `a`. */
export function after(a: PartPose, b: PartPose): PartPose {
  if (a === IN_PLACE) return b;
  if (b === IN_PLACE) return a;
  return b.map((_, k) => {
    const [row, column] = [k % 4, k - (k % 4)];
    return a[row]! * b[column]! + a[4 + row]! * b[column + 1]! + a[8 + row]! * b[column + 2]! + a[12 + row]! * b[column + 3]!;
  });
}

/** Where a point of the closed Part is now. */
export const pointAt = (m: PartPose, [x, y, z]: Vec3): Vec3 => [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];

/** The box along the axes of the Assembly around a box of the closed Part: the same size if it only slid, and with some room to spare where it is turned. */
export function placed({ min, max }: Box3, m: PartPose): Box3 {
  const [low, high]: [Vec3, Vec3] = [[m[12]!, m[13]!, m[14]!], [m[12]!, m[13]!, m[14]!]];
  for (let row = 0; row < 3; row++) {
    for (let axis = 0; axis < 3; axis++) {
      const by = m[4 * axis + row]!;
      const [a, b] = [by * min[axis]!, by * max[axis]!];
      low[row]! += Math.min(a, b);
      high[row]! += Math.max(a, b);
    }
  }
  return { min: low, max: high };
}

/** Where a matrix puts the three axes. */
export const columns = (m: PartPose): [Vec3, Vec3, Vec3] => [[m[0]!, m[1]!, m[2]!], [m[4]!, m[5]!, m[6]!], [m[8]!, m[9]!, m[10]!]];

/** The matrix that undoes another; undefined for one that makes everything flat. */
export function inverse(m: PartPose): PartPose | undefined {
  const [a, b, c] = columns(m);
  const volume = dot(a, cross(b, c));
  if (!(Math.abs(volume) > 1e-9 * Math.hypot(...a) * Math.hypot(...b) * Math.hypot(...c))) return undefined;
  const rows = [cross(b, c), cross(c, a), cross(a, b)].map((row) => row.map((x) => x / volume));
  const turned = [0, 1, 2].flatMap((axis) => [...rows.map((row) => row[axis]!), 0]);
  return after([...turned, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -m[12]!, -m[13]!, -m[14]!, 1]);
}

/** The matrix that sizes, then turns, then moves. */
export function compose([x, y, z]: Vec3, [i, j, k, r]: Quaternion, [a, b, c]: Vec3 = [1, 1, 1]): PartPose {
  return [
    ...[(1 - 2 * (j * j + k * k)) * a, 2 * (i * j + k * r) * a, 2 * (i * k - j * r) * a, 0],
    ...[2 * (i * j - k * r) * b, (1 - 2 * (i * i + k * k)) * b, 2 * (j * k + i * r) * b, 0],
    ...[2 * (i * k + j * r) * c, 2 * (j * k - i * r) * c, (1 - 2 * (i * i + j * j)) * c, 0],
    ...[x, y, z, 1],
  ];
}

const normal = (q: Quaternion): Quaternion => {
  const length = Math.hypot(...q);
  return q.map((x) => x / length) as Quaternion;
};

/** The turn the share `p` of the way from one to another, the shorter way round and evenly. */
export function turnBetween(from: Quaternion, to: Quaternion, p: number): Quaternion {
  const dot = from.reduce((sum, x, i) => sum + x * to[i]!, 0);
  const side = dot < 0 ? -1 : 1;
  const angle = Math.acos(Math.min(1, Math.abs(dot)));
  // So close that a straight line is as good, and the sines are too small to divide by.
  const [a, b] = angle < 1e-4 ? [1 - p, p] : [Math.sin((1 - p) * angle) / Math.sin(angle), Math.sin(p * angle) / Math.sin(angle)];
  return normal(from.map((x, i) => a * x + side * b * to[i]!) as Quaternion);
}
