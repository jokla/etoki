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
  /** Without perspective: it stands very far away, and its angle is as narrow as that takes. */
  flat?: true;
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
  flat?: true;
}

/** Narrow, like a product photo: Parts far away do not look much smaller. */
const FOV = 28;
/** Half the height that is seen at a distance of 1. */
const TALL = Math.tan((FOV * Math.PI) / 360);
/**
 * How far a camera without perspective stands. A pose's distance then only says how much it shows,
 * and Parts at different depths differ in size by their depth in thousandths.
 */
const FAR = 1000;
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

/** How something is to be shown, whatever it is. */
export interface Shot {
  side: Side;
  /** The picture's width in shares of its height. */
  aspect: number;
  /** The share of the picture's width and height that it may take up at most. */
  fill: number;
  /** Without perspective. */
  flat: boolean;
}

/** How far from `target` the camera must stand to show `box` like this. */
export function reachFrom(box: Box3, target: Vec3, shot: Shot): number {
  return distanceFor(corners(box).map((corner) => sub(corner, target)), shot);
}

/** The same for points given from the target. */
function distanceFor(points: readonly Vec3[], { side, aspect, fill, flat }: Shot): number {
  const tall = TALL * fill;
  const wide = tall * aspect;
  const { back, right, up } = axesOf(side);
  // Without perspective, what is nearer looks no larger.
  return Math.max(...points.map((p) => (flat ? 0 : dot(p, back)) + Math.max(Math.abs(dot(p, right)) / wide, Math.abs(dot(p, up)) / tall)));
}

/** The pose that shows `box` like this, as near as it can be. */
export function frame(box: Box3, shot: Shot): Pose {
  const { yaw, pitch } = shot.side;
  const target = middle(box);
  const points = corners(box).map((corner) => sub(corner, target));
  const around = Array.from({ length: 72 }, (_, i) => distanceFor(points, { ...shot, side: { yaw: yaw + (i * Math.PI) / 36, pitch } }));
  return { yaw, pitch, target, distance: distanceFor(points, shot), round: Math.max(...around), ...(shot.flat ? { flat: true } : {}) };
}

const positionOf = (pose: Pose): Vec3 => add(pose.target, scale(axesOf(pose).back, pose.distance));

export function cameraOf(pose: Pose): Camera {
  const { target, distance, flat } = pose;
  if (!flat) return { position: positionOf(pose), target, fov: FOV };
  return { position: positionOf({ ...pose, distance: FAR }), target, fov: (Math.atan((TALL * distance) / FAR) * 360) / Math.PI, flat };
}

/** The distance of the pose a camera stands at. */
const distanceOf = ({ position, target, fov, flat }: Camera): number => (flat ? (FAR * Math.tan((fov * Math.PI) / 360)) / TALL : Math.hypot(...sub(position, target)));

/** The pose that puts the camera where this one is. */
export function poseFrom(camera: Camera): Pose {
  const { position, target, flat } = camera;
  const distance = distanceOf(camera);
  return { ...sideOf(sub(position, target)), target, distance, round: distance, ...(flat ? { flat } : {}) };
}

/**
 * What a renderer needs to know of depth. `near` and `far` are the planes it draws between; far
 * from the product they are close around it, or the depth would be too coarse. `reach` is how far the
 * camera counts as standing from what it looks at, and `skip` how much further it stands than that.
 */
export function depthsOf(camera: Camera): { near: number; far: number; reach: number; skip: number } {
  const stands = Math.hypot(...sub(camera.position, camera.target));
  if (!camera.flat) return { near: stands / 100, far: stands * 100, reach: stands, skip: 0 };
  const reach = distanceOf(camera);
  return { near: stands - FAR / 10, far: stands + FAR / 10, reach, skip: stands - reach };
}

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
 * its `to` may differ a little from the planned one, for what is viewed can be moving, and so may its `from`. With `even`,
 * the product grows or shrinks at an even pace; without, faster the nearer the camera is.
 */
export function plan(from: Pose, to: Pose, obstacles: readonly Box3[], even = false): (to: Pose, p: number, from?: Pose) => Pose {
  const turn = Math.hypot(to.yaw - from.yaw, to.pitch - from.pitch);
  const around = union(obstacles);
  const ends = [positionOf(from), positionOf(to)];
  const inTheWay = obstacles.filter((box) => !ends.some((end) => holds(box, end)));
  const free = (detour: Detour) => STEPS.every((p) => !inTheWay.some((box) => holds(box, positionOf(between(from, to, p, detour)))));
  const plain: Detour = { even, back: Math.min(1, turn / FAR_TURN), ramp: Math.min(0.5, Math.max(0.05, RAMP_TURN / Math.max(turn, RAMP_TURN))), around };
  // Standing back sooner helps where the way leads past a corner close to either end.
  const wider = RAMPS.filter((ramp) => ramp <= plain.ramp).map((ramp): Detour => ({ even, back: 1, ramp, around }));
  const detour = [plain, ...wider].find(free) ?? wider.at(-1)!;
  return (to, p, start = from) => between(start, to, p, detour);
}

/** Where to look whether a way is free, close together at its ends, as the camera is slow there. */
const STEPS = Array.from({ length: 65 }, (_, i) => (1 - Math.cos((Math.PI * i) / 64)) / 2);
const RAMPS = [0.5, 0.3, 0.2, 0.1, 0.05, 0.02];

function between(from: Pose, to: Pose, p: number, { back, ramp, around, even }: Detour): Pose {
  const mix = (a: number, b: number) => a + (b - a) * p;
  const mixDistance = even ? (a: number, b: number) => a * (b / a) ** p : mix;
  const pose: Pose = {
    ...(from.flat ? { flat: true as const } : {}),
    yaw: mix(from.yaw, to.yaw),
    pitch: mix(from.pitch, to.pitch),
    target: from.target.map((x, i) => mix(x, to.target[i]!)) as Vec3,
    distance: mixDistance(from.distance, to.distance),
    round: mixDistance(from.round, to.round),
  };
  const reached = Math.min(1, Math.min(p, 1 - p) / ramp);
  const share = back * reached * reached * (3 - 2 * reached);
  // What is around the product and the point looked at, so that the way out changes smoothly.
  // A camera without perspective is far from everything already, so it only has to keep it all in the picture.
  const out = () => (through(union([around, { min: pose.target, max: pose.target }]), pose.target, axesOf(pose).back)?.[1] ?? 0) + MARGIN;
  const far = Math.max(pose.distance, pose.round, pose.flat ? 0 : out());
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
