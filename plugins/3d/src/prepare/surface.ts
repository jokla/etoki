/**
 * Where a Part's surface is, as a few boxes. The one box around a Part says it fills all of it, so
 * a frame would hide the screen it holds. These follow the surface: what is empty between them can
 * be seen through. They are data for Components, which have no triangles to ask.
 */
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
