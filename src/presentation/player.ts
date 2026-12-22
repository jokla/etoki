import { settledTime } from '../frame/scene.ts';
import type { TimedBeat, TimedCue, Timeline } from '../timing/compile.ts';

/**
 * Where a presenter is in a Script. Pure and serialisable: the Presentation page keeps one
 * of these and feeds it keys and clock ticks, so stepping is testable without a browser.
 *
 * - ready: standing on a Beat's first frame (the previous Beat's settled state)
 * - playing: the Beat's animation is running; `elapsed` seconds of it have played
 * - settled: holding on the Beat's settled frame (the one the video and Snapshots show);
 *   `elapsed` counts on from the Beat's start, so autoplay knows when to move on. Reached by a
 *   step, it is at least at the end of the narration, so that only the Beat's hold is left
 *
 * A playing Beat, and Autoplay's wait after one, can be paused: its clock stands still until it is continued, or until the
 * presenter steps elsewhere. A Pause is not a phase of its own, but a flag on the position.
 *
 * A Beat settles as soon as its last animation ends, or, while captions are shown or the voice
 * is on, once its narration has also ended (see `playLength`). The hold after the narration is skipped.
 */
export type Phase = 'ready' | 'playing' | 'settled';

export interface Position {
  /** Index of the Beat among all Beats of the Script. */
  beat: number;
  phase: Phase;
  elapsed: number;
  /** The clock stands still until continued. */
  paused?: boolean;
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

/** A Beat's settled frame, as a step reaches it: its narration was skipped, so Autoplay does not wait for it in silence. */
function skippedTo(timeline: Timeline, index: number, elapsed = 0): Position {
  const beat = beatsOf(timeline)[index]!;
  return { beat: index, phase: 'settled', elapsed: Math.max(elapsed, beat.narrationEnd - beat.start) };
}

/** The Next key: play the Beat, a second press skips to its settled frame, then on to the next Beat. */
export function next(timeline: Timeline, position: Position): Position {
  if (position.phase === 'ready') return { ...position, phase: 'playing', elapsed: 0 };
  if (position.phase === 'playing') return skippedTo(timeline, position.beat, position.elapsed);
  if (position.beat >= beatsOf(timeline).length - 1) return position;
  return { beat: position.beat + 1, phase: 'playing', elapsed: 0 };
}

/**
 * The position paused, or continued, as Space, a tap or a click asks: in a playing Beat, and
 * with Autoplay on in its wait at the end of one. The last Beat has no wait. Undefined where
 * there is nothing to pause, so that the caller may step on instead.
 */
export function playPause(timeline: Timeline, position: Position, autoplaying = false): Position | undefined {
  const waiting = autoplaying && position.phase === 'settled' && position.beat < beatsOf(timeline).length - 1;
  if (position.phase !== 'playing' && !waiting) return undefined;
  const { paused, ...running } = position;
  return paused ? running : { ...running, paused: true };
}

/**
 * The position once Autoplay is turned on or off. Turned on, it asks to play, which ends a
 * Pause. Turned off, there is no wait left to pause, so a paused one is an ordinary settled Beat.
 */
export function autoplayTurned(position: Position, on: boolean): Position {
  if (!position.paused || (!on && position.phase === 'playing')) return position;
  const { paused, ...running } = position;
  return running;
}

/**
 * The Back key: the previous Beat's settled frame, or the very start from the first Beat. With
 * Autoplay on, the previous Beat ready to play again, for on its settled frame Autoplay would only
 * go on to the Beat that was left.
 */
export function back(timeline: Timeline, position: Position, autoplaying = false): Position {
  if (position.beat === 0) return start();
  return autoplaying ? { beat: position.beat - 1, phase: 'ready', elapsed: 0 } : skippedTo(timeline, position.beat - 1);
}

/** Jump to a Beat, ready to play it. An unknown id leaves the position as it is. */
export function jumpToBeat(timeline: Timeline, beatId: string, position: Position): Position {
  const index = beatsOf(timeline).findIndex((b) => b.id === beatId);
  return index < 0 ? position : { beat: index, phase: 'ready', elapsed: 0 };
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

/** When each Beat's last animation ends, by Beat id, on the Script's clock (`animationEnds`). */
export type AnimationEnds = ReadonlyMap<string, number>;

/** What decides how long a Beat plays before it settles. */
export interface Pacing {
  ends: AnimationEnds;
  /** Whether captions are shown: their karaoke highlight keeps the Beat playing to the end of its narration. */
  captions: boolean;
  /** Whether the voice is on: a Beat keeps playing until its narration has been spoken. */
  voice?: boolean;
}

/**
 * Seconds a Beat plays before it settles: until its last animation ends (at once if it has
 * none) and, with captions shown or the voice on, until its narration ends too. Never past the Beat's end;
 * the hold after the narration is skipped.
 */
export function playLength(timeline: Timeline, position: Position, { ends, captions, voice = false }: Pacing): number {
  const beat = beatsOf(timeline)[position.beat]!;
  const until = Math.max(ends.get(beat.id) ?? beat.start, captions || voice ? beat.narrationEnd : beat.start);
  return Math.min(until, beat.end) - beat.start;
}

/** Advance the clock by `seconds` while playing; the Beat settles once it has played its `playLength`. */
export function tick(timeline: Timeline, position: Position, seconds: number, pacing: Pacing): Position {
  if (position.phase !== 'playing' || position.paused) return position;
  const elapsed = position.elapsed + seconds;
  return elapsed >= playLength(timeline, position, pacing) ? { ...position, phase: 'settled', elapsed } : { ...position, elapsed };
}

/** Seconds autoplay still holds a settled Beat before playing the next one. */
export function holdLeft(timeline: Timeline, position: Position): number {
  const beat = beatsOf(timeline)[position.beat]!;
  return Math.max(0, beat.end - beat.start - position.elapsed);
}

/**
 * Advance the clock by `seconds` with autoplay on: a ready Beat starts playing, a playing one
 * settles as with `tick`, a paused one stays, and a settled one holds for the rest of its length in the video
 * (its narration and hold) before the next Beat plays. The last Beat stays settled.
 */
export function autoplay(timeline: Timeline, position: Position, seconds: number, pacing: Pacing): Position {
  if (position.paused) return position;
  if (position.phase === 'ready') return { ...position, phase: 'playing', elapsed: 0 };
  if (position.phase === 'playing') return tick(timeline, position, seconds, pacing);
  const held = { ...position, elapsed: position.elapsed + seconds };
  return holdLeft(timeline, held) > 1e-6 ? held : next(timeline, position);
}

/**
 * What the presenter should do at a Position:
 * - play: press Next to play the Beat
 * - wait: the Beat is playing; `cues - fired` Cues have yet to fire
 * - next: the Beat is done; press Next for the following one
 * - end: the last Beat is done
 */
export type Step = 'play' | 'wait' | 'next' | 'end';

/** Where the presenter is in the current Beat, for the Beat outline. */
export interface Progress {
  /** What the presenter should do next. */
  step: Step;
  /** Cues in the Beat; each starts an animation. */
  cues: number;
  /** Cues that have fired so far. */
  fired: number;
}

/** The current Beat's Progress at a Position: its step and how many of its Cues have fired. */
export function progress(timeline: Timeline, position: Position): Progress {
  const beats = beatsOf(timeline);
  const beat = beats[position.beat]!;
  const cues = beat.cues.length;
  if (position.phase === 'ready') return { step: 'play', cues, fired: 0 };
  if (position.phase === 'settled') return { step: position.beat === beats.length - 1 ? 'end' : 'next', cues, fired: cues };
  const time = beat.start + position.elapsed;
  return { step: 'wait', cues, fired: beat.cues.filter((c) => c.time <= time).length };
}
