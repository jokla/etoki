/**
 * How the camera, and the space that floor and light are made for, go along with a Movement: evenly from
 * what its start needs to what its end needs, and only once further out where it reaches further in
 * between. If they followed the Parts at each moment, every turn of a wheel would shake the picture.
 */
import { union } from './box.ts';
import { frame, reachFrom, type Pose, type Side } from './camera.ts';
import { mixNumbers, smooth } from './change.ts';
import type { Box3, Movement } from './model.ts';

/** How often a second of the Movement is looked at, and at least and at most how often in all. */
const RATE = 30;
const LOOKS = { least: 60, most: 900 };
/** The share of the picture that may be taken up for a moment, on the way to standing back far enough. */
const INSIDE = 0.96;
/** Over which share of the time it gets as far back as it goes, and in again: each its own, for a Movement may reach furthest at any time. */
const RAMPS = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.15, 0.1, 0.07, 0.05, 0.03, 0.02, 0.01, 0.005, 0.002];
/** But in no less than so many seconds, unless the whole Movement is over before: it hurries if that keeps everything in the picture, and not if even that does not. */
const HURRIED = 0.15;
const UNHURRIED = 0.3;
/** It may go this much further than it has to, to get there more calmly; more would make the product small. */
const HIGHER = 1.15;

/** The moments of a Movement to look at, from 0 at its start to 1 at its end. */
export function looks({ length }: Movement): number[] {
  const count = Math.min(LOOKS.most, Math.max(LOOKS.least, Math.ceil(length * RATE)));
  return Array.from({ length: count + 1 }, (_, i) => i / count);
}

/**
 * A curve that goes from 0 up and back to 0, once and without a jolt. It is about as high as the most
 * `wanted` for a stretch in the middle, and nowhere lower than `needed`; both are given at evenly spaced
 * moments of the `length` seconds it takes. Of the curves that go hardly higher than that, it takes the calmest.
 *
 * What gives way when a Movement is abrupt, so that no such curve is as high as needed at every moment, is
 * `needed`: standing far back throughout, or getting there at a jump, would be worse than a Part that is outside for a
 * moment. The curve still makes room as early, and keeps it as long, as `QUICKEST` lets it.
 */
function rise(wanted: readonly number[], needed: readonly number[], length: number): (p: number) => number {
  const shape = (p: number, [out, back]: readonly [number, number]) => smooth(Math.min(p / out, (1 - p) / back));
  const most = Math.max(0, ...wanted);
  /** The curves that take at least this many seconds to get out, and in again. */
  const curves = (seconds: number) => {
    const least = Math.min(0.5, seconds / length);
    const shares = [...RAMPS.filter((share) => share > least), least];
    return shares.flatMap((out) => shares.filter((back) => out + back <= 1 + 1e-9).map((back) => [out, back] as const)).map((ramps) => {
      const shapes = needed.map((_, i) => shape(i / (needed.length - 1), ramps));
      const heights = needed.map((need, i) => (need <= 0 || i === 0 || i === needed.length - 1 ? 0 : need / shapes[i]!));
      const height = Math.min(Math.max(most, ...heights), most * HIGHER);
      return { ramps, height, lacks: needed.reduce((sum, need, i) => sum + Math.max(0, need - height * shapes[i]!), 0) };
    });
  };
  const jolt = ({ ramps, height }: ReturnType<typeof curves>[number]) => height / Math.min(...ramps) + height * 1e-3 / Math.max(...ramps);
  const enough = curves(HURRIED).filter(({ lacks }) => lacks <= most * 1e-9);
  const calm = curves(UNHURRIED);
  const fewest = Math.min(...calm.map(({ lacks }) => lacks));
  const { ramps, height } = (enough.length > 0 ? enough : calm.filter(({ lacks }) => lacks <= fewest * 1.1)).reduce((best, curve) => (jolt(curve) < jolt(best) ? curve : best));
  return (p) => height * shape(p, ramps);
}

/** The camera's way beside a Movement, seen from one side: the pose at each share of its time. `boxes` are those of the Parts to show, at each of the moments of `looks`; `length` is how long it plays, in seconds. */
export function follow(boxes: readonly (readonly Box3[])[], side: Side, aspect: number, fill: number, flat: boolean, length: number): (p: number) => Pose {
  const [from, to] = [frame(union(boxes[0]!), side, aspect, fill, flat), frame(union(boxes.at(-1)!), side, aspect, fill, flat)];
  const between = (p: number): Pose => {
    const share = smooth(p);
    return {
      ...from,
      target: from.target.map((x, i) => mixNumbers(x, to.target[i]!, share)) as Pose['target'],
      distance: mixNumbers(from.distance, to.distance, share),
      round: mixNumbers(from.round, to.round, share),
    };
  };
  /** By which share further away than that the camera must be, for the Movement to take up no more than `fill` of the picture. */
  const further = (fill: number) =>
    boxes.map((parts, i) => {
      const { target, distance } = between(i / (boxes.length - 1));
      // Each by itself: seen from a corner, the box around all of them is mostly empty.
      return Math.max(...parts.map((box) => reachFrom(box, target, side, aspect, fill, flat))) / distance - 1;
    });
  const back = rise(further(fill), further(INSIDE), length);
  return (p) => {
    const pose = between(p);
    const by = 1 + back(p);
    return { ...pose, distance: pose.distance * by, round: pose.round * by };
  };
}

/** A number that goes evenly from the first of these to the last, and is higher in between where they are, given at evenly spaced moments of `length` seconds. */
export function calm(values: readonly number[], length: number): (p: number) => number {
  const between = (p: number) => mixNumbers(values[0]!, values.at(-1)!, smooth(p));
  const over = values.map((value, i) => value - between(i / (values.length - 1)));
  const up = rise(over, over, length);
  return (p) => between(p) + up(p);
}
