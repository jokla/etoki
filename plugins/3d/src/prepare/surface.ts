/**
 * Where a Part's surface is, as a few boxes. The one box around a Part says it fills all of it, so
 * a frame would hide the screen it holds. These follow the surface: what is empty between them can
 * be seen through. Boxes around thin or slanted shapes still hold much that is empty, so there are
 * also points that are on the surface for certain. All are data for Components, which have no triangles to ask.
 */
import { cross, dot, middle, sub } from '../box.ts';
import type { Box3, Vec3 } from '../model.ts';
import { boxOf } from './size.ts';
import type { Shape } from './shapes.ts';

/** Cells are about this long, in Assembly units, and at most this many along each side of a Part. */
const CELL = 1 / 20;
const CELLS = 8;
/** Boxes are joined while the joint one is hardly larger than what it holds. */
const LOOSE = 1.1;

type Triangle = [Vec3, Vec3, Vec3];

/** Boxes that hold all of the shapes' surface, and little else. */
export function surfaceOf(shapes: readonly Shape[]): Box3[] {
  const { min, max } = boxOf(shapes);
  const counts = min.map((low, i) => Math.min(CELLS, Math.max(1, Math.round((max[i]! - low) / CELL))));
  const sizes = min.map((low, i) => (max[i]! - low) / counts[i]!);
  const cell = (value: number, i: number) => (sizes[i]! > 0 ? Math.min(counts[i]! - 1, Math.max(0, Math.floor((value - min[i]!) / sizes[i]!))) : 0);
  const cells = new Map<number, Box3>();
  const hold = (key: number, points: readonly Vec3[]) => {
    let box = cells.get(key);
    if (box === undefined) cells.set(key, (box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }));
    for (const point of points) {
      for (let i = 0; i < 3; i++) {
        box.min[i] = Math.min(box.min[i]!, point[i]!);
        box.max[i] = Math.max(box.max[i]!, point[i]!);
      }
    }
  };
  for (const corners of trianglesOf(shapes)) {
    const [from, to] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((i) => cell(pick(corners[0][i]!, corners[1][i]!, corners[2][i]!), i))) as [number[], number[]];
    for (let x = from[0]!; x <= to[0]!; x++) {
      for (let y = from[1]!; y <= to[1]!; y++) {
        for (let z = from[2]!; z <= to[2]!; z++) {
          const at = [x, y, z];
          let piece: Vec3[] = corners;
          for (let i = 0; i < 3 && piece.length > 0; i++) {
            if (from[i] === to[i]) continue;
            piece = cut(piece, i, min[i]! + at[i]! * sizes[i]!, 1);
            piece = cut(piece, i, min[i]! + (at[i]! + 1) * sizes[i]!, -1);
          }
          if (piece.length > 0) hold((x * CELLS + y) * CELLS + z, piece);
        }
      }
    }
  }
  return joined([...cells].sort(([a], [b]) => a - b).map(([, box]) => box)).map(rounded);
}

/** So many points are kept, for each Assembly unit of a Part's longest side and in all, of so many tried. */
const POINTS = { each: 160, least: 6, most: 48 };
const TRIED = 1024;

/** Points on the shapes' surface, as far apart from each other as they can be, the one nearest to the middle first. */
export function pointsOn(shapes: readonly Shape[]): Vec3[] {
  const areaOf = ([a, b, c]: Triangle) => Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
  let total = 0;
  for (const triangle of trianglesOf(shapes)) total += areaOf(triangle);
  // As many on each piece of the surface as its area is worth.
  const tried: Vec3[] = [];
  let passed = 0;
  for (const [a, b, c] of trianglesOf(shapes)) {
    passed += areaOf([a, b, c]);
    while (tried.length < TRIED && (tried.length + 0.5) * total <= passed * TRIED) {
      // Not at random, so that the same Part always gets the same points, but as well spread.
      let [u, v] = [(tried.length * 0.7548776662) % 1, (tried.length * 0.5698402910) % 1];
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      tried.push(a.map((x, i) => x + u * (b[i]! - x) + v * (c[i]! - x)) as Vec3);
    }
  }
  const { min, max } = boxOf(shapes);
  const longest = Math.max(...sub(max, min));
  const count = Math.min(POINTS.most, Math.max(POINTS.least, Math.ceil(POINTS.each * longest)), tried.length);
  const away = (from: Vec3) => tried.map((point) => Math.hypot(...sub(point, from)));
  const nearest = away(middle({ min, max })).map((distance) => -distance);
  const kept: Vec3[] = [];
  for (let next = nearest; kept.length < count; ) {
    const point = tried[next.reduce((best, distance, i) => (distance > next[best]! ? i : best), 0)]!;
    const distances = away(point);
    next = kept.length === 0 ? distances : next.map((distance, i) => Math.min(distance, distances[i]!));
    kept.push(point);
  }
  return kept.map((point) => point.map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3);
}

/** In how many directions the outermost point is looked for: of a round Part, those missed reach a third of a percent further at most. */
const DIRECTIONS = 512;

/** The shapes' outermost points, all around: the corners of a block, and enough of a round shape's. */
export function outermostOf(shapes: readonly Shape[]): Vec3[] {
  const axes: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const spread = Array.from({ length: DIRECTIONS / 2 }, (_, i) => evenly(i, DIRECTIONS / 2));
  // Each line both ways.
  const found = [...axes, ...spread].map((line) => ({ line, least: Infinity, most: -Infinity, first: line, last: line }));
  for (const { attributes } of shapes) {
    const { values } = attributes.get('POSITION')!;
    for (let i = 0; i < values.length; i += 3) {
      const [x, y, z] = [values[i]!, values[i + 1]!, values[i + 2]!];
      for (const side of found) {
        const far = x * side.line[0] + y * side.line[1] + z * side.line[2];
        if (far < side.least) [side.least, side.first] = [far, [x, y, z]];
        if (far > side.most) [side.most, side.last] = [far, [x, y, z]];
      }
    }
  }
  const points = found.flatMap(({ first, last }) => [first, last]).map((point) => point.map((x) => Math.round(x * 1e6) / 1e6 + 0) as Vec3);
  return [...new Map(points.map((point) => [point.join(), point])).values()];
}

/** The `i`th of `count` directions spread evenly over half a ball: from the other side each is the same line. */
function evenly(i: number, count: number): Vec3 {
  const [up, turn] = [(i + 0.5) / count, i * Math.PI * (3 - Math.sqrt(5))];
  const out = Math.sqrt(1 - up * up);
  return [out * Math.cos(turn), up, out * Math.sin(turn)];
}

/** From how many sides the middle is looked at. */
const SIDES = 100;

/** Whether the shapes' surface is met from every side on the line through the middle of their box. */
export function isFilled(shapes: readonly Shape[]): boolean {
  const centre = middle(boxOf(shapes));
  let open = Array.from({ length: SIDES }, (_, i) => evenly(i, SIDES));
  for (const [a, b, c] of trianglesOf(shapes)) {
    const [p, q, r] = [sub(a, centre), sub(b, centre), sub(c, centre)];
    const [n0, n1, n2] = [cross(p, q), cross(q, r), cross(r, p)];
    open = open.filter((line) => {
      const [x, y, z] = [dot(line, n0), dot(line, n1), dot(line, n2)];
      // A triangle without an area meets nothing.
      return Math.abs(x + y + z) < 1e-12 || !((x >= 0 && y >= 0 && z >= 0) || (x <= 0 && y <= 0 && z <= 0));
    });
    if (open.length === 0) return true;
  }
  return false;
}

function* trianglesOf(shapes: readonly Shape[]): Generator<Triangle> {
  for (const { attributes, indices } of shapes) {
    const { values } = attributes.get('POSITION')!;
    const point = (i: number): Vec3 => [values[3 * i]!, values[3 * i + 1]!, values[3 * i + 2]!];
    for (let i = 0; i < indices.length; i += 3) yield [point(indices[i]!), point(indices[i + 1]!), point(indices[i + 2]!)];
  }
}

/** What is left of a flat polygon on one `side` of a plane across an axis. */
function cut(polygon: readonly Vec3[], axis: number, at: number, side: 1 | -1): Vec3[] {
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const [da, db] = [side * (a[axis]! - at), side * (b[axis]! - at)];
    const kept = da >= 0 ? [a] : [];
    if (da * db < 0) kept.push(a.map((x, j) => x + ((b[j]! - x) * da) / (da - db)) as Vec3);
    return kept;
  });
}

/** Thinner than this counts as this thick, so that flat boxes have a volume to compare. */
const THIN = 1e-3;
const volume = ({ min, max }: Box3) => min.reduce((product, low, i) => product * (max[i]! - low + THIN), 1);
const around = (a: Box3, b: Box3): Box3 => ({ min: a.min.map((x, i) => Math.min(x, b.min[i]!)) as Vec3, max: a.max.map((x, i) => Math.max(x, b.max[i]!)) as Vec3 });

/** Join boxes, two at a time, for as long as that adds hardly any empty space. */
function joined(boxes: Box3[]): Box3[] {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const both = around(boxes[i]!, boxes[j]!);
      if (volume(both) > LOOSE * (volume(boxes[i]!) + volume(boxes[j]!))) continue;
      boxes[i] = both;
      boxes.splice(j, 1);
      // It may now fit with one that was passed over before.
      j = i;
    }
  }
  return boxes;
}

/** Four decimals are a ten thousandth of the Assembly; more would only make the data longer. A flat piece gets some thickness, or nothing would meet it. */
const rounded = ({ min, max }: Box3): Box3 => ({ min: min.map((x) => Math.floor(x * 1e4 - 0.5) / 1e4) as Vec3, max: max.map((x) => Math.ceil(x * 1e4 + 0.5) / 1e4) as Vec3 });
