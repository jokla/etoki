import { CueSyntaxError, parseNarration, type ParsedCue } from '../script/cues.ts';
import { ScriptError } from '../script/load.ts';
import { parseDuration, type Script } from '../script/schema.ts';
import { SOUND_EFFECTS, SOUND_TARGET } from '../sound/names.ts';
import { isDuration, transitionLength } from '../stage/state.ts';
import { readingSpeedTimer, round, type TimingSource, type WordTimer, type WordTiming } from './word-timer.ts';

/** A Cue placed on the video's clock. */
export interface TimedCue {
  target: string;
  action: string;
  args: string[];
  /** Seconds from the start of the video. */
  time: number;
  beatId: string;
}

/** A `{sound …}` Cue: which Sound effect the author wants, and when. */
export interface SoundCue {
  /** As the Cue names it. */
  effect: string;
  time: number;
  /** How long it is heard, when the Cue says so; to its end otherwise. */
  seconds?: number;
  /** The target of the Cue it is written beside, for the same moment: what is seen together with it. */
  beside?: string;
}

/** Shorter than this is a click, in seconds. */
const SHORTEST_SOUND = 0.1;

export interface TimedBeat {
  id: string;
  chapterId: string;
  /** Seconds from the start of the video. */
  start: number;
  narrationEnd: number;
  /** The settled frame shown at this time is the Beat's Snapshot and pause point. */
  end: number;
  /** Absolute word timings. */
  words: WordTiming[];
  cues: TimedCue[];
  /** The Beat's `{sound …}` Cues, when it has any. They are not among `cues`, for nothing on the stage changes. */
  sounds?: SoundCue[];
  /** Narration as spoken, without Cues. */
  caption: string;
  snapshot?: string;
}

export interface TimedChapter {
  id: string;
  title?: string;
  start: number;
  end: number;
  beats: TimedBeat[];
}

/** Everything a renderer needs to know about *when* things happen. */
export interface Timeline {
  title: string;
  duration: number;
  /** Where the word timings come from; absent only for a timer that does not say. */
  timing?: TimingSource;
  chapters: TimedChapter[];
}

/**
 * Place every Beat, word and Cue of a Script on one clock.
 * Pure and deterministic: the same Script and timer give the same Timeline.
 */
export function compileTimeline(script: Script, timer?: WordTimer, source = 'Script'): Timeline {
  const { timeline, problems } = compileTimelineLoose(script, timer);
  if (problems.length > 0) throw new ScriptError(source, problems);
  return timeline;
}

/**
 * Like compileTimeline, but reports the problems instead of throwing, with a timeline
 * that leaves out what could not be placed (a Cue outside its Beat, a Beat whose
 * narration does not parse), so later checks can still run and report theirs too.
 * `soundNames` are the Sound effects of this project.
 */
export function compileTimelineLoose(script: Script, timer?: WordTimer, soundNames: ReadonlySet<string> = new Set(SOUND_EFFECTS)): { timeline: Timeline; problems: string[] } {
  const wordTimer = timer ?? readingSpeedTimer({ wordsPerMinute: script.timing.wordsPerMinute });
  const defaultHold = parseDuration(script.timing.hold);
  const problems: string[] = [];
  const chapters: TimedChapter[] = [];
  let clock = 0;

  for (const chapter of script.chapters) {
    const chapterStart = clock;
    const beats: TimedBeat[] = [];

    for (const beat of chapter.beats) {
      const where = `beat "${beat.id}"`;
      let narration;
      try {
        narration = parseNarration(beat.say ?? '');
      } catch (error) {
        if (error instanceof CueSyntaxError) {
          problems.push(`${where}: ${error.message}`);
          continue;
        }
        throw error;
      }

      const relative = wordTimer.time(narration.words, beat.id);
      const spoken = relative.length > 0 ? relative[relative.length - 1]!.end : 0;
      const hold = beat.hold !== undefined ? parseDuration(beat.hold) : defaultHold;
      let length = spoken + hold;
      if (beat.duration !== undefined) {
        const fixed = parseDuration(beat.duration);
        if (fixed < spoken) {
          problems.push(`${where}: duration ${beat.duration} is shorter than its narration (about ${spoken.toFixed(1)}s); lengthen it or shorten the narration`);
        }
        length = fixed;
      }

      const start = clock;
      const end = round(start + length);
      const words = relative.map((w) => ({ text: w.text, start: round(start + w.start), end: round(start + w.end) }));
      const cues: TimedCue[] = [];
      const sounds: SoundCue[] = [];
      const isSound = (cue: ParsedCue) => cue.target === SOUND_TARGET && soundNames.has(cue.action);
      const timeOf = (cue: ParsedCue): number => {
        const anchor = cue.wordIndex < words.length ? words[cue.wordIndex]!.start : round(start + spoken);
        // What the Script opens with: a voice says its first word a moment into the video, and the picture would jump there.
        // The time that a sound's Cue names is how long it is heard, not a transition.
        const opening = start === 0 && cue.wordIndex === 0 && cue.offset === 0 && (isSound(cue) || transitionLength(cue.args) === 0);
        return opening ? start : round(anchor + cue.offset);
      };
      // The nearest Cue before a sound that is written for the same moment, or else after it.
      const besideOf = (sound: ParsedCue, i: number): ParsedCue | undefined => {
        const same = (cue: ParsedCue) => !isSound(cue) && cue.wordIndex === sound.wordIndex && cue.offset === sound.offset;
        return narration.cues.slice(0, i).findLast(same) ?? narration.cues.slice(i).find(same);
      };
      for (const [i, cue] of narration.cues.entries()) {
        const beside = isSound(cue) ? besideOf(cue, i) : undefined;
        const time = timeOf(beside ?? cue);
        if (time < start || time > end) {
          problems.push(`${where}: Cue ${cue.raw} would fire at ${(time - start).toFixed(2)}s, outside the Beat (0–${length.toFixed(2)}s); reduce its offset`);
          continue;
        }
        if (isSound(cue)) {
          const [length, ...more] = cue.args;
          const seconds = length !== undefined && isDuration(length) ? parseDuration(length) : undefined;
          if (more.length > 0 || (length !== undefined && !(seconds! >= SHORTEST_SOUND))) problems.push(`${where}: Cue ${cue.raw}: a Sound effect takes only how long it is heard, ${SHORTEST_SOUND}s or more, and an offset, such as {sound ${cue.action} 2s +0.2s}`);
          sounds.push({ effect: cue.action, time, ...(seconds !== undefined ? { seconds } : {}), ...(beside !== undefined ? { beside: beside.target } : {}) });
          continue;
        }
        cues.push({ target: cue.target, action: cue.action, args: cue.args, time, beatId: beat.id });
      }

      const snapshot = beat.snapshot === true ? beat.id : typeof beat.snapshot === 'string' ? beat.snapshot : undefined;
      beats.push({
        id: beat.id,
        chapterId: chapter.id,
        start,
        narrationEnd: round(start + spoken),
        end,
        words,
        cues,
        ...(sounds.length > 0 ? { sounds } : {}),
        caption: narration.words.join(' '),
        ...(snapshot !== undefined ? { snapshot } : {}),
      });
      clock = end;
    }

    chapters.push({ id: chapter.id, ...(chapter.title !== undefined ? { title: chapter.title } : {}), start: chapterStart, end: clock, beats });
  }

  return { timeline: { title: script.title, duration: clock, ...(wordTimer.source !== undefined ? { timing: wordTimer.source } : {}), chapters }, problems };
}
