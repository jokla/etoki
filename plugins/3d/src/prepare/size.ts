/** Sizes of shapes, and Assembly units (see PreparedAssembly). */
import type { Box3 } from '../model.ts';
import type { PartShapes } from './parts.ts';
import type { Shape } from './shapes.ts';

export function boxOf(shapes: readonly Shape[]): Box3 {
  const box: Box3 = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const { attributes } of shapes) {
    attributes.get('POSITION')!.values.forEach((value, i) => {
      const axis = (i % 3) as 0 | 1 | 2;
      box.min[axis] = Math.min(box.min[axis], value);
      box.max[axis] = Math.max(box.max[axis], value);
    });
  }
  return box;
}

/** Turn shapes from a file whose z is up so that y is, in place. What faced the viewer in CAD's front view (-y) faces the front (z). */
export function standUp(shapes: readonly Shape[]): void {
  for (const { attributes } of shapes) {
    for (const name of ['POSITION', 'NORMAL']) {
      const { values } = attributes.get(name)!;
      for (let i = 0; i < values.length; i += 3) [values[i + 1], values[i + 2]] = [values[i + 2]!, -values[i + 1]!];
    }
  }
}

/** Move and scale the Parts, together and in place, so that their longest side is 1 and their centre the origin. */
export function toUnitSize(parts: readonly PartShapes[]): void {
  const shapes = parts.flatMap((p) => p.shapes);
  const { min, max } = boxOf(shapes);
  const size = Math.max(...max.map((high, i) => high - min[i]!));
  for (const { attributes } of shapes) {
    const { values } = attributes.get('POSITION')!;
    for (let i = 0; i < values.length; i++) values[i] = (values[i]! - (min[i % 3]! + max[i % 3]!) / 2) / (size || 1);
  }
}
