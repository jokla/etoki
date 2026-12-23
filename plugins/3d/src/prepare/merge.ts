/** Merging: each piece of a Part is one call to draw it, and CAD files have hundreds of shapes. */
import type { Material } from '@gltf-transform/core';
import type { Attribute, Shape } from './shapes.ts';

/** All triangles of one Part that have one material. */
export type Piece = Omit<Shape, 'path' | 'node'>;

/** The shapes of a Part as one piece per material, in the order the materials first come. */
export function merge(shapes: readonly Shape[]): Piece[] {
  const byMaterial = new Map<Material | null, Shape[]>();
  for (const shape of shapes) byMaterial.set(shape.material, [...(byMaterial.get(shape.material) ?? []), shape]);
  return [...byMaterial].map(([material, same]) => ({ material, ...join(same) }));
}

const vertices = (shape: Shape) => shape.attributes.get('POSITION')!.values.length / 3;

function join(shapes: readonly Shape[]): Pick<Piece, 'attributes' | 'indices'> {
  const count = shapes.reduce((sum, shape) => sum + vertices(shape), 0);
  const attributes = new Map<string, Attribute>();
  for (const [name, { size }] of shapes.flatMap((s) => [...s.attributes])) {
    if (attributes.has(name)) continue;
    // A shape without colours is white, which leaves its material as it is.
    const values = new Float64Array(count * size).fill(name === 'COLOR_0' ? 1 : 0);
    let at = 0;
    for (const shape of shapes) {
      const own = shape.attributes.get(name);
      if (own !== undefined) values.set(own.values, at);
      at += vertices(shape) * size;
    }
    attributes.set(name, { size, values });
  }
  const indices = new Uint32Array(shapes.reduce((sum, shape) => sum + shape.indices.length, 0));
  let [at, first] = [0, 0];
  for (const shape of shapes) {
    for (const index of shape.indices) indices[at++] = first + index;
    first += vertices(shape);
  }
  return { attributes, indices };
}
