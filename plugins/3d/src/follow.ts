/**
 * How the camera, and the space that floor and light are made for, go along with a Movement: evenly from
 * what its start needs to what its end needs, and only once further out where it reaches further in
 * between. If they followed the Parts at each moment, every turn of a wheel would shake the picture.
 */
import { frame, reachFrom, type Pose, type Side } from './camera.ts';
import { mixNumbers, smooth } from './change.ts';
import type { Box3, Movement } from './model.ts';

/** How often a second of the Movement is looked at, and at least and at most how often in all. */
const RATE = 30;
const LOOKS = { least: 60, most: 900 };
/** The share of the picture that may be taken up for a moment, on the way to standing back far enough. */
const INSIDE = 0.96;
/** Over which share of the time it gets as far back as it goes. */
const RAMPS = [0.5, 0.4, 0.3, 0.2, 0.15, 0.1, 0.07, 0.05, 0.03, 0.02];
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
 * moments. Of the curves that go hardly higher than that, it takes the calmest.
 */
function rise(wanted: readonly number[], needed: readonly number[]): (p: number) => number {
  const shape = (p: number, ramp: number) => smooth(Math.min(p, 1 - p) / ramp);
  const most = Math.max(0, ...wanted);
  const curves = RAMPS.map((ramp) => {
    const heights = needed.map((need, i) => (need <= 0 || i === 0 || i === needed.length - 1 ? 0 : need / shape(i / (needed.length - 1), ramp)));
    return { ramp, height: Math.max(most, ...heights) };
  });
  const close = curves.filter(({ height }) => height <= most * HIGHER);
  const { ramp, height } = (close.length > 0 ? close : curves.slice(-1)).reduce((best, curve) => (curve.height / curve.ramp < best.height / best.ramp ? curve : best));
  return (p) => height * shape(p, ramp);
}

/** The camera's way beside a Movement, seen from one side: the pose at each share of its time. `boxes` is the box to show at each of the moments of `looks`. */
export function follow(boxes: readonly Box3[], side: Side, aspect: number, fill: number, flat: boolean): (p: number) => Pose {
  const [from, to] = [frame(boxes[0]!, side, aspect, fill, flat), frame(boxes.at(-1)!, side, aspect, fill, flat)];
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
    boxes.map((box, i) => {
      const { target, distance } = between(i / (boxes.length - 1));
      return reachFrom(box, target, side, aspect, fill, flat) / distance - 1;
    });
  const back = rise(further(fill), further(INSIDE));
  return (p) => {
    const pose = between(p);
    const by = 1 + back(p);
    return { ...pose, distance: pose.distance * by, round: pose.round * by };
  };
}

/** A number that goes evenly from the first of these to the last, and is higher in between where they are, given at evenly spaced moments. */
export function calm(values: readonly number[]): (p: number) => number {
  const between = (p: number) => mixNumbers(values[0]!, values.at(-1)!, smooth(p));
  const over = values.map((value, i) => value - between(i / (values.length - 1)));
  const up = rise(over, over);
  return (p) => between(p) + up(p);
}
