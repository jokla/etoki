/**
 * Parts that are another one again in another place, as the four wheels of a car: they are stored
 * once and placed several times, in the file and on the graphics card.
 *
 * This looks at finished pieces, not at how the author's file repeats things, so a Part stays one
 * piece per material whatever is in it. The price: shapes repeated inside one Part (all screws of
 * a frame) are stored each time, because sharing them would mean a piece, and a call to draw it, for each.
 */
import type { mat4 } from '@gltf-transform/core';
import type { Piece } from './merge.ts';

export interface PlacedPart {
  name: string;
  /** Repeats have the attributes and indices of the first Part like them, the very same objects, and their own materials. */
  pieces: readonly Piece[];
  /** Where a repeat stands: moves the first Part like it to its own place, column by column. */
  place?: mat4;
}

/** How far a repeat may be off, in Assembly units (its longest side is 1): less than the grid that `writeGlb` puts positions on. */
const TOLERANCE = 1 / 2 ** 18;
/** The same for the directions of normals. */
const NORMAL_TOLERANCE = 1 / 2 ** 11;

export function shareRepeats(parts: readonly { name: string; pieces: readonly Piece[] }[]): PlacedPart[] {
  // Only Parts with the same numbers of everything can be alike, so few are compared vertex by vertex.
  const known = new Map<string, (readonly Piece[])[]>();
  return parts.map(({ name, pieces }) => {
    const kind = JSON.stringify(pieces.map(({ attributes, indices }) => [indices.length, [...attributes].map(([semantic, { size, values }]) => [semantic, size, values.length])]));
    const candidates = known.get(kind) ?? [];
    known.set(kind, candidates);
    for (const first of candidates) {
      const place = placeOf(first, pieces);
      if (place !== undefined) return { name, place, pieces: pieces.map(({ material }, i) => ({ ...first[i]!, material })) };
    }
    candidates.push(pieces);
    return { name, pieces };
  });
}

type Vec = [number, number, number];
const at = (values: Float64Array, vertex: number): Vec => [values[3 * vertex]!, values[3 * vertex + 1]!, values[3 * vertex + 2]!];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** The turn and move that make `first` into `other`, vertex for vertex, if there is one. Mirrored or resized is not alike. */
function placeOf(first: readonly Piece[], other: readonly Piece[]): mat4 | undefined {
  const same = first.every(({ attributes, indices }, i) => {
    const match = other[i]!;
    return equal(indices, match.indices) && [...attributes].every(([name, { values }]) => name === 'POSITION' || name === 'NORMAL' || equal(values, match.attributes.get(name)!.values));
  });
  if (!same) return undefined;

  // Three vertices far apart fix the turn; every other vertex then has to agree.
  const [from, to] = [first, other].map((pieces) => pieces.map(({ attributes }) => attributes.get('POSITION')!.values)) as [Float64Array[], Float64Array[]];
  const corners = threeApart(from);
  if (corners === undefined) return undefined;
  const [a, b] = [from, to].map((positions) => frame(corners.map(([piece, vertex]) => at(positions[piece]!, vertex)) as [Vec, Vec, Vec])) as [Vec[], Vec[]];
  // Column by column: what the turn makes of each axis.
  const turn = [0, 1, 2].flatMap((axis) => [0, 1, 2].map((i) => b.reduce((sum, direction, k) => sum + direction[i]! * a[k]![axis]!, 0)));
  const turned = (v: Vec): Vec => [0, 1, 2].map((i) => turn[i]! * v[0] + turn[3 + i]! * v[1] + turn[6 + i]! * v[2]) as Vec;
  const [piece, vertex] = corners[0];
  const move = sub(at(to[piece]!, vertex), turned(at(from[piece]!, vertex)));

  const agrees = (one: Float64Array, two: Float64Array, [x, y, z]: Vec, tolerance: number) => {
    for (let i = 0; i < one.length / 3; i++) {
      const [u, v, w] = turned(at(one, i));
      const [p, q, r] = at(two, i);
      // Written so that a NaN does not agree.
      if (!(Math.abs(u + x - p) <= tolerance && Math.abs(v + y - q) <= tolerance && Math.abs(w + z - r) <= tolerance)) return false;
    }
    return true;
  };
  const fits = first.every(({ attributes }, i) => agrees(from[i]!, to[i]!, move, TOLERANCE) && agrees(attributes.get('NORMAL')!.values, other[i]!.attributes.get('NORMAL')!.values, [0, 0, 0], NORMAL_TOLERANCE));
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = turn as [number, number, number, number, number, number, number, number, number];
  return fits ? [m0, m1, m2, 0, m3, m4, m5, 0, m6, m7, m8, 0, ...move, 1] : undefined;
}

const equal = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.prototype.every.call(a, (value, i) => value === b[i]);

type Corner = [piece: number, vertex: number];

/** A vertex, the one furthest from it, and the one furthest from the line through both. Nothing if all are on one line. */
function threeApart(positions: readonly Float64Array[]): [Corner, Corner, Corner] | undefined {
  const furthest = (distance: (v: Vec) => number): { corner: Corner; far: number } => {
    let corner: Corner = [0, 0];
    let far = 0;
    positions.forEach((values, piece) => {
      for (let vertex = 0; vertex < values.length / 3; vertex++) {
        const d = distance(at(values, vertex));
        if (d > far) [corner, far] = [[piece, vertex], d];
      }
    });
    return { corner, far };
  };
  const start = at(positions[0]!, 0);
  const second = furthest((v) => Math.hypot(...sub(v, start)));
  if (second.far === 0) return undefined;
  const along = unit(sub(at(positions[second.corner[0]]!, second.corner[1]), start));
  const third = furthest((v) => Math.hypot(...cross(along, sub(v, start))));
  return third.far > second.far * 1e-6 ? [[0, 0], second.corner, third.corner] : undefined;
}

/** Three directions at right angles, fixed by three points. */
function frame([a, b, c]: [Vec, Vec, Vec]): Vec[] {
  const x = unit(sub(b, a));
  const z = unit(cross(x, sub(c, a)));
  return [x, cross(z, x), z];
}
