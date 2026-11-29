import { settledTime } from '../frame/scene.ts';
import type { TimedBeat, TimedCue, Timeline } from '../timing/compile.ts';

/**
 * Where a presenter is in a Script. Pure and serialisable: the Presentation page keeps one
 * of these and feeds it keys and clock ticks, so stepping is testable without a browser.
 *
 * - ready: standing on a Beat's first frame (the previous Beat's settled state)
 * - playing: the Beat's animation is running; `elapsed` seconds of it have played
 * - settled: holding on the Beat's settled frame (the one the video and Snapshots show)
 */
export type Phase = 'ready' | 'playing' | 'settled';

export interface Position {
  /** Index of the Beat among all Beats of the Script. */
  beat: number;
  phase: Phase;
  elapsed: number;
}

/** What to draw for a Position. */
export interface View {
  beatId: string;
  chapterId: string;
  phase: Phase;
  /** Seconds on the Script's clock to hand to the frame function. */
  time: number;
}

const beatsOf = (timeline: Timeline): TimedBeat[] => timeline.chapters.flatMap((c) => c.beats);

export const start = (): Position => ({ beat: 0, phase: 'ready', elapsed: 0 });

/** What to draw for a Position; `fps` places the settled frame where the video has it. */
export function current(timeline: Timeline, position: Position, fps: number): View {
  const beat = beatsOf(timeline)[position.beat]!;
  const time = position.phase === 'ready' ? beat.start : position.phase === 'settled' ? settledTime(beat, fps) : beat.start + position.elapsed;
  return { beatId: beat.id, chapterId: beat.chapterId, phase: position.phase, time };
}

/** The Next key: play the Beat, a second press skips to its settled frame, then on to the next Beat. */
export function next(timeline: Timeline, position: Position): Position {
  if (position.phase === 'ready') return { ...position, phase: 'playing', elapsed: 0 };
  if (position.phase === 'playing') return { ...position, phase: 'settled' };
  if (position.beat >= beatsOf(timeline).length - 1) return position;
  return { beat: position.beat + 1, phase: 'playing', elapsed: 0 };
}

/** The Back key: the previous Beat's settled frame, or the very start from the first Beat. */
export function back(_timeline: Timeline, position: Position): Position {
  if (position.beat === 0) return start();
  return { beat: position.beat - 1, phase: 'settled', elapsed: 0 };
}

/** Jump to a Chapter, ready at its first Beat. An unknown id leaves the position as it is. */
export function jumpToChapter(timeline: Timeline, chapterId: string, position: Position): Position {
  const beats = beatsOf(timeline);
  const index = beats.findIndex((b) => b.chapterId === chapterId);
  return index < 0 ? position : { beat: index, phase: 'ready', elapsed: 0 };
}

/** The last Cue of the view's Beat that has fired by its time, so the author can find it in the Script. */
export function currentCue(timeline: Timeline, view: Pick<View, 'beatId' | 'time'>): TimedCue | undefined {
  const beat = beatsOf(timeline).find((b) => b.id === view.beatId);
  return beat?.cues.filter((c) => c.time <= view.time).at(-1);
}

/** Advance the clock by `seconds` while playing; the Beat settles when it has run its length. */
export function tick(timeline: Timeline, position: Position, seconds: number): Position {
  if (position.phase !== 'playing') return position;
  const beat = beatsOf(timeline)[position.beat]!;
  const elapsed = position.elapsed + seconds;
  return elapsed >= beat.end - beat.start ? { ...position, phase: 'settled', elapsed: 0 } : { ...position, elapsed };
}
