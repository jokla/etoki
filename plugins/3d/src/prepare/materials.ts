/** Giving Parts the materials their Model names. */
import type { Document, Material } from '@gltf-transform/core';
import type { Transmission } from '@gltf-transform/extensions';
import type { AssemblyFile } from '../model.ts';
import type { PartShapes } from './parts.ts';

/**
 * Replace what the file gave the Parts that have a material in the Model: its colours, textures and
 * materials. Returns the new materials. Each stands in the prepared GLB for one of src/draw/materials.ts, by its name.
 */
export function giveMaterials(document: Document, parts: readonly PartShapes[], { parts: models }: AssemblyFile): ReadonlySet<Material> {
  const given = new Map<string, Material>();
  for (const { name, shapes } of parts) {
    const material = models[name]?.material;
    if (material === undefined) continue;
    if (!given.has(material)) given.set(material, document.createMaterial(material));
    for (const shape of shapes) {
      shape.material = given.get(material)!;
      for (const attribute of shape.attributes.keys()) if (attribute !== 'POSITION' && attribute !== 'NORMAL') shape.attributes.delete(attribute);
    }
  }
  return new Set(given.values());
}

/** Whether light is bent on its way through a Part: it is a lens, or the file says that light goes through its material. */
export function refracts({ name, shapes }: PartShapes, { parts: models }: AssemblyFile): boolean {
  const material = models[name]?.material;
  if (material !== undefined) return material === 'lens';
  return shapes.some((shape) => (shape.material?.getExtension<Transmission>('KHR_materials_transmission')?.getTransmissionFactor() ?? 0) > 0);
}

/** Whether a material lets one see what is behind it: `glass` and `lens`, and file materials that blend or let light through. */
export function seeThrough(material: Material | null): boolean {
  if (material === null) return false;
  if (material.getName() === 'glass' || material.getName() === 'lens') return true;
  return material.getAlphaMode() === 'BLEND' || (material.getExtension<Transmission>('KHR_materials_transmission')?.getTransmissionFactor() ?? 0) > 0;
}
