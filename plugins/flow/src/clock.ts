/** The flow's clock as the Script's Cues move it: `{line play <mark> [duration]}`. */
import type { ResolvedCue } from 'etoki';
import type { Flow } from './model.ts';

/** One stretch of playing: the clock goes evenly from `from` to `to`, in `length` seconds from `time`. */
export interface Play {
  time: number;
  from: number;
  to: number;
  length: number;
}

export const marksOf = (flow: Flow): Record<string, number> => ({ start: 0, ...flow.marks, end: flow.clock.length });

const DURATION = /^(\d+(?:\.\d+)?)(ms|s)$/;
export const secondsOf = (arg: string): number | undefined => {
  const m = DURATION.exec(arg);
  return m === null ? undefined : Number(m[1]) / (m[2] === 'ms' ? 1000 : 1);
};

/** Where the clock stands at `time`. It starts at 0 and stands still between plays. */
export function clockAt(plays: readonly Play[], time: number): number {
  const play = plays.findLast((p) => p.time <= time);
  if (play === undefined) return 0;
  const share = play.length <= 0 ? 1 : Math.min(1, (time - play.time) / play.length);
  return share >= 1 ? play.to : play.from + (play.to - play.from) * share;
}

/** What the `play` Cues among these do, in order. One that starts before the last has ended goes on from there. */
export function playsOf(flow: Flow, cues: readonly Pick<ResolvedCue, 'action' | 'args' | 'time'>[]): Play[] {
  const marks = marksOf(flow);
  const plays: Play[] = [];
  for (const { action, args, time } of cues) {
    const to = action === 'play' ? marks[args[0] ?? ''] : undefined;
    if (to === undefined) continue;
    const from = clockAt(plays, time);
    plays.push({ time, from, to, length: secondsOf(args[1] ?? '') ?? Math.abs(to - from) / flow.clock.speed });
  }
  return plays;
}
