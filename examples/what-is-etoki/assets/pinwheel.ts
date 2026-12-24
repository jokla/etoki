/**
 * The pinwheel's wheel, shared by the scene (assets/scene.ts) and the video of it lying flat
 * (assets/pinwheel-flat.ts). Millimetres; the wheel faces +Z with its hub at the origin.
 */
import { draw, makeCylinder, makeSphere, type Shape3D } from 'replicad';
import type { CodePart } from 'etoki-3d';

/** Each blade, and the lighter back of its paper where it is folded over. */
export const BLADE_COLOURS = [
  ['#e63946', '#ff8b8f'],
  ['#f77f1c', '#ffbe7a'],
  ['#f2c21b', '#ffe58a'],
  ['#27a567', '#86dcae'],
  ['#2878d8', '#8dbcf5'],
  ['#8a4fd0', '#c6a2f0'],
] as const;

/** The blades and the hub, named under `prefix` ("pinwheel/blade-1"). */
export function wheel(prefix: string, radius = 55): CodePart[] {
  const parts: CodePart[] = BLADE_COLOURS.flatMap(([front, back], i) => {
    // A straight leading edge, a round end, and a curved way back to the hub.
    const sail = draw([4, 0])
      .lineTo([radius, 0])
      .threePointsArcTo([radius * 0.62, radius * 0.5], [radius * 0.93, radius * 0.32])
      .threePointsArcTo([4, 0], [radius * 0.32, radius * 0.16])
      .close()
      .sketchOnPlane('XY', 0)
      .extrude(1) as Shape3D;
    // The corner of the paper folded over towards the hub, lying on the blade.
    const fold = draw([radius * 0.1, 0])
      .lineTo([radius * 0.985, 0])
      .threePointsArcTo([radius * 0.1, 0], [radius * 0.55, radius * 0.17])
      .close()
      .sketchOnPlane('XY', 1)
      .extrude(1.4) as Shape3D;
    // Each blade leans out of the plane along its leading edge, as folded paper does.
    const place = (shape: Shape3D) => shape.rotate(-20, [0, 0, 0], [1, 0, 0]).rotate((i * 360) / BLADE_COLOURS.length, [0, 0, 0], [0, 0, 1]);
    return [
      { name: `${prefix}/blade-${i + 1}`, colour: front, shape: place(sail) },
      { name: `${prefix}/fold-${i + 1}`, colour: back, shape: place(fold) },
    ];
  });
  parts.push({ name: `${prefix}/hub`, colour: '#f2f0ea', shape: makeCylinder(6, 9, [0, 0, -3], [0, 0, 1]).fuse(makeSphere(6).translate(0, 0, 6)) });
  return parts;
}
