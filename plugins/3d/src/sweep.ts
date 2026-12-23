/** Where a Movement takes the Parts from its start to its end, looked at once for all of it, and what goes along with it calmly. */
import type { DrawContext, ResolvedCue } from 'etoki';
import { union } from './box.ts';
import { smooth } from './change.ts';
import { calm, looks } from './follow.ts';
import type { Box3, PreparedAssembly, Vec3 } from './model.ts';
import { playingAt, poseOf } from './movement.ts';
import { boxNow } from './space.ts';

type Moment = Pick<DrawContext<unknown>, 'model' | 'cues' | 'time'>;

export interface Sweep {
  cue: ResolvedCue;
  /** How long it plays, in seconds. */
  length: number;
  /** How much of that is gone, 0..1. */
  share: number;
  /** The box around each Part, in the Model's order, at each of the moments of `looks`. */
  boxes: readonly (readonly Box3[])[];
}

// By the Cue that plays it: the same in every frame, and slow to work out. A Script that is read again has other Cues.
const sweeps = new WeakMap<ResolvedCue, Box3[][]>();
const arounds = new WeakMap<ResolvedCue, Map<string, (p: number) => Box3>>();

/** The Movement that plays at a moment; undefined when none does. */
export function sweepAt(moment: Moment): Sweep | undefined {
  const playing = playingAt(moment);
  if (playing === undefined) return undefined;
  const { cue, length, movement, share } = playing;
  let boxes = sweeps.get(cue);
  if (boxes === undefined) {
    const { parts } = moment.model as PreparedAssembly;
    const before = { model: moment.model, cues: (id?: string) => moment.cues(id).filter((other) => other.time <= cue.time) };
    boxes = looks(movement).map((share) => parts.map((part) => boxNow(part, poseOf({ ...before, time: cue.time + share * length }, part))));
    sweeps.set(cue, boxes);
  }
  return { cue, length, share, boxes };
}

/**
 * The box around some of the Parts while a Movement plays, for the floor and the light: it holds them at every moment,
 * but does not go up and down with each turn of a blade. `now` is the box they are in at this one.
 */
export function aroundAt({ cue, length, share, boxes }: Sweep, parts: readonly number[], now: Box3): Box3 {
  if (!arounds.has(cue)) arounds.set(cue, new Map());
  const [ways, key] = [arounds.get(cue)!, parts.join()];
  if (!ways.has(key)) {
    const all = boxes.map((each) => union(parts.map((i) => each[i]!)));
    const sides = ([0, 1, 2] as const).map((axis) => ({ low: calm(all.map(({ min }) => -min[axis]), length), high: calm(all.map(({ max }) => max[axis]), length) }));
    ways.set(key, (p) => ({ min: sides.map(({ low }) => -low(p)) as Vec3, max: sides.map(({ high }) => high(p)) as Vec3 }));
  }
  return union([ways.get(key)!(share), now]);
}

/** Over this share of a Movement's time, at both ends, room is made for all that it reaches in between. */
const ROOM_WITHIN = 0.12;

/** A number that goes along with a Movement: from what its start has to what its end has, and meanwhile out to what all of it takes. */
export function beside(share: number, start: number, end: number, all: number): number {
  const between = start + (end - start) * smooth(share);
  return between + (all - between) * smooth(Math.min(share, 1 - share) / ROOM_WITHIN);
}
