import type { Timeline } from '../timing/compile.ts';
import type { WordTiming } from '../timing/word-timer.ts';

export interface CaptionOptions {
  /** Longest caption, in characters (two lines of about 42). */
  maxChars?: number;
}

/**
 * One caption: a sentence (or part of a long one) and when it is on screen, from its first
 * word until the next caption of its Beat starts or, for a Beat's last caption, until the
 * Beat ends, so it stays up for reading while the Beat holds.
 */
export interface Caption {
  text: string;
  start: number;
  end: number;
  beatId: string;
  /** Its words with their times, for karaoke highlighting. */
  words: WordTiming[];
}

/**
 * Split every Beat's narration into captions: one per sentence, split when too long.
 * The VTT file and the in-frame caption band both use this, so they always agree.
 */
export function captions(timeline: Timeline, { maxChars = 84 }: CaptionOptions = {}): Caption[] {
  const result: Caption[] = [];
  for (const chapter of timeline.chapters) {
    for (const beat of chapter.beats) {
      const groups = groupWords(beat.words, maxChars);
      groups.forEach((group, i) => {
        const end = groups[i + 1]?.[0]!.start ?? beat.end;
        result.push({ text: group.map((w) => w.text).join(' '), start: group[0]!.start, end, beatId: beat.id, words: group });
      });
    }
  }
  return result;
}

/**
 * Write WebVTT subtitles from a Timeline. Every word after a caption's first is preceded by
 * its start time (`<00:00:01.240>`), so players that support it can show karaoke captions;
 * others show the plain sentence.
 */
export function toVtt(timeline: Timeline, options: CaptionOptions = {}): string {
  const blocks: string[] = ['WEBVTT', ''];
  for (const caption of captions(timeline, options)) {
    const text = caption.words.map((w, i) => (i === 0 ? '' : `<${stamp(w.start)}>`) + escapeVtt(w.text)).join(' ');
    blocks.push(`${stamp(caption.start)} --> ${stamp(caption.end)}`, text, '');
  }
  return blocks.join('\n');
}

const escapeVtt = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Group words into captions: one per sentence, and a sentence too long for one caption
 * split into as few parts as fit, of about equal length (no short stub at the end).
 */
function groupWords(words: readonly WordTiming[], maxChars: number): WordTiming[][] {
  const sentences: WordTiming[][] = [];
  let current: WordTiming[] = [];
  for (const word of words) {
    current.push(word);
    if (/[.!?]["')\]]*$/.test(word.text)) {
      sentences.push(current);
      current = [];
    }
  }
  if (current.length > 0) sentences.push(current);
  return sentences.flatMap((sentence) => {
    const parts = fill(sentence, maxChars).length;
    const length = sentence.reduce((n, w) => n + w.text.length, 0) + sentence.length - 1;
    // The narrowest width that still needs no more parts than filling up to maxChars.
    for (let width = Math.ceil((length - (parts - 1)) / parts); width < maxChars; width++) {
      const groups = fill(sentence, width);
      if (groups.length <= parts) return groups;
    }
    return fill(sentence, maxChars);
  });
}

/** Fill groups word by word up to `width` characters (a longer word gets a group of its own). */
function fill(words: readonly WordTiming[], width: number): WordTiming[][] {
  const groups: WordTiming[][] = [];
  let current: WordTiming[] = [];
  let length = 0;
  for (const word of words) {
    if (current.length > 0 && length + 1 + word.text.length > width) {
      groups.push(current);
      current = [];
      length = 0;
    }
    length += (current.length > 0 ? 1 : 0) + word.text.length;
    current.push(word);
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
