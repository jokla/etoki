/** Values that Cues change over time. */
import { ease, transitionLength, type DrawContext, type ResolvedCue } from 'etoki';

/** What it takes to know what Cues have done to the Parts. With another `time`, it is what the same Cues have done by then. */
export type Moment = Pick<DrawContext<unknown>, 'model' | 'cues' | 'time'>;

/** A Cue with the Part it is aimed at; undefined for the whole Assembly. */
export interface AimedCue {
  part: string | undefined;
  cue: ResolvedCue;
}

/** The Cues with one of `actions` fired so far on the whole Assembly and on `parts`, in order; those at the same moment in the order they are written in the Script. */
export function cuesOn({ cues }: Pick<DrawContext<unknown>, 'cues'>, parts: readonly string[], actions: readonly string[]): AimedCue[] {
  return [undefined, ...parts]
    .flatMap((part) => cues(part).filter((cue) => actions.includes(cue.action)).map((cue) => ({ part, cue })))
    .sort((a, b) => a.cue.time - b.cue.time || a.cue.order - b.cue.order);
}

/** A value on its way to `to`, from when a Cue fires. */
export interface Change<T> {
  time: number;
  length: number;
  to: T;
}

/** The change a Cue starts, as long as the duration it gives (`{motor xray 1s}`) or else a plain transition. */
export const changeTo = <T>({ time, args }: ResolvedCue, to: T): Change<T> => ({ time, length: transitionLength(args), to });

/**
 * The value at `time`, given all changes that started by then, in order. As with the core's
 * actions, one that is interrupted by the next goes on from wherever it had got to.
 * `mix(a, b, p)` is what lies the share `p` of the way from a to b.
 */
export function valueAt<T>(initial: T, changes: readonly Change<T>[], time: number, mix: (a: T, b: T, p: number) => T): T {
  return changes.reduce((from, { time: start, length, to }, i) => {
    const until = changes[i + 1]?.time ?? time;
    return until >= start + length ? to : mix(from, to, ease((until - start) / length));
  }, initial);
}

export const mixNumbers = (a: number, b: number, p: number): number => a + (b - a) * p;

/** From 0 to 1 without a jolt at either end, and gentler in the middle than the camera's own ease. */
export const smooth = (x: number): number => {
  const p = Math.min(1, Math.max(0, x));
  return p * p * (3 - 2 * p);
};

/** The first of these words that has no place at the end of a Cue, where only how long it takes may stand. */
export const extraWord = (args: readonly string[]): string | undefined => args.find((arg, i) => i > 0 || !isDuration(arg));

/** Whether a word of a Cue says how long it takes. */
export const isDuration = (arg: string) => /^\d+(\.\d+)?(ms|s)$/.test(arg);
