/** Where the camera stands, how it gets from one place to another, and where that puts a point in the picture: plain maths. Lengths are in Assembly units. */
import type { Box } from 'etoki';
import { add, corners, dot, holds, middle, scale, sub, through, union } from './box.ts';
import type { Box3, Vec3 } from './model.ts';

export interface Camera {
  position: Vec3;
  /** The point it looks at; up on the screen is Y. */
  target: Vec3;
  /** The vertical field of view, in degrees. */
  fov: number;
}

/**
 * Which side something is seen from, in radians: `yaw` goes around it, from 0 at the front (+Z)
 * to the right (+X); `pitch` goes up. Yaw may be more than a full turn.
 */
export interface Side {
  yaw: number;
  pitch: number;
}

/** A place for the camera, in the terms it moves in: around what it looks at. */
export interface Pose extends Side {
  target: Vec3;
  distance: number;
  /** How far away it must be to keep what it shows in the picture from every side, at this pitch. */
  round: number;
}

/** Narrow, like a product photo: Parts far away do not look much smaller. */
const FOV = 28;
/** The share of the picture that the whole Assembly takes up, and a Part, which is seen with some of what is around it. */
export const FILL = { whole: 0.86, part: 0.6 };
/** Straight up or down there is no telling where up on the screen is, so the camera stays this close to it. */
export const STEEPEST = (89.9 * Math.PI) / 180;

/** From the front, a little to the right and above. */
export const DEFAULT_SIDE = sideOf([0.5, 0.4, 1]);

/** The side that a direction points to. */
export function sideOf([x, y, z]: Vec3): Side {
  const pitch = Math.atan2(y, Math.hypot(x, z));
  return { yaw: Math.atan2(x, z), pitch: Math.min(STEEPEST, Math.max(-STEEPEST, pitch)) };
}

/** Towards the camera, towards the right and up on the screen, each of length 1. */
export function axesOf({ yaw, pitch }: Side): { back: Vec3; right: Vec3; up: Vec3 } {
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  return { back: [sy * cp, sp, cy * cp], right: [cy, 0, -sy], up: [-sy * sp, cp, -cy * sp] };
}

/** The pose that shows `box` from a side, as near as it can be while the box takes up no more than the share `fill` of the picture's width and height. */
export function frame(box: Box3, side: Side, aspect: number, fill: number): Pose {
  const target = middle(box);
  const tall = Math.tan((FOV * Math.PI) / 360) * fill;
  const wide = tall * aspect;
  const points = corners(box).map((corner) => sub(corner, target));
  const distanceFrom = (side: Side) => {
    const { back, right, up } = axesOf(side);
    return Math.max(...points.map((p) => dot(p, back) + Math.max(Math.abs(dot(p, right)) / wide, Math.abs(dot(p, up)) / tall)));
  };
  const around = Array.from({ length: 72 }, (_, i) => distanceFrom({ yaw: side.yaw + (i * Math.PI) / 36, pitch: side.pitch }));
  return { ...side, target, distance: distanceFrom(side), round: Math.max(...around) };
}

const positionOf = (pose: Pose): Vec3 => add(pose.target, scale(axesOf(pose).back, pose.distance));

export const cameraOf = (pose: Pose): Camera => ({ position: positionOf(pose), target: pose.target, fov: FOV });

/** The same side as `to`, by the shortest way round from `from`. */
export function nearestTurn(from: Side, to: Side): Side {
  const turn = 2 * Math.PI;
  // Half a turn is as far either way; the small number makes it always the same one.
  return { ...to, yaw: to.yaw - turn * Math.round((to.yaw - from.yaw - 1e-9) / turn) };
}

/** How the camera keeps clear of the product on its way: how far (0..1) it stands back in between, and over which share of the way at either end it gets there. */
interface Detour {
  back: number;
  ramp: number;
  around: Box3;
  even: boolean;
}

const RADIANS = Math.PI / 180;
/** From this much turning on, the camera stands back all the way, and it gets there within the second. */
const FAR_TURN = 45 * RADIANS;
const RAMP_TURN = 25 * RADIANS;
/** How far from the product the camera passes. */
const MARGIN = 0.15;

/**
 * The way from one pose to another without flying through any of `obstacles` (Parts that the camera
 * is in at either end cannot be avoided). When it turns far it stands back meanwhile, which also
 * keeps what it goes around in the picture. The result gives the pose at the share `p` of the way;
 * its `to` may differ a little from the planned one, for what is viewed can be moving. With `even`,
 * the product grows or shrinks at an even pace; without, faster the nearer the camera is.
 */
export function plan(from: Pose, to: Pose, obstacles: readonly Box3[], even = false): (to: Pose, p: number) => Pose {
  const turn = Math.hypot(to.yaw - from.yaw, to.pitch - from.pitch);
  const around = union(obstacles);
  const ends = [positionOf(from), positionOf(to)];
  const inTheWay = obstacles.filter((box) => !ends.some((end) => holds(box, end)));
  const free = (detour: Detour) => STEPS.every((p) => !inTheWay.some((box) => holds(box, positionOf(between(from, to, p, detour)))));
  const plain: Detour = { even, back: Math.min(1, turn / FAR_TURN), ramp: Math.min(0.5, Math.max(0.05, RAMP_TURN / Math.max(turn, RAMP_TURN))), around };
  // Standing back sooner helps where the way leads past a corner close to either end.
  const wider = RAMPS.filter((ramp) => ramp <= plain.ramp).map((ramp): Detour => ({ even, back: 1, ramp, around }));
  const detour = [plain, ...wider].find(free) ?? wider.at(-1)!;
  return (to, p) => between(from, to, p, detour);
}

/** Where to look whether a way is free, close together at its ends, as the camera is slow there. */
const STEPS = Array.from({ length: 65 }, (_, i) => (1 - Math.cos((Math.PI * i) / 64)) / 2);
const RAMPS = [0.5, 0.3, 0.2, 0.1, 0.05, 0.02];

function between(from: Pose, to: Pose, p: number, { back, ramp, around, even }: Detour): Pose {
  const mix = (a: number, b: number) => a + (b - a) * p;
  const mixDistance = even ? (a: number, b: number) => a * (b / a) ** p : mix;
  const pose: Pose = {
    yaw: mix(from.yaw, to.yaw),
    pitch: mix(from.pitch, to.pitch),
    target: from.target.map((x, i) => mix(x, to.target[i]!)) as Vec3,
    distance: mixDistance(from.distance, to.distance),
    round: mixDistance(from.round, to.round),
  };
  const reached = Math.min(1, Math.min(p, 1 - p) / ramp);
  const share = back * reached * reached * (3 - 2 * reached);
  // What is around the product and the point looked at, so that the way out changes smoothly.
  const out = through(union([around, { min: pose.target, max: pose.target }]), pose.target, axesOf(pose).back)?.[1] ?? 0;
  const far = Math.max(pose.distance, pose.round, out + MARGIN);
  return { ...pose, distance: pose.distance + (far - pose.distance) * share };
}

/**
 * Where a point in the Assembly lands in the picture that fills `area`, in the area's units, and
 * how far in front of the camera it is. Undefined for what is not in front of it; what lands
 * outside the area is not in the picture.
 */
export function project({ position, target, fov }: Camera, area: Box, point: Vec3): { x: number; y: number; depth: number } | undefined {
  const { back, right, up } = axesOf(sideOf(sub(position, target)));
  const ray = sub(point, position);
  const depth = -dot(ray, back);
  if (depth <= 0) return undefined;
  const scale = area.height / 2 / Math.tan((fov * Math.PI) / 360) / depth;
  return { x: area.x + area.width / 2 + dot(ray, right) * scale, y: area.y + area.height / 2 - dot(ray, up) * scale, depth };
}
