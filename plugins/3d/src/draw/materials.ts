/** What the pieces of an Assembly are made of. */
import type { Material } from 'three';

/** A piece's material: the file's own. Each piece gets a copy, so that a Part can change without the others that look like it. */
export function pieceMaterial(own: Material): Material {
  return own.clone();
}
