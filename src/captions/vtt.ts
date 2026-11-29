import type { Timeline } from '../timing/compile.ts';
import type { WordTiming } from '../timing/word-timer.ts';

export interface VttOptions {
  /** Longest caption, in characters (two lines of about 42). */
  maxChars?: number;
}

/** Write WebVTT subtitles from a Timeline: one caption per sentence, split when too long. */
export function toVtt(timeline: Timeline, { maxChars = 84 }: VttOptions = {}): string {
  const blocks: string[] = ['WEBVTT', ''];
  for (const chapter of timeline.chapters) {
    for (const beat of chapter.beats) {
      for (const group of groupWords(beat.words, maxChars)) {
        const first = group[0]!;
        const last = group[group.length - 1]!;
        blocks.push(`${stamp(first.start)} --> ${stamp(last.end)}`, group.map((w) => w.text).join(' '), '');
      }
    }
  }
  return blocks.join('\n');
}

function groupWords(words: readonly WordTiming[], maxChars: number): WordTiming[][] {
  const groups: WordTiming[][] = [];
  let current: WordTiming[] = [];
  let length = 0;
  for (const word of words) {
    if (current.length > 0 && length + 1 + word.text.length > maxChars) {
      groups.push(current);
      current = [];
      length = 0;
    }
    length += (current.length > 0 ? 1 : 0) + word.text.length;
    current.push(word);
    if (/[.!?]["')\]]*$/.test(word.text)) {
      groups.push(current);
      current = [];
      length = 0;
    }
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

function stamp(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const rest = ms % 1000;
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)}.${pad(rest, 3)}`;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}
