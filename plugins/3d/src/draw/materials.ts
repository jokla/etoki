/** What the pieces of an Assembly are made of. */
import { Box3, DoubleSide, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Material, type Mesh } from 'three';
import { isMaterial, type MaterialName } from '../materials.ts';
import { setSurface, type Place, type SurfaceName } from './surfaces.ts';

/** What a material is made of: `make` gets how large one Assembly unit is in the piece's own coordinates, and the Part's thickness. */
interface Recipe {
  surface?: SurfaceName;
  make(units: number, thickness: number): MeshStandardMaterial;
}

const metal = (color: string, roughness: number) => () => new MeshStandardMaterial({ color, roughness, metalness: 1 });

const RECIPES: Record<MaterialName, Recipe> = {
  'white-plastic': { make: () => new MeshPhysicalMaterial({ color: '#e9ebed', roughness: 0.42, specularIntensity: 0.9 }) },
  'black-plastic': { make: () => new MeshPhysicalMaterial({ color: '#17181b', roughness: 0.36 }) },
  'brushed-aluminium': { surface: 'brushed', make: () => new MeshPhysicalMaterial({ color: '#dfe2e6', roughness: 0.34, metalness: 1, anisotropy: 0.75 }) },
  steel: { make: metal('#aab0b8', 0.2) },
  brass: { make: metal('#e6bd68', 0.2) },
  copper: { make: metal('#e4936f', 0.2) },
  rubber: { make: () => new MeshPhysicalMaterial({ color: '#252525', roughness: 0.88, specularIntensity: 0.6, sheen: 0.3, sheenRoughness: 0.5, sheenColor: '#a8a6a4' }) },
  'circuit-board': { surface: 'board', make: () => new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.32 }) },
  glass: { surface: 'glass', make: () => new MeshPhysicalMaterial({ color: '#dcefea', roughness: 0.02, ior: 1.5, transparent: true, side: DoubleSide }) },
  lens: {
    surface: 'lens',
    make: (units, thickness) =>
      new MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0,
        ior: 1.5,
        transmission: 1,
        thickness: 0.6 * thickness * units,
        attenuationColor: '#e3f1ff',
        attenuationDistance: thickness * 4,
        iridescence: 1,
        iridescenceIOR: 1.9,
        iridescenceThicknessRange: [0, 320],
      }),
  },
  screen: { surface: 'screen', make: () => new MeshPhysicalMaterial({ color: '#08090c', roughness: 0.07 }) },
  'image-sensor': { surface: 'sensor', make: () => new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.05 }) },
  glow: { surface: 'glow', make: () => new MeshStandardMaterial({ color: '#ff9d14', roughness: 1, metalness: 0 }) },
};

/** What has a pattern of its own is about as light as this; white is only what it is painted on. */
const PATTERNED: Partial<Record<MaterialName, number>> = { 'circuit-board': 0.55, 'image-sensor': 0.35, glow: 0.95 };

/** How light a piece is as the eye sees it, 0..1, and how much of it hides what is behind. For Styles, which give it a colour of their own. */
export function valueOf(piece: Mesh): { lightness: number; solid: number } {
  const own = piece.material as MeshPhysicalMaterial;
  const { name } = own;
  const material = isMaterial(name) ? (RECIPES[name].make(1, 1) as MeshPhysicalMaterial) : own;
  const { r, g, b } = material.color ?? { r: 0.2, g: 0.2, b: 0.2 };
  const clear = material.transparent || (material.transmission ?? 0) > 0 || name === 'glow';
  return { lightness: (isMaterial(name) ? PATTERNED[name] : undefined) ?? Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b), solid: clear ? 0.45 : 1 };
}

/** What a piece is made of, for its shadow: how much light it takes, 0..1. */
export function shadeOf(piece: Mesh): number {
  const material = piece.material as MeshPhysicalMaterial;
  if (material.name === 'glow') return 0;
  if (material.transparent || (material.transmission ?? 0) > 0) return 0.3;
  return 1;
}

/**
 * Give a piece its material: the one the Model names, whose name the prepared file has in place of
 * a material, or else the file's own. Each piece gets one of its own, so that a Part can change
 * without the others that look like it. `part` is the box around its Part.
 */
export function setMaterial(piece: Mesh, part: Box3): void {
  const own = piece.material as Material;
  if (!isMaterial(own.name)) {
    piece.material = own.clone();
    return;
  }
  piece.updateWorldMatrix(true, false);
  const half = part.getSize(new Vector3()).multiplyScalar(0.5);
  const place: Place = { matrix: new Matrix4().copy(piece.matrixWorld), middle: part.getCenter(new Vector3()), half };
  const { surface, make } = RECIPES[own.name];
  const units = 1 / new Vector3().setFromMatrixScale(piece.matrixWorld).x;
  piece.material = Object.assign(make(units, 2 * Math.min(half.x, half.y, half.z)), { name: own.name });
  if (surface !== undefined) setSurface(piece, surface, place);
}
