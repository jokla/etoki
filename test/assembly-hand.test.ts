/** Turning an Assembly by hand and its way back (`plugins/3d/src/hand.ts`), as plain maths. */
import { describe, expect, it } from 'vitest';
import { sub } from '../plugins/3d/src/box.ts';
import type { Camera } from '../plugins/3d/src/camera.ts';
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
