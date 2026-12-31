/** Which Sound effects an explainer has, and the moments they are heard. */
import type { Timeline } from '../timing/compile.ts';
import { random } from './dsp.ts';
import { EFFECTS, hasEffect, type EffectEngine } from './effects.ts';
import type { SoundEffectName } from './names.ts';
import { semitonesTo, type Key } from './notation.ts';
import { tidy } from './plan.ts';

export interface PlacedEffect {
  effect: SoundEffectName;
  beatId: string;
  /** When it was asked for, and when it begins. */
  cue: number;
  time: number;
  /** Whether it lies between two words, or no one speaks then. */
  clear: boolean;
  /** How much higher it is played than it was recorded. */
  semitones: number;
}

/** More than this many in a Chapter say nothing any more, and two closer than this (seconds) are heard as one. */
export const MOST_IN_A_CHAPTER = 2;
export const APART = 0.25;

export interface EffectOptions {
  engine: EffectEngine;
  /** The key of the Bed, if it has one. */
  key: Key | undefined;
  /** Without a voice there are no words to keep out of the way of. */
  voiced: boolean;
}

/** Only what the Script asks for: which event matters is something no Cue says. */
export function placeEffects(timeline: Timeline, { engine, key, voiced }: EffectOptions): { effects: PlacedEffect[]; advice: string[] } {
  const words = voiced ? timeline.chapters.flatMap((c) => c.beats).flatMap((b) => b.words) : [];
  const advice: string[] = [];
  const effects: PlacedEffect[] = [];
  for (const chapter of timeline.chapters) {
    const placed: PlacedEffect[] = [];
    for (const beat of chapter.beats) {
      for (const { effect, time: cue } of beat.sounds ?? []) {
        if (hasEffect(engine, effect)) placed.push({ effect, beatId: beat.id, cue, semitones: 0, ...between(words, cue) });
        else advice.push(`beat "${beat.id}": {sound ${effect}} is not heard, for the engine "${engine}" has no such sound; set sound.effects.engine to "sfz"`);
      }
    }
    placed.sort((x, y) => x.time - y.time);
    if (placed.length > MOST_IN_A_CHAPTER) advice.push(`chapter "${chapter.id}": has ${placed.length} Sound effects; keep the one or two that mark what matters most, for with more of them none says anything`);
    placed.slice(1).forEach((one, i) => {
      const before = placed[i]!;
      if (one.time - before.time < APART) advice.push(`beat "${one.beatId}": {sound ${before.effect}} and {sound ${one.effect}} are ${Math.round((one.time - before.time) * 1000)} ms apart and blur into one; keep one, or move one by ${APART * 1000} ms or more`);
    });
    effects.push(...placed);
  }
  tune(effects, key);
  return { effects, advice };
}

const [EARLIEST, LATEST, BEFORE_A_WORD] = [0.12, 0.04, 0.04];

/** Move a sound into the nearest gap between words, so that it hides no consonant; it stays if there is none near. */
export function between(words: readonly { start: number; end: number }[], cue: number): { time: number; clear: boolean } {
  let found: number | undefined;
  for (let i = 0; i <= words.length; i++) {
    const from = words[i - 1]?.end ?? 0;
    const to = (words[i]?.start ?? Infinity) - BEFORE_A_WORD;
    if (to < from || to < cue - EARLIEST || from > cue + LATEST) continue;
    const time = Math.max(from, cue - EARLIEST, Math.min(cue, to));
    if (time <= Math.min(to, cue + LATEST) && (found === undefined || Math.abs(time - cue) < Math.abs(found - cue))) found = time;
  }
  return { time: tidy(Math.max(0, found ?? cue)), clear: found !== undefined };
}

/** Tonal ones follow the Bed's key, in minor its relative major; those heard often are never quite the same twice. */
function tune(effects: PlacedEffect[], key: Key | undefined): void {
  const major = key && (key.mode === 'major' ? key.tonic : (key.tonic + 3) % 12);
  const next = random(36);
  for (const effect of effects) {
    const { key: own, varies } = EFFECTS[effect.effect];
    if (own !== undefined && major !== undefined) effect.semitones = semitonesTo(own, major);
    if (varies === true) effect.semitones = Math.round((next() * 2 - 1) * 25) / 100;
  }
}
