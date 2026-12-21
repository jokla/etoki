/**
 * "How a camera sees": a made-up camera on a stand films a pinwheel, and a cable joins it to a
 * monitor. Written as code with replicad (OpenCascade); the 3D Plugin runs this file while
 * preparing. Millimetres, Y up (the Model says `up: y`); the camera looks along +X.
 */
import { drawRoundedRectangle, makeBox, makeCylinder, makeSphere, type Shape3D } from 'replicad';
import { defineParts, type CodePart } from 'etoki-3d';
import { wheel } from './pinwheel.ts';

/** Where the camera's optical axis is: its height, and where the pinwheel's hub stands on it. */
const HEIGHT = 70;
const WHEEL_X = 180;

export default defineParts(() => {
  const parts: CodePart[] = [];
  const add = (name: string, colour: string, shape: Shape3D) => parts.push({ name, colour, shape });

  // The camera is built along +Z (front forwards), then turned to look along +X and lifted.
  const toWorld = (shape: Shape3D) => shape.rotate(90, [0, 0, 0], [0, 1, 0]).translate(0, HEIGHT, 0);
  const cam = (name: string, colour: string, shape: Shape3D) => add(name, colour, toWorld(shape));
  const plate = (w: number, h: number, r: number, z: number, depth: number) => drawRoundedRectangle(w, h, r).sketchOnPlane('XY', z).extrude(depth) as Shape3D;
  const cyl = (r: number, h: number, z: number) => makeCylinder(r, h, [0, 0, z], [0, 0, 1]);
  const tube = (ro: number, ri: number, h: number, z: number) => cyl(ro, h, z).cut(cyl(ri, h + 2, z - 1));

  let body = plate(46, 44, 6, -25, 50).fillet(2, (e) => e.inPlane('XY', 25));
  body = body.cut(plate(40, 38, 3, -26, 48)).cut(cyl(12, 10, 20));
  cam('camera/body', '#2b2f36', body);
  cam('camera/back', '#2b2f36', plate(46, 44, 6, -29, 4).chamfer(0.6, (e) => e.inPlane('XY', -29)).fuse(makeBox([-6, -6, -33], [6, 6, -29])));
  cam('camera/barrel', '#9aa0a8', tube(15, 12.6, 33, 25));
  cam('camera/ring', '#c9a24a', tube(17, 12.6, 6, 56).chamfer(0.6, (e) => e.ofCurveType('CIRCLE')));
  const lens = (z: number, R1: number, R2: number, th: number) =>
    makeSphere(R1).translate(0, 0, z + th - R1).intersect(makeSphere(R2).translate(0, 0, z + R2)).intersect(cyl(12.4, 40, z - 10));
  cam('camera/lens-1', '#bcd9f2', lens(48, 30, 60, 5));
  cam('camera/lens-2', '#bcd9f2', lens(38, 40, 40, 4.4));
  cam('camera/lens-3', '#bcd9f2', lens(28, 60, 30, 4));
  cam('camera/filter', '#d46a8c', plate(20, 14, 0.6, -6, 0.8));
  cam('camera/sensor-package', '#33373d', plate(22, 16, 0.8, -14, 2));
  // 16:9, like the clip; the back edges are bevelled so the face towards the lens is the largest flat one.
  cam('camera/sensor-die', '#5a7fb8', makeBox([-8, -4.5, -12], [8, 4.5, -11.2]).chamfer(0.3, (e) => e.inPlane('XY', -12)));
  cam('camera/board', '#1f7a4d', plate(38, 36, 2.6, -18, 1.4));
  [[11, 6, 6, 8], [-11, -5, 5, 6], [-11, 8, 4, 4]].forEach(([x, y, w, h], i) =>
    cam(`camera/chip-${i + 1}`, '#24272c', makeBox([x! - w! / 2, y! - h! / 2, -19.2], [x! + w! / 2, y! + h! / 2, -18])),
  );

  // The camera's stand, below it on the table (y = 0).
  add('stand/post', '#3a3d42', makeCylinder(4, HEIGHT - 22, [0, 0, 0], [0, 1, 0]));
  add('stand/foot', '#3a3d42', makeCylinder(26, 4, [0, 0, 0], [0, 1, 0]).chamfer(1, (e) => e.inBox([-40, 3.9, -40], [40, 4.1, 40])));

  // The light: two rays from the top and the bottom of the wheel, crossing in the lens, so the top lands at the bottom of the sensor.
  const ray = (from: [number, number, number], to: [number, number, number]) => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const length = Math.hypot(d[0]!, d[1]!, d[2]!);
    return makeCylinder(0.9, length, from, [d[0]! / length, d[1]! / length, d[2]! / length]);
  };
  const crossing: [number, number, number] = [41, HEIGHT, 0];
  const sensor = -11.2;
  for (const [name, side] of [['ray-top', 1], ['ray-bottom', -1]] as const) {
    const start: [number, number, number] = [WHEEL_X - 4, HEIGHT + side * 48, 0];
    const slope = (start[1] - HEIGHT) / (start[0] - crossing[0]);
    const end: [number, number, number] = [sensor, HEIGHT + slope * (sensor - crossing[0]), 0];
    add(`light/${name}`, '#ff9d14', ray(start, crossing).fuse(ray(crossing, end)) as Shape3D);
  }

  // The pinwheel, facing the camera, on its stick.
  for (const part of wheel('pinwheel')) parts.push({ ...part, shape: (part.shape as Shape3D).rotate(-90, [0, 0, 0], [0, 1, 0]).translate(WHEEL_X, HEIGHT, 0) });
  add('pinwheel/stick', '#d9c7a0', makeCylinder(2.2, HEIGHT + 2, [WHEEL_X + 6, 0, 0], [0, 1, 0]));
  add('pinwheel/foot', '#3a3d42', makeCylinder(16, 4, [WHEEL_X + 6, 0, 0], [0, 1, 0]));

  // The monitor, behind the camera and facing the front.
  const MX = -150;
  add('monitor/foot', '#3a3d42', makeBox([MX - 40, 0, -30], [MX + 40, 5, 10]).fillet(2, (e) => e.inBox([MX - 50, 4.9, -40], [MX + 50, 5.1, 20])));
  add('monitor/neck', '#3a3d42', makeBox([MX - 8, 5, -18], [MX + 8, 70, -8]));
  add('monitor/bezel', '#1c1e22', drawRoundedRectangle(170, 100, 5).sketchOnPlane('XY', -8).extrude(10).translate(MX, 120, 0).fillet(1.5, (e) => e.inPlane('XY', 2)) as Shape3D);
  // 16:9, bevelled at the back so its front is the largest flat face.
  add('monitor/screen', '#08090c', makeBox([MX - 78, 75, 2], [MX + 78, 165, 3]).chamfer(0.4, (e) => e.inPlane('XY', 2)));

  // The cable, from the back of the camera down to the table and along it to the monitor's foot, in six lengths.
  const path: [number, number, number][] = [[-33, HEIGHT, 0], [-48, HEIGHT, 0], [-60, 40, 0], [-64, 3, 0], [-90, 3, 0], [-130, 3, -10], [MX + 30, 3, -14]];
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const length = Math.hypot(d[0]!, d[1]!, d[2]!);
    const piece = makeCylinder(2.6, length, a, [d[0]! / length, d[1]! / length, d[2]! / length]).fuse(makeSphere(2.6).translate(...b));
    add(`cable/length-${i + 1}`, '#202124', piece as Shape3D);
  }
  return parts;
});
