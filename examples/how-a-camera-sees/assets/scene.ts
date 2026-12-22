/**
 * "How a camera sees": a made-up camera on a stand films a pinwheel, and a cable joins it to a
 * monitor. Written as code with replicad (OpenCascade); the 3D Plugin runs this file while
 * preparing. Millimetres, Y up (the Model says `up: y`); the camera looks along +X.
 */
import { assembleWire, drawRoundedRectangle, genericSweep, makeBox, makeBSplineApproximation, makeCircle, makeCylinder, makeSphere, type Shape3D } from 'replicad';
import { defineParts, type CodePart } from 'etoki-3d';
import { wheel } from './pinwheel.ts';

/** Where the camera's optical axis is: its height, and where the pinwheel's hub stands on it. */
const HEIGHT = 92;
/** The camera is drawn in its own millimetres and shown this much larger, so that it is the main thing in the picture. */
const S = 1.7;
const WHEEL_X = 190;
const WHEEL_RADIUS = 55;
/** Where the monitor stands on the table, x and z. */
const MONITOR = [-178, -84] as const;
type Vec = [number, number, number];

export default defineParts(() => {
  const parts: CodePart[] = [];
  const add = (name: string, colour: string, shape: Shape3D) => parts.push({ name, colour, shape });

  // The camera is built along +Z (front forwards), then turned to look along +X and lifted.
  const toWorld = (shape: Shape3D) => shape.rotate(90, [0, 0, 0], [0, 1, 0]).scale(S, [0, 0, 0]).translate(0, HEIGHT, 0);
  const cam = (name: string, colour: string, shape: Shape3D) => add(name, colour, toWorld(shape));
  const plate = (w: number, h: number, r: number, z: number, depth: number) => drawRoundedRectangle(w, h, r).sketchOnPlane('XY', z).extrude(depth) as Shape3D;
  const cyl = (r: number, h: number, z: number) => makeCylinder(r, h, [0, 0, z], [0, 0, 1]);
  const tube = (ro: number, ri: number, h: number, z: number) => cyl(ro, h, z).cut(cyl(ri, h + 2, z - 1));

  let body = plate(46, 44, 6, -25, 50).fillet(2, (e) => e.inPlane('XY', 25));
  body = body.cut(plate(40, 38, 3, -26, 48)).cut(cyl(12, 10, 20));
  // Cooling slots in the side towards the viewer, and a line where the front is joined on.
  for (let i = 0; i < 6; i++) body = body.cut(makeBox([-24, -9, -20 + i * 4], [-21.4, 9, -18 + i * 4]));
  body = body.cut(plate(48, 46, 6, 13, 0.7).cut(plate(44.8, 42.8, 5.4, 12, 3)));
  cam('camera/body', '#5b6b80', body);
  cam('camera/band', '#ff7a45', plate(46.7, 44.7, 6.3, 16, 3).cut(plate(45.6, 43.6, 5.8, 15, 5)));
  // A recording light on top, at the front, and a button behind it.
  cam('camera/led', '#ff3b30', cyl(2.2, 1.2, 0).rotate(-90, [0, 0, 0], [1, 0, 0]).translate(12, 22, 16));
  cam('camera/button', '#c9a24a', cyl(3.2, 1.6, 0).rotate(-90, [0, 0, 0], [1, 0, 0]).translate(-10, 22, 4));
  cam('camera/back', '#46546a', plate(46, 44, 6, -29, 4).chamfer(0.6, (e) => e.inPlane('XY', -29)).fuse(makeBox([-6, -14, -33], [6, -2, -29])));
  cam('camera/barrel', '#9aa0a8', tube(15, 12.6, 33, 25));
  // Ribs to turn it by.
  let grip = tube(16.6, 14.9, 11, 35);
  for (let i = 0; i < 36; i++) grip = grip.cut(cyl(0.55, 13, 34).translate(16.8, 0, 0).rotate(i * 10, [0, 0, 0], [0, 0, 1]));
  cam('camera/grip', '#202226', grip);
  cam('camera/ring', '#c9a24a', tube(17, 12.6, 6, 56).chamfer(0.6, (e) => e.ofCurveType('CIRCLE')));
  const lens = (z: number, R1: number, R2: number, th: number) =>
    makeSphere(R1).translate(0, 0, z + th - R1).intersect(makeSphere(R2).translate(0, 0, z + R2)).intersect(cyl(12.4, 40, z - 10));
  cam('camera/lens-1', '#bcd9f2', lens(48, 30, 60, 5));
  cam('camera/lens-2', '#bcd9f2', lens(38, 40, 40, 4.4));
  cam('camera/lens-3', '#bcd9f2', lens(28, 60, 30, 4));
  // Each lens in its metal rim.
  [[48, 5], [38, 4.4], [28, 4]].forEach(([z, th], i) => cam(`camera/rim-${i + 1}`, '#c9a24a', tube(12.5, 11.4, 2.6, z! + th! / 2 - 1.3)));
  cam('camera/filter', '#d46a8c', plate(20, 14, 0.6, -6, 0.8));
  cam('camera/sensor-package', '#33373d', plate(22, 16, 0.8, -14, 2));
  // 16:9, like the Footage; the back edges are bevelled so the face towards the lens is the largest flat one.
  cam('camera/sensor-die', '#5a7fb8', makeBox([-8, -4.5, -12], [8, 4.5, -11.2]).chamfer(0.3, (e) => e.inPlane('XY', -12)));
  cam('camera/board', '#1f7a4d', plate(38, 36, 2.6, -18, 1.4));
  [[11, 6, 6, 8], [-11, -5, 5, 6], [-11, 8, 4, 4]].forEach(([x, y, w, h], i) =>
    cam(`camera/chip-${i + 1}`, '#24272c', makeBox([x! - w! / 2, y! - h! / 2, -19.2], [x! + w! / 2, y! + h! / 2, -18])),
  );

  // The camera's stand, below it on the table (y = 0).
  add('stand/post', '#3a3d42', makeCylinder(5, HEIGHT - 22 * S, [0, 0, 0], [0, 1, 0]));
  add('stand/foot', '#3a3d42', makeCylinder(32, 5, [0, 0, 0], [0, 1, 0]).chamfer(1, (e) => e.inBox([-40, 4.9, -40], [40, 5.1, 40])));

  // The pinwheel, facing the camera but turned a little towards the front, on its stick.
  const TURNED = -90 + 35;
  for (const part of wheel('pinwheel', WHEEL_RADIUS)) parts.push({ ...part, shape: (part.shape as Shape3D).rotate(TURNED, [0, 0, 0], [0, 1, 0]).translate(WHEEL_X, HEIGHT, 0) });
  const behind = [WHEEL_X + 4 * Math.cos((35 * Math.PI) / 180), -4 * Math.sin((35 * Math.PI) / 180)] as const;
  add('pinwheel/stick', '#d9c7a0', makeCylinder(2, HEIGHT, [behind[0], 4, behind[1]], [0, 1, 0]));
  add('pinwheel/foot', '#3a3d42', makeCylinder(14, 4, [behind[0], 0, behind[1]], [0, 1, 0]).chamfer(1, (e) => e.inBox([-1e3, 3.9, -1e3], [1e3, 4.1, 1e3])));

  // The light: rays from the top, bottom and sides of the wheel, crossing in the middle lens, so the top lands at the bottom of the sensor.
  const ray = (from: Vec, to: Vec, radius = 0.7) => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const length = Math.hypot(d[0]!, d[1]!, d[2]!);
    return makeCylinder(radius, length, from, [d[0]! / length, d[1]! / length, d[2]! / length]);
  };
  const crossing: Vec = [40.2 * S, HEIGHT, 0];
  const sensor = -11.2 * S;
  const reach = WHEEL_RADIUS * 0.8;
  let light: Shape3D | undefined;
  for (const [dy, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    // A point of the wheel's own plane, which is turned with it.
    const start: Vec = [WHEEL_X + dz * reach * Math.sin((35 * Math.PI) / 180), HEIGHT + dy * reach, dz * reach * Math.cos((35 * Math.PI) / 180)];
    // The lenses bend it, so that the whole wheel fits on the sensor.
    const end: Vec = [sensor, HEIGHT - dy * 3.6 * S, -dz * 6 * S];
    const both = ray(start, crossing).fuse(ray(crossing, end)) as Shape3D;
    light = light === undefined ? both : (light.fuse(both) as Shape3D);
  }
  add('light/rays', '#ff9d14', light!);
  // Infrared goes the same way, but no further than the filter, where that stands in the open camera.
  const warm: Vec = [WHEEL_X - 12, HEIGHT + reach * 0.45, reach * 0.35];
  const stop = -5.6 * S + 0.05 * 483;
  // To the viewer's side of the other rays, so that one sees it end.
  const end: Vec = [stop, HEIGHT - 3.5 * S, 7 * S];
  add('light/infrared', '#ff2d2d', ray(warm, crossing, 1.1).fuse(ray(crossing, end, 1.1)) as Shape3D);

  // The monitor, behind the camera to the left, turned a little to the left.
  const monitor = (shape: Shape3D) => shape.rotate(-20, [0, 0, 0], [0, 1, 0]).translate(MONITOR[0], 0, MONITOR[1]);
  add('monitor/foot', '#6f7a89', monitor(makeBox([-35, 0, -31], [35, 5, 9]).fillet(8, (e) => e.inDirection('Y'))));
  add('monitor/neck', '#6f7a89', monitor(makeBox([-7, 5, -16], [7, 62, -7])));
  add('monitor/bezel', '#2f3640', monitor((drawRoundedRectangle(132, 80, 4).sketchOnPlane('XY', -7).extrude(8) as Shape3D).translate(0, 100, 0).fillet(1.2, (e) => e.inPlane('XY', 1))));
  // 16:9, bevelled at the back so that its front is the largest flat face.
  add('monitor/screen', '#08090c', monitor(makeBox([-60, 66.25, 1], [60, 133.75, 1.8]).chamfer(0.3, (e) => e.inPlane('XY', 1))));

  // The cable, from the back of the camera down to the table and along it to the monitor's foot: one
  // smooth curve through these points, in six lengths that light up one after the other.
  const [mx, mz] = MONITOR;
  const path: Vec[] = [[-33 * S, HEIGHT - 8 * S, 0], [-74, HEIGHT - 8 * S - 3, 2], [-90, 46, 12], [-84, 10, 26], [-104, 3.2, 28], [-138, 3.2, 2], [-142, 3.2, -44], [mx + 22, 3.2, mz - 6]];
  const lengths = 6;
  const steps = 14;
  for (let i = 0; i < lengths; i++) {
    const points = Array.from({ length: steps + 1 }, (_, k) => along(path, (i + k / steps) / lengths));
    const [a, b] = [points[0]!, points[1]!];
    const start = assembleWire([makeCircle(3, a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]])]);
    add(`cable/length-${i + 1}`, '#8b95a3', genericSweep(start, assembleWire([makeBSplineApproximation(points, { tolerance: 0.02 })]), { frenet: false }));
  }
  return parts;
});

/** A point on the smooth curve through `points` (Catmull-Rom), at 0..1 of the way. */
function along(points: readonly Vec[], share: number): Vec {
  const at = Math.min(share, 1) * (points.length - 1);
  const i = Math.min(Math.floor(at), points.length - 2);
  const t = at - i;
  const [p0, p1, p2, p3] = [points[Math.max(i - 1, 0)]!, points[i]!, points[i + 1]!, points[Math.min(i + 2, points.length - 1)]!];
  return [0, 1, 2].map((k) => 0.5 * (2 * p1[k]! + (p2[k]! - p0[k]!) * t + (2 * p0[k]! - 5 * p1[k]! + 4 * p2[k]! - p3[k]!) * t * t + (3 * p1[k]! - p0[k]! - 3 * p2[k]! + p3[k]!) * t ** 3)) as Vec;
}
