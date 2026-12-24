/** Turning an Assembly by hand and its way back (`plugins/3d/src/hand.ts`), as plain maths. */
import { describe, expect, it } from 'vitest';
import { sub } from '../plugins/3d/src/box.ts';
import { cameraOf, frame, poseFrom, project, type Camera } from '../plugins/3d/src/camera.ts';
import { Hand, type Told } from '../plugins/3d/src/hand.ts';

const TOLD: Told = { camera: { position: [0, 0.5, 2.5], target: [0, 0, 0], fov: 28 }, aspect: 16 / 9, parts: [{ min: [-0.5, -0.2, -0.2], max: [0.5, 0.2, 0.2] }] };
const FPS = 60;

/** The camera in each frame of the way back, after this drag and zoom, and how long that takes. */
function wayBack(right: number, down: number, zoom: number, told: (time: number) => Told = () => TOLD): { seconds: number; cameras: Camera[] } {
  const hand = new Hand();
  hand.camera(TOLD);
  hand.turn(right, down);
  hand.zoom(zoom);
  const cameras = [hand.camera(TOLD)];
  const seconds = hand.wayBack();
  for (let i = 0; i <= seconds * FPS + 2; i++) {
    hand.release(Math.min(1, i / FPS / seconds));
    cameras.push(hand.camera(told(i / FPS)));
  }
  return { seconds, cameras };
}

const reach = ({ position, target }: Camera) => Math.hypot(...sub(position, target));
/** How far the picture changes from one frame to the next: the camera's step, as a share of how far it stands. */
const steps = (cameras: Camera[]) => cameras.slice(1).map((c, i) => Math.hypot(...sub(c.position, cameras[i]!.position)) / Math.min(reach(c), reach(cameras[i]!)));

describe('an Assembly turned by hand', () => {
  it('turns half round with a drag as long as the shorter side of the picture, and follows the mouse', () => {
    const turnedBy = (right: number, down: number) => {
      const hand = new Hand();
      hand.camera(TOLD);
      hand.turn(right, down);
      return poseFrom(hand.camera(TOLD));
    };
    const { yaw, pitch } = poseFrom(TOLD.camera);
    // The camera goes to the left when the product is to turn to the right.
    expect(turnedBy(0.5, 0).yaw - yaw).toBeCloseTo(-Math.PI / 2, 6);
    expect(turnedBy(0, 0.1).pitch - pitch).toBeCloseTo(Math.PI / 10, 6);
  });
});

describe('the way back of an Assembly turned by hand', () => {
  it('takes longer from further away, within bounds', () => {
    const near = wayBack(0.05, 0, 1).seconds;
    const far = wayBack(0.4, 0.1, 0.4).seconds;
    expect(near).toBeGreaterThan(0.7);
    expect(near).toBeLessThan(1);
    expect(far).toBeGreaterThan(1.3);
    expect(wayBack(1, 0.5, 8).seconds).toBeLessThanOrEqual(2.2);
  });

  it.each([['turned', 0.4, 0.1, 1], ['far away', 0, 0, 0.4], ['turned and far away', 0.4, 0.1, 0.4], ['close', 0, 0, 3]])('never rushes when it was %s', (_, right, down, zoom) => {
    const { cameras } = wayBack(right, down, zoom);
    const all = steps(cameras);
    expect(Math.max(...all)).toBeLessThan(0.05);
    // No jolt either: the pace changes little from frame to frame, also at both ends.
    all.slice(1).forEach((step, i) => expect(Math.abs(step - all[i]!), `frame ${i}`).toBeLessThan(0.006));
    expect(cameras.at(-1)).toEqual(TOLD.camera);
  });

  it('ends at a camera that moves on meanwhile, without a jolt', () => {
    const told = (time: number): Told => ({ ...TOLD, camera: { ...TOLD.camera, position: [0.6 * time, 0.5, 2.5] } });
    const { cameras, seconds } = wayBack(0.4, 0.1, 0.4, told);
    expect(Math.max(...steps(cameras))).toBeLessThan(0.05);
    expect(cameras.at(-1)!.position[0]).toBeGreaterThan(0.6 * seconds);
  });
});

describe('an Assembly without perspective turned by hand', () => {
  const parts = [{ min: [-0.5, -0.2, -0.2] as [number, number, number], max: [0.5, 0.2, 0.2] as [number, number, number] }];
  const told: Told = { camera: cameraOf(frame(parts[0]!, { side: { yaw: 0, pitch: 0 }, aspect: 16 / 9, fill: 0.86, flat: true })), aspect: 16 / 9, parts };
  const area = { x: 0, y: 0, width: 1600, height: 900 };
  /** How high the middle of the end of the box nearer the front comes out. */
  const tall = (camera: Camera) => project(camera, area, [0, -0.2, 0])!.y - project(camera, area, [0, 0.2, 0])!.y;

  it('keeps its size while turned, without perspective, and zooms as far as any', () => {
    const hand = new Hand();
    hand.camera(told);
    hand.turn(0.25, 0);
    const turned = hand.camera(told);
    expect(turned.flat).toBe(true);
    expect(tall(turned) / tall(told.camera)).toBeCloseTo(1, 3);
    hand.zoom(2);
    expect(tall(hand.camera(told)) / tall(told.camera)).toBeCloseTo(2, 3);
    hand.zoom(100);
    expect(tall(hand.camera(told)) / tall(told.camera)).toBeCloseTo(8, 2);
  });

  it('comes back to the Script’s camera', () => {
    const hand = new Hand();
    hand.camera(told);
    hand.turn(0.4, 0.1);
    hand.zoom(0.5);
    hand.camera(told);
    hand.release(0.5);
    expect(poseFrom(hand.camera(told)).distance).toBeGreaterThan(poseFrom(told.camera).distance);
    hand.release(1);
    expect(hand.camera(told)).toEqual(told.camera);
  });
});
