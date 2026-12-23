/** What a presenter does to the camera by hand, on top of what the Script tells it, and the way back: plain maths. */
import { ease } from 'etoki';
import { add, holds, middle, sub, through, union } from './box.ts';
import { axesOf, cameraOf, FILL, frame, nearestTurn, plan, poseFrom, sideOf, STEEPEST, type Camera, type Pose } from './camera.ts';
import { smooth } from './change.ts';
import type { Box3, Vec3 } from './model.ts';

/** What the camera is told by the Script, in a picture this much wider than high. */
export interface Told {
  camera: Camera;
  aspect: number;
  /** Where the Parts that can be seen are. */
  parts: readonly Box3[];
}

/** How the camera differs from what the Script says. It stays so while the Script's camera moves on. */
interface Offset {
  yaw: number;
  pitch: number;
  target: Vec3;
  /** How much bigger the product looks: 2 is twice. */
  zoom: number;
}

/** A drag as long as the picture's shorter side turns the product half round. */
const HALF_TURN = Math.PI;
/** The product can be made this much smaller than the Script shows it, and this much bigger. */
const ZOOM = { least: 0.4, most: 8 };
/** How near the camera comes to what it looks at, and how far it stays from all Parts once turned away. In Assembly units. */
const NEAR = 0.05;
const MARGIN = 0.15;
/** From this much turning on (radians), the camera stands clear of all Parts. */
const FAR_TURN = Math.PI / 4;
/** How far from a Part still counts as on it, for fingers. */
const REACH = 0.03;

/** Seconds the way back takes at least and at most, and how many more for each radian turned, or for looking 2.7 times bigger or smaller. */
const WAY_BACK = { least: 0.8, more: 0.6, most: 2.2 };

export class Hand {
  private told: Told | undefined;
  private offset: Offset | undefined;
  /** The way back to the Script's camera, once let go. `way` is planned when the next picture says where that is. */
  private back: { from: Pose; share: number; to?: Pose; way?: ReturnType<typeof plan> } | undefined;
  /** Where the camera was last, when that was not up to the Script alone. */
  private pose: Pose | undefined;

  /** The camera to draw with. The Script's own, unless the presenter turned it. */
  camera(told: Told): Camera {
    this.told = told;
    this.pose = this.poseFor(told);
    return this.pose === undefined ? told.camera : cameraOf(this.pose);
  }

  private poseFor(told: Told): Pose | undefined {
    const script = poseFrom(told.camera);
    if (this.back !== undefined) {
      const { from, share, to = from } = this.back;
      // From where it was a moment ago, for the Script's camera may turn past the point where its angle starts over.
      this.back.to = { ...script, ...nearestTurn(to, script) };
      this.back.way ??= plan(from, this.back.to, told.parts, true);
      return this.back.way(this.back.to, smooth(share));
    }
    return this.offset === undefined ? undefined : offsetPose(script, this.offset, told);
  }

  /** Turn the product as if dragged this far, in shares of the picture's shorter side. */
  turn(right: number, down: number): void {
    const offset = this.grab();
    if (offset === undefined) return;
    offset.yaw -= right * HALF_TURN;
    // Not further than straight up or down, so that turning back starts at once.
    const { pitch } = poseFrom(this.told!.camera);
    offset.pitch = clamp(pitch + offset.pitch + down * HALF_TURN, -STEEPEST, STEEPEST) - pitch;
  }

  zoom(by: number): void {
    const offset = this.grab();
    if (offset === undefined) return;
    const { base, nearest } = distances(poseFrom(this.told!.camera), offset, this.told!);
    offset.zoom = clamp(offset.zoom * by, ZOOM.least, Math.max(ZOOM.least, Math.min(ZOOM.most, base / nearest)));
  }

  /** How many seconds the way back is to take from here: longer from further away, so that it never rushes. */
  wayBack(): number {
    if (this.told === undefined || this.pose === undefined) return WAY_BACK.least;
    const script = poseFrom(this.told.camera);
    const { yaw, pitch } = nearestTurn(this.pose, script);
    const turned = Math.hypot(yaw - this.pose.yaw, pitch - this.pose.pitch);
    const zoomed = Math.abs(Math.log(this.pose.distance / script.distance));
    return Math.min(WAY_BACK.most, WAY_BACK.least + WAY_BACK.more * Math.hypot(turned, zoomed));
  }

  /** Go back to what the Script says: `share` 0 is where it was left, 1 is there. */
  release(share: number): void {
    if (this.offset !== undefined && this.pose !== undefined) this.back = { from: this.pose, share };
    this.offset = undefined;
    if (this.back !== undefined) this.back.share = share;
    if (share >= 1) this.back = undefined;
  }

  /** Whether a Part is at a point of the picture, given in shares of its width and height. Judged by the boxes around Parts. */
  holds(x: number, y: number): boolean {
    if (this.told === undefined) return false;
    const { aspect, parts, camera: script } = this.told;
    const { position, target, fov } = this.pose === undefined ? script : cameraOf(this.pose);
    const axes = axesOf(sideOf(sub(position, target)));
    const tall = Math.tan((fov * Math.PI) / 360);
    const ray = [0, 1, 2].map((i) => -axes.back[i]! + axes.right[i]! * (2 * x - 1) * tall * aspect + axes.up[i]! * (1 - 2 * y) * tall) as Vec3;
    return parts.some(({ min, max }) => {
      const near = { min: min.map((low) => low - REACH) as Vec3, max: max.map((high) => high + REACH) as Vec3 };
      return (through(near, position, ray)?.[1] ?? 0) > 0;
    });
  }

  /** Whether any Part can be seen, to take hold of. */
  holdsAny(): boolean {
    return (this.told?.parts.length ?? 0) > 0;
  }

  /** Take hold of the camera where it is, also on its way back. */
  private grab(): Offset | undefined {
    if (this.told === undefined) return undefined;
    if (this.back !== undefined) {
      const script = poseFrom(this.told.camera);
      const { yaw, pitch, target, distance } = this.pose ?? script;
      const offset: Offset = { yaw: yaw - script.yaw, pitch: pitch - script.pitch, target: sub(target, script.target), zoom: 1 };
      this.offset = { ...offset, zoom: distances(script, offset, this.told).base / distance };
      this.back = undefined;
    }
    this.offset ??= { yaw: 0, pitch: 0, target: [0, 0, 0], zoom: 1 };
    return this.offset;
  }
}

const clamp = (x: number, least: number, most: number) => Math.min(most, Math.max(least, x));

function offsetPose(script: Pose, offset: Offset, told: Told): Pose {
  const pose = { ...script, yaw: script.yaw + offset.yaw, pitch: clamp(script.pitch + offset.pitch, -STEEPEST, STEEPEST), target: add(script.target, offset.target) };
  const { base, nearest } = distances(script, offset, told);
  const distance = Math.max(nearest, base / offset.zoom);
  return { ...pose, distance, round: distance };
}

/**
 * How far the camera stands without zoom, and how near it may come. A close-up of a Part between
 * others can start right in the middle of them, so the more it is turned the further it stands back.
 */
function distances(script: Pose, offset: Offset, { aspect, parts }: Told): { base: number; nearest: number } {
  const side = { yaw: script.yaw + offset.yaw, pitch: clamp(script.pitch + offset.pitch, -STEEPEST, STEEPEST) };
  const target = add(script.target, offset.target);
  const point: Box3 = { min: target, max: target };
  const { back } = axesOf(side);
  const out = (boxes: readonly Box3[]) => through(union([...boxes, point]), target, back)?.[1] ?? 0;
  // Without perspective the camera is far from all Parts however it is turned or zoomed.
  const outside = script.flat ? 0 : out(parts);

  const before = axesOf(script).back;
  const angle = Math.acos(clamp(before.reduce((sum, x, i) => sum + x * back[i]!, 0), -1, 1));
  const share = ease(Math.min(1, angle / FAR_TURN));
  let clear = script.flat ? 0 : outside + MARGIN;
  if (parts.length > 0) {
    // With the whole Assembly in view, all of it stays in the picture however long it is on that side.
    const all = union(parts);
    if (Math.hypot(...sub(middle(all), target)) < 0.01) clear = Math.max(clear, frame(all, { side, aspect, fill: FILL.whole, flat: script.flat === true }).distance);
  }
  const base = script.distance + Math.max(0, clear - script.distance) * share;
  if (script.flat) return { base, nearest: 0 };
  const nearest = script.distance > outside ? outside : out(parts.filter((box) => holds(box, target)));
  return { base, nearest: Math.min(script.distance, nearest + NEAR) };
}
