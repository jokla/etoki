/** Which shapes make up which Part. */
import type { Shape } from './shapes.ts';

export interface PartShapes {
  name: string;
  shapes: Shape[];
}

/** One Part per outermost name in the file, in the file's order. */
export function groupShapes(shapes: readonly Shape[]): PartShapes[] {
  const parts = new Map<string, Shape[]>();
  for (const shape of shapes) {
    const name = shape.path[0]!;
    const own = parts.get(name);
    if (own === undefined) parts.set(name, [shape]);
    else own.push(shape);
  }
  return [...parts].map(([name, shapes]) => ({ name, shapes }));
}
