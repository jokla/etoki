/**
 * The pinwheel's wheel, shared by the scene (assets/scene.ts) and the clip of it spinning
 * (assets/pinwheel-clip.ts). Millimetres; the wheel faces +Z with its hub at the origin.
 */
import { draw, makeCylinder, makeSphere, type Shape3D } from 'replicad';
import type { CodePart } from 'etoki-3d';

export const BLADE_COLOURS = ['#e63946', '#f4a41c', '#2a9d8f', '#3a6fd8'];

/** The four blades and the hub, named under `prefix` ("pinwheel/blade-1"). */
export function wheel(prefix: string, radius = 55): CodePart[] {
  const parts: CodePart[] = BLADE_COLOURS.map((colour, i) => {
    const sail = draw([5, 0])
      .lineTo([radius, 0])
      .lineTo([radius * 0.74, radius * 0.74])
      .close()
      .sketchOnPlane('XY', 0)
      .extrude(1.2) as Shape3D;
    // Each sail leans out of the plane along its leading edge, as folded paper does.
    const shape = sail.rotate(24, [0, 0, 0], [1, 0, 0]).rotate(i * 90, [0, 0, 0], [0, 0, 1]);
    return { name: `${prefix}/blade-${i + 1}`, colour, shape };
  });
  parts.push({ name: `${prefix}/hub`, colour: '#f2f0ea', shape: makeCylinder(6, 8, [0, 0, -2], [0, 0, 1]).fuse(makeSphere(6).translate(0, 0, 6)) });
  return parts;
}
