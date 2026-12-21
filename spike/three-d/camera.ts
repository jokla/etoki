/**
 * A made-up camera module as code, written with replicad (OpenCascade) and saved as STEP, the
 * way a CAD tool would. Optical axis +Z, front forwards, millimetres. "board/chip-1" means
 * shape "chip-1" of the Part "board".
 */
import { drawPolysides, drawRoundedRectangle, exportSTEP, makeBox, makeCylinder, makeSphere, setOC, type Shape3D } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export async function cameraStep(): Promise<Buffer> {
  const wasm = createRequire(join(process.cwd(), 'package.json')).resolve('replicad-opencascadejs/wasm');
  setOC((await (initOpenCascade as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync(wasm), print: () => {} })) as Parameters<typeof setOC>[0]);
  const parts: { name: string; color: string; shape: Shape3D }[] = [];
  const add = (name: string, color: string, shape: Shape3D) => parts.push({ name, color, shape });
  const plate = (w: number, r: number, h: number, z: number) => drawRoundedRectangle(w, w, r).sketchOnPlane('XY', z).extrude(h) as Shape3D;
  const cyl = (r: number, h: number, x: number, y: number, z: number) => makeCylinder(r, h, [x, y, z], [0, 0, 1]);
  const corners: [number, number][] = [[-15.5, -15.5], [15.5, -15.5], [15.5, 15.5], [-15.5, 15.5]];
  const tube = (ro: number, ri: number, h: number, z: number) => cyl(ro, h, 0, 0, z).cut(cyl(ri, h + 2, 0, 0, z - 1));

  let front = plate(40, 5, 14, 0).fillet(1.6, (e) => e.inPlane('XY', 14)).chamfer(0.4, (e) => e.inPlane('XY', 0));
  front = front.cut(plate(35, 3, 11, -1)).cut(cyl(11.5, 20, 0, 0, 0));
  for (const [x, y] of corners) front = front.fuse(cyl(2.6, 10.5, x, y, 0)).cut(cyl(1.1, 9, x, y, -1));
  add('housing-front', '#2b2f36', front);
  let back = plate(40, 5, 5, -5).fillet(1.4, (e) => e.inPlane('XY', -5)).cut(plate(35, 3, 4, -3));
  for (const [x, y] of corners) back = back.cut(cyl(1.3, 10, x, y, -6)).cut(cyl(2.3, 2, x, y, -5.01));
  back = back.cut(makeBox([-6, -21, -3], [6, -15, 1]));
  for (let i = -3; i <= 3; i++) back = back.cut(drawRoundedRectangle(18, 1.4, 0.69).sketchOnPlane('XY', -6).extrude(1.8).translate(0, i * 3, 0) as Shape3D);
  add('housing-back', '#2b2f36', back);
  add('gasket', '#e4572e', drawRoundedRectangle(38.4, 38.4, 4.4).cut(drawRoundedRectangle(36, 36, 3.4)).sketchOnPlane('XY', -0.35).extrude(0.7) as Shape3D);

  let barrel = tube(11.3, 9.4, 17, 7);
  for (let i = 0; i < 4; i++) barrel = barrel.cut(tube(12, 10.8, 0.6, 16 + i * 1.5));
  add('barrel', '#9aa0a8', barrel.chamfer(0.3, (e) => e.inPlane('XY', 24)));
  let ring = tube(13.4, 9.4, 3, 24).chamfer(0.5, (e) => e.ofCurveType('CIRCLE'));
  for (let i = 0; i < 36; i++) { const a = (i / 36) * 2 * Math.PI; ring = ring.cut(cyl(0.45, 5, 13.5 * Math.cos(a), 13.5 * Math.sin(a), 23)); }
  add('lens-ring', '#c9a24a', ring);
  const lens = (z: number, r: number, R1: number, R2: number, th: number) => makeSphere(R1).translate(0, 0, z + th - R1).intersect(makeSphere(R2).translate(0, 0, z + R2)).intersect(cyl(r, 20, 0, 0, z - 5));
  add('lens-1', '#bcd9f2', lens(20.5, 9.2, 16, 40, 4.2));
  add('lens-2', '#bcd9f2', lens(15.5, 9.2, 30, 22, 4));
  add('lens-3', '#bcd9f2', lens(10, 9.2, 24, 34, 3.6));
  add('spacer-1', '#4a4f57', tube(9.3, 7.4, 0.8, 19.7));
  add('spacer-2', '#4a4f57', tube(9.3, 6.2, 0.8, 14.4));
  add('ir-filter', '#d46a8c', plate(13, 0.6, 0.6, 5.4));
  add('sensor/package', '#33373d', plate(15, 0.6, 1.6, 2).cut(plate(11.6, 0.3, 2, 2.9)));
  add('sensor/die', '#5a7fb8', plate(11, 0.1, 0.4, 2.9));
  let pcb = plate(34, 2.6, 1.2, 0.7);
  for (const [x, y] of corners) pcb = pcb.cut(cyl(3, 4, x, y, -1));
  add('board/pcb', '#1f7a4d', pcb);
  const chips: [number, number, number, number][] = [[10.2, 3, 4, 7], [-10.6, -2, 3.6, 5], [-10.4, 6.4, 3, 3]];
  chips.forEach(([x, y, w, h], i) => add(`board/chip-${i + 1}`, '#24272c', makeBox([x - w / 2, y - h / 2, 1.9], [x + w / 2, y + h / 2, 2.9])));
  for (let i = 0; i < 9; i++) { add(`board/cap-${i + 1}`, '#c8a883', makeBox([-8 + i * 2, 9.4, 1.9], [-7 + i * 2, 11, 2.7])); }
  add('board/connector', '#e9e4d6', makeBox([-5, -15.5, -1.8], [5, -11.5, 0.7]).cut(makeBox([-4.2, -17, -1.2], [4.2, -12.5, 0.1])));
  corners.forEach(([x, y], i) => add(`screw-${i + 1}`, '#c7ccd3', cyl(2.1, 1.7, x, y, -5).chamfer(0.25, (e) => e.inPlane('XY', -5)).fuse(cyl(1, 11, x, y, -3.4)).cut(drawPolysides(1.05, 6).sketchOnPlane('XY', -5.1).extrude(1.2).translate(x, y, 0) as Shape3D)));
  return Buffer.from(await exportSTEP(parts, { unit: 'MM' }).arrayBuffer());
}
