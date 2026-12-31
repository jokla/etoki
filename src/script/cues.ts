import { SOUND_TARGET } from '../sound/names.ts';
import { parseDuration } from './schema.ts';

/**
 * A Cue as written in narration: `{target action arg... +offset}`.
 * It is not spoken; it fires at the start of the next spoken word
 * (or at the end of the narration if no word follows), shifted by `offset`.
 */
export interface ParsedCue {
  target: string;
  action: string;
  args: string[];
  /** Seconds, may be negative. */
  offset: number;
  /** Index of the spoken word the Cue is anchored to; equals words.length when anchored to the end. */
  wordIndex: number;
  /** The Cue exactly as written, for error messages. */
  raw: string;
}

export interface ParsedNarration {
  /** Spoken words, punctuation attached, Cues removed. */
  words: string[];
  cues: ParsedCue[];
}

export class CueSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CueSyntaxError';
  }
}

/** An id, or `instance.element` to qualify an element of one stage instance. */
const TARGET = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)?$/;
const ACTION = /^[a-z][a-z0-9-]*$/;
/** `{sound acme/chime}`: a Plugin's sound has the Plugin's name before its own. */
const PLUGIN_SOUND = /^[a-z0-9][a-z0-9-]*\/[a-z][a-z0-9-]*$/;
const OFFSET = /^[+-]\d+(\.\d+)?(ms|s)$/;

export function parseNarration(text: string): ParsedNarration {
  const words: string[] = [];
  const cues: ParsedCue[] = [];
  let i = 0;
  let word = '';

  const flushWord = () => {
    if (word !== '') {
      words.push(word);
      word = '';
    }
  };

  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '{') {
      const close = text.indexOf('}', i);
      const nextOpen = text.indexOf('{', i + 1);
      if (close === -1 || (nextOpen !== -1 && nextOpen < close)) {
        throw new CueSyntaxError(`Cue opened at character ${i + 1} is never closed with "}": ${excerpt(text, i)}`);
      }
      flushWord();
      const raw = text.slice(i, close + 1);
      cues.push({ ...parseCueBody(raw), wordIndex: words.length, raw });
      i = close + 1;
      continue;
    }
    if (ch === '}') {
      throw new CueSyntaxError(`"}" at character ${i + 1} has no matching "{": ${excerpt(text, i)}`);
    }
    if (/\s/.test(ch)) {
      flushWord();
    } else {
      word += ch;
    }
    i++;
  }
  flushWord();
  return { words, cues };
}

function parseCueBody(raw: string): Omit<ParsedCue, 'wordIndex' | 'raw'> {
  const tokens = raw.slice(1, -1).trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) {
    throw new CueSyntaxError(`Cue ${raw} needs a target and an action, e.g. {detector pulse}`);
  }
  const [target, action, ...rest] = tokens as [string, string, ...string[]];
  if (target.split('.').length > 2) {
    throw new CueSyntaxError(`Cue ${raw}: target "${target}" has more than one dot; use at most one dot, as in instance.element`);
  }
  if (!TARGET.test(target)) {
    throw new CueSyntaxError(`Cue ${raw}: target "${target}" must be a readable id (lowercase letters, digits, dashes), optionally qualified as instance.element`);
  }
  if (!ACTION.test(action) && !(target === SOUND_TARGET && PLUGIN_SOUND.test(action))) {
    throw new CueSyntaxError(`Cue ${raw}: action "${action}" must be a lowercase word such as "highlight" or "pulse"`);
  }
  let offset = 0;
  const last = rest[rest.length - 1];
  if (last !== undefined && OFFSET.test(last)) {
    offset = parseDuration(last);
    rest.pop();
  }
  const misplaced = rest.find((t) => OFFSET.test(t));
  if (misplaced) {
    throw new CueSyntaxError(`Cue ${raw}: the offset "${misplaced}" must come last`);
  }
  return { target, action, args: rest, offset };
}

function excerpt(text: string, at: number): string {
  const start = Math.max(0, at - 20);
  return `"…${text.slice(start, at + 20)}…"`;
}
