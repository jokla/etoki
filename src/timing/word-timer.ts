/** When one spoken word starts and ends, in seconds from the start of its Beat's narration. */
export interface WordTiming {
  text: string;
  start: number;
  end: number;
}

/**
 * Supplies word timings for a Beat's narration. The reading-speed estimate is
 * the first implementation; a voice engine will be another, and Scripts do not change.
 */
export interface WordTimer {
  /** `beatId`: whose words they are, since two Beats can say the same in different ways. */
  time(words: readonly string[], beatId?: string): WordTiming[];
  /** Where the timings come from, recorded in the timeline (and so in timeline.json). */
  readonly source?: TimingSource;
}

/** Where a timeline's word timings come from: the reading-speed estimate or a voice. */
export type TimingSource =
  | { kind: 'reading-speed'; wordsPerMinute: number }
  | {
      kind: 'voice';
      /** The Kokoro voice id. */
      name: string;
      speed: number;
      /** The engine, model, backend and precision that spoke (see VoiceEngine.name). */
      engine: string;
    };

export interface ReadingSpeedOptions {
  wordsPerMinute: number;
}

const COMMA_PAUSE = 0.2;
const SENTENCE_PAUSE = 0.4;

/**
 * Deterministic estimate: longer words take longer, and punctuation adds a pause.
 * Calibrated so an average 5-letter word takes exactly 60 / wordsPerMinute seconds.
 */
export function readingSpeedTimer({ wordsPerMinute }: ReadingSpeedOptions): WordTimer {
  const perWord = 60 / wordsPerMinute;
  return {
    source: { kind: 'reading-speed', wordsPerMinute },
    time(words) {
      const timings: WordTiming[] = [];
      let t = 0;
      for (const text of words) {
        const letters = text.replace(/[^\p{L}\p{N}]/gu, '').length || 1;
        const duration = perWord * clamp(letters / 5, 0.6, 2);
        timings.push({ text, start: round(t), end: round(t + duration) });
        t += duration + pauseAfter(text);
      }
      return timings;
    },
  };
}

function pauseAfter(word: string): number {
  if (/[.!?]["')\]]*$/.test(word)) return SENTENCE_PAUSE;
  if (/[,;:—–]["')\]]*$/.test(word)) return COMMA_PAUSE;
  return 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Millisecond precision keeps output byte-identical across platforms. */
export function round(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}
