import type { Timeline } from '../timing/compile.ts';
import type { WordTiming } from '../timing/word-timer.ts';

export interface CaptionOptions {
  /** Longest caption, in characters (two lines of about 42). */
  maxChars?: number;
}

/** One caption: a sentence (or part of a long one) and when it is spoken. */
export interface Caption {
  text: string;
  start: number;
  end: number;
  beatId: string;
}

/**
 * Split every Beat's narration into captions: one per sentence, split when too long.
 * The VTT file and the in-frame caption band both use this, so they always agree.
 */
export function captions(timeline: Timeline, { maxChars = 84 }: CaptionOptions = {}): Caption[] {
  const result: Caption[] = [];
  for (const chapter of timeline.chapters) {
    for (const beat of chapter.beats) {
      for (const group of groupWords(beat.words, maxChars)) {
        result.push({ text: group.map((w) => w.text).join(' '), start: group[0]!.start, end: group[group.length - 1]!.end, beatId: beat.id });
      }
    }
  }
  return result;
}

/** Write WebVTT subtitles from a Timeline. */
export function toVtt(timeline: Timeline, options: CaptionOptions = {}): string {
  const blocks: string[] = ['WEBVTT', ''];
  for (const caption of captions(timeline, options)) {
    blocks.push(`${stamp(caption.start)} --> ${stamp(caption.end)}`, caption.text, '');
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
