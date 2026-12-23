/**
 * Reading the animations of an author's file as Movements of the Parts. The file moves nodes, one inside another, in
 * its own units; what is kept is how each whole Part moves in the prepared Assembly, from where it stands when closed.
 */
import type { Animation, AnimationSampler, Document, Node } from '@gltf-transform/core';
import { corners, cross, dot, sub } from '../box.ts';
import type { BrokenMovement, Movement, PartMotion, Quaternion, Vec3 } from '../model.ts';
import { poseIn } from '../movement.ts';
import { after, compose, IN_PLACE, pointAt, turnBetween, type PartPose } from '../pose.ts';
import { newId, pathOf, type PartShapes } from './parts.ts';
import type { Shape } from './shapes.ts';
import { boxOf } from './size.ts';

/** How often a second a motion is looked at, besides at the file's own times: nodes that move inside others, and curves, are not straight between those. */
const RATE = 60;
/** How far any corner of a Part may be from where the file has it, in Assembly units: as fine as the grid that `writeGlb` puts positions on. */
const EXACT = 1 / 2 ** 16;
/** The same where what an author made is compared, which is less exact: a tenth of a pixel or so. */
const ALIKE = 2e-4;
/** A size of 0 has lost which way it is turned, so this is the smallest. */
const TINY = 1e-6;
/** A step in the file takes this long, in seconds. */
const STEP = 1e-5;

/** The animations of a file by the ids that Cues name them by; undefined if it has none. `toUnit` is what stood and sized the shapes. One that Etoki cannot play says why, which matters only to who plays it. */
export function movementsOf(document: Document, parts: readonly PartShapes[], toUnit: PartPose): Record<string, Movement | BrokenMovement> | undefined {
  const animations = document.getRoot().listAnimations();
  if (animations.length === 0) return undefined;
  const ids = new Set<string>();
  return Object.fromEntries(
    animations.map((animation) => {
      const id = newId(animation.getName(), ids, 'movement');
      try {
        return [id, movementOf(animation, parts, toUnit)];
      } catch (error) {
        if (!(error instanceof Unplayable)) throw error;
        return [id, { problem: error.message }];
      }
    }),
  );
}

/** Why a Movement cannot be played, written for the author. */
class Unplayable extends Error {}

type Path = 'translation' | 'rotation' | 'scale';
/** What an animation changes of each node. */
type Moving = ReadonlyMap<Node, Partial<Record<Path, AnimationSampler>>>;

function movementOf(animation: Animation, parts: readonly PartShapes[], toUnit: PartPose): Movement {
  const moving = new Map<Node, Partial<Record<Path, AnimationSampler>>>();
  const bent = new Set<Node>();
  const samplers = new Set<AnimationSampler>();
  for (const channel of animation.listChannels()) {
    const [node, path, sampler] = [channel.getTargetNode(), channel.getTargetPath(), channel.getSampler()];
    if (node === null || path === null || !sampler?.getInput()?.getCount() || sampler.getOutput() === null) continue;
    if (path === 'weights') bent.add(node);
    else {
      moving.set(node, { ...moving.get(node), [path]: sampler });
      samplers.add(sampler);
    }
  }
  for (const { name, shapes } of parts) checkRigid(name, shapes, moving, bent);

  const keys = [...samplers].flatMap((sampler) => {
    const times = [...sampler.getInput()!.getArray()!];
    // Just before a step it is still where it was.
    return sampler.getInterpolation() === 'STEP' ? times.flatMap((time, i) => (i === 0 ? [time] : [time - STEP, time])) : times;
  });
  const [start, end] = [Math.min(...keys), Math.max(...keys)];
  const length = end - start;
  const every = Array.from({ length: Math.ceil(Math.max(0, length) * RATE) }, (_, i) => start + i / RATE);
  const times = [...new Set([...keys, ...every])].filter((time) => time >= start).sort((a, b) => a - b);

  const motions = parts.flatMap((part): [string, PartMotion][] => {
    const motion = motionOf(part, moving, times, toUnit);
    return motion === undefined ? [] : [[part.name, motion]];
  });
  if (!(length > 0) || motions.length === 0) throw new Unplayable('it moves none of the Parts');
  return { length: tidy(length), parts: Object.fromEntries(motions) };
}

/** Bones and second shapes change a Part itself, not where it is. */
function checkRigid(part: string, shapes: readonly Shape[], moving: Moving, bent: ReadonlySet<Node>): void {
  const instead = 'Etoki moves whole Parts only, so export it as pieces that each move as one';
  for (const { node } of shapes) {
    if (bent.has(node)) throw new Unplayable(`it changes the shape of the Part "${part}" (a morph target); ${instead}`);
    const skin = node.getSkin();
    if (skin !== null && [node, ...skin.listJoints()].some((bone) => moverOf(bone, moving) !== undefined)) throw new Unplayable(`it bends the Part "${part}" with bones (a skinned mesh); ${instead}`);
  }
}

/** The innermost node that moves, among a node and those it is in: what is inside that goes along unchanged. */
function moverOf(node: Node, moving: Moving): Node | undefined {
  for (let at: Node | null = node; at !== null; at = at.getParentNode()) if (moving.has(at)) return at;
  return undefined;
}

/** How a Part moves; undefined if it stays where it is throughout. */
function motionOf({ name, shapes }: PartShapes, moving: Moving, times: readonly number[], toUnit: PartPose): PartMotion | undefined {
  const movers = new Map<Node | undefined, Shape>();
  for (const shape of shapes) {
    const mover = moverOf(shape.node, moving);
    if (!movers.has(mover)) movers.set(mover, shape);
  }
  const [mover] = [...movers.keys()].filter((node) => node !== undefined);
  if (mover === undefined) return undefined;

  const points = corners(boxOf(shapes));
  const apart = (a: PartPose, b: PartPose) => Math.max(...points.map((point) => Math.hypot(...sub(pointAt(a, point), pointAt(b, point)))));
  /** What undoes where the file puts each node. */
  const stood = new Map<Node, PartPose>();
  const posesOf = (node: Node | undefined) => times.map((time) => (node === undefined ? IN_PLACE : after(after(toUnit, worldOf(node, moving, time)), stood.get(node)!)));
  for (const [node, shape] of movers) {
    if (node === undefined) continue;
    const back = inverse(after(toUnit, worldOf(node, moving, undefined)));
    if (back === undefined) throw new Unplayable(`"${pathOf(shape)}" in the Part "${name}" has the size 0 where the file puts it, so there is nothing that could grow; start it very small instead (e.g. 0.001)`);
    stood.set(node, back);
  }
  const poses = posesOf(mover);
  for (const [other, shape] of movers) {
    if (other === mover) continue;
    const others = posesOf(other);
    if (poses.every((pose, i) => apart(pose, others[i]!) <= ALIKE)) continue;
    const [one, two] = [pathOf(movers.get(mover)!), pathOf(shape)];
    throw new Unplayable(`the shapes "${one}" and "${two}" of the Part "${name}" move differently; make them Parts of their own in the Model, e.g. parts: { ${name}: { from: [${JSON.stringify(one)}] }, ${name}-2: { from: [${JSON.stringify(two)}] } }`);
  }
  if (apart(poses[0]!, IN_PLACE) > ALIKE) {
    throw new Unplayable(`the Part "${name}" would jump as it starts, for the file puts it elsewhere than the Movement's first moment does; save the file with the animation at its first frame, or begin the animation where the Parts stand`);
  }
  if (poses.every((pose) => apart(pose, IN_PLACE) <= EXACT)) return undefined;

  const rest = after(toUnit, worldOf(mover, moving, undefined));
  const about: Vec3 = [rest[12]!, rest[13]!, rest[14]!];
  // Sized along the node's own axes, unless a group above it has skewed those.
  const own = partsOf(rest);
  const along = own === undefined ? NO_TURN : own.turn;
  const samples = poses.map((pose, i): Sample => {
    if (i === 0) return { time: 0, place: about, turn: NO_TURN, size: [1, 1, 1] };
    const found = partsOf(after(pose, compose([0, 0, 0], along)));
    if (found === undefined) throw new Unplayable(`it skews the Part "${name}": the Part turns inside a group that is stretched more one way than another, or is turned inside out; apply the scale of its groups where the file is made`);
    return { time: times[i]! - times[0]!, place: pointAt(pose, about), turn: multiply(found.turn, conjugate(along)), size: found.size };
  });
  const even = samples.every(({ size: [x, y, z] }) => Math.abs(x - y) <= TINY && Math.abs(y - z) <= TINY);
  const turned = Math.abs(along[3]) < 1 - 1e-12;
  const motion = (kept: readonly Sample[]): PartMotion => ({
    about: about.map(tidy) as Vec3,
    ...(even || !turned ? {} : { axes: along.map(tidy) as Quaternion }),
    times: kept.map(({ time }) => tidy(time)),
    places: kept.map(({ place }) => place.map(tidy) as Vec3),
    ...(samples.every(({ turn }) => Math.abs(turn[3]) > 1 - 1e-12) ? {} : { turns: kept.map(({ turn }) => turn.map(tidy) as Quaternion) }),
    ...(samples.every(({ size }) => size.every((x) => Math.abs(x - 1) <= TINY)) ? {} : { sizes: kept.map(({ size }) => size.map(tidy) as Vec3) }),
  });
  return motion(needed(samples, (from, to, at) => apart(poseIn(motion([samples[from]!, samples[to]!]), samples[at]!.time), poses[at]!)));
}

interface Sample {
  time: number;
  place: Vec3;
  turn: Quaternion;
  size: Vec3;
}

/** Only the samples that those around them do not already lead through: of an even turn, the first and the last. `off` is how far from a sample the way between two others passes. */
function needed(samples: readonly Sample[], off: (from: number, to: number, at: number) => number): Sample[] {
  const kept = new Set([0, samples.length - 1]);
  const open: [number, number][] = [[0, samples.length - 1]];
  for (let stretch; (stretch = open.pop()) !== undefined; ) {
    const [from, to] = stretch;
    let [worst, most] = [-1, EXACT];
    for (let i = from + 1; i < to; i++) {
      const by = off(from, to, i);
      if (by > most) [worst, most] = [i, by];
    }
    if (worst === -1) continue;
    kept.add(worst);
    open.push([from, worst], [worst, to]);
  }
  return samples.filter((_, i) => kept.has(i));
}

/** Where a node is in the file at a time of the animation, or without it. */
function worldOf(node: Node, moving: Moving, time: number | undefined): PartPose {
  let world = IN_PLACE;
  for (let at: Node | null = node; at !== null; at = at.getParentNode()) {
    const change = time === undefined ? undefined : moving.get(at);
    const read = <T extends number[]>(path: Path, still: T): T => (change?.[path] === undefined ? still : (valueAt(change[path], time!, path === 'rotation') as T));
    const size = read('scale', at.getScale() as Vec3).map((x) => (time === undefined || Math.abs(x) >= TINY ? x : x < 0 ? -TINY : TINY)) as Vec3;
    world = after(compose(read('translation', at.getTranslation() as Vec3), read('rotation', at.getRotation() as Quaternion), size), world);
  }
  return world;
}

/** What a sampler gives at a time, as glTF says: before its first time the first value, after its last the last. */
function valueAt(sampler: AnimationSampler, time: number, turns: boolean): number[] {
  const [times, output, kind] = [sampler.getInput()!.getArray()!, sampler.getOutput()!, sampler.getInterpolation()];
  // A cubic one has three values for each time: the slope before it, the value, the slope after it.
  const value = (i: number, slope: -1 | 0 | 1 = 0) => output.getElement(kind === 'CUBICSPLINE' ? 3 * i + 1 + slope : i, []) as number[];
  const unit = (v: number[]) => (turns ? v.map((x) => x / (Math.hypot(...v) || 1)) : v);
  const next = times.findIndex((t: number) => t > time);
  if (next === 0) return unit(value(0));
  if (next === -1) return unit(value(times.length - 1));
  const [from, to] = [value(next - 1), value(next)];
  if (kind === 'STEP') return unit(from);
  const long = times[next]! - times[next - 1]!;
  const p = (time - times[next - 1]!) / long;
  if (kind === 'CUBICSPLINE') {
    const [leaves, arrives] = [value(next - 1, 1), value(next, -1)];
    const [p2, p3] = [p * p, p * p * p];
    return unit(from.map((x, i) => (2 * p3 - 3 * p2 + 1) * x + long * (p3 - 2 * p2 + p) * leaves[i]! + (3 * p2 - 2 * p3) * to[i]! + long * (p3 - p2) * arrives[i]!));
  }
  return turns ? turnBetween(unit(from) as Quaternion, unit(to) as Quaternion, p) : from.map((x, i) => x + (to[i]! - x) * p);
}

const NO_TURN: Quaternion = [0, 0, 0, 1];
/** Seven digits are finer than anything drawn, and shorter to store. Adding 0 makes -0 a plain 0. */
const tidy = (x: number) => Math.round(x * 1e7) / 1e7 + 0;

const columns = (m: PartPose): [Vec3, Vec3, Vec3] => [[m[0]!, m[1]!, m[2]!], [m[4]!, m[5]!, m[6]!], [m[8]!, m[9]!, m[10]!]];

/** The matrix that undoes another; undefined for one that makes everything flat. */
function inverse(m: PartPose): PartPose | undefined {
  const [a, b, c] = columns(m);
  const volume = dot(a, cross(b, c));
  if (!(Math.abs(volume) > 1e-9 * Math.hypot(...a) * Math.hypot(...b) * Math.hypot(...c))) return undefined;
  const rows = [cross(b, c), cross(c, a), cross(a, b)].map((row) => row.map((x) => x / volume));
  const turned = [0, 1, 2].flatMap((axis) => [...rows.map((row) => row[axis]!), 0]);
  return after([...turned, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -m[12]!, -m[13]!, -m[14]!, 1]);
}

/** The turn and the size in a matrix; undefined if it is skewed or inside out. */
function partsOf(m: PartPose): { turn: Quaternion; size: Vec3 } | undefined {
  const sides = columns(m);
  const size = sides.map((side) => Math.hypot(...side)) as Vec3;
  const [x, y, z] = sides.map((side, i) => side.map((v) => v / size[i]!)) as [Vec3, Vec3, Vec3];
  // Written so that a NaN does not pass.
  if (!(Math.max(Math.abs(dot(x, y)), Math.abs(dot(y, z)), Math.abs(dot(z, x))) < 1e-3 && dot(cross(x, y), z) > 0)) return undefined;
  // Each of the four numbers from the largest, for the others may be too small to divide by.
  const squares = [1 + x[0] - y[1] - z[2], 1 - x[0] + y[1] - z[2], 1 - x[0] - y[1] + z[2], 1 + x[0] + y[1] + z[2]];
  const largest = squares.indexOf(Math.max(...squares));
  const four = [
    [squares[0]!, x[1] + y[0], z[0] + x[2], y[2] - z[1]],
    [x[1] + y[0], squares[1]!, y[2] + z[1], z[0] - x[2]],
    [z[0] + x[2], y[2] + z[1], squares[2]!, x[1] - y[0]],
    [y[2] - z[1], z[0] - x[2], x[1] - y[0], squares[3]!],
  ][largest]!;
  const long = Math.hypot(...four);
  return { turn: four.map((v) => v / long) as Quaternion, size };
}

const conjugate = ([x, y, z, w]: Quaternion): Quaternion => [-x, -y, -z, w];
const multiply = ([a, b, c, d]: Quaternion, [x, y, z, w]: Quaternion): Quaternion => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
