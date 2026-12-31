/** Which Sound effects an explainer has, and the moments they are heard. */
import type { Component } from '../components/component.ts';
import { WHOLE_STAGE, type Stage } from '../stage/stage.ts';
import type { TimedBeat, Timeline } from '../timing/compile.ts';
import { random } from './dsp.ts';
import { EFFECTS, hasEffect, type EffectEngine } from './effects.ts';
import type { SoundEffectName } from './names.ts';
import { semitonesTo, type Key } from './notation.ts';
import { tidy, type Span } from './plan.ts';

export interface PlacedEffect {
  effect: SoundEffectName;
  beatId: string;
  /** When it was asked for, and when it begins. */
  cue: number;
  time: number;
  /** Whether it lies between two words, or no one speaks then. */
  clear: boolean;
  /** Written in the Script as `{sound …}`. */
  written: boolean;
  /** How much higher it is played than it was recorded. */
  semitones: number;
}

/** Automatic ones: at most this many in a Beat, none closer to another than this (seconds). */
export const MOST_IN_A_BEAT = 3;
export const APART = 0.25;

/** What an automatic one says about its Cue: the more it says, the rather it is kept. */
const TELLS: readonly SoundEffectName[] = ['latch', 'servo', 'transition', 'switch', 'tick', 'pop'];

/** The Sound effect of a core action where the Component names none. */
const OF_ACTION: Readonly<Record<string, SoundEffectName>> = { appear: 'pop', show: 'switch' };

export interface EffectOptions {
  engine: EffectEngine;
  auto: boolean;
  /** The key of the Bed, if it has one. */
  key: Key | undefined;
  /** Where the Bed is silent on purpose: nothing breaks that by itself. */
  silences: readonly Span[];
  /** Without a voice there are no words to keep out of the way of. */
  voiced: boolean;
}

export function placeEffects(timeline: Timeline, stage: Stage, { engine, auto, key, silences, voiced }: EffectOptions): { effects: PlacedEffect[]; advice: string[] } {
  const words = voiced ? timeline.chapters.flatMap((c) => c.beats).flatMap((b) => b.words) : [];
  // What ends a silence is the first word and what it shows, so a new Chapter is not heard there either.
  const broken = ({ effect, cue }: PlacedEffect) => silences.some((s) => cue >= s.start && (cue < s.end || (effect === 'transition' && cue === s.end)));
  const advice: string[] = [];
  const effects: PlacedEffect[] = [];
  const place = (effect: SoundEffectName, beatId: string, cue: number, written: boolean): PlacedEffect => ({ effect, beatId, cue, written, semitones: 0, ...between(words, cue) });
  timeline.chapters.forEach((chapter, c) => {
    chapter.beats.forEach((beat, b) => {
      const where = `beat "${beat.id}"`;
      const written = (beat.sounds ?? []).flatMap(({ effect, time }) => {
        if (hasEffect(engine, effect)) return [place(effect, beat.id, time, true)];
        advice.push(`${where}: {sound ${effect}} is not heard, for the engine "${engine}" has no such sound; set sound.effects.engine to "sfz"`);
        return [];
      });
      const kept = [...written];
      if (auto) {
        const wanted = [...(c > 0 && b === 0 ? [{ effect: 'transition' as const, time: chapter.start }] : []), ...automatic(beat, stage)].filter(({ effect }) => hasEffect(engine, effect)).map(({ effect, time }) => place(effect, beat.id, time, false)).filter((one) => !broken(one));
        wanted.sort((x, y) => TELLS.indexOf(x.effect) - TELLS.indexOf(y.effect) || x.time - y.time);
        for (const one of wanted) {
          const near = [...effects.slice(-MOST_IN_A_BEAT), ...kept].some((other) => Math.abs(other.time - one.time) < APART);
          if (!near && kept.length < MOST_IN_A_BEAT) kept.push(one);
        }
      }
      kept.sort((x, y) => x.time - y.time);
      written.sort((x, y) => x.time - y.time);
      if (written.length > MOST_IN_A_BEAT) advice.push(`${where}: has ${written.length} Sound effects; with more than ${MOST_IN_A_BEAT} in a Beat none of them says anything`);
      written.slice(1).forEach((one, i) => {
        if (one.time - written[i]!.time < APART) advice.push(`${where}: {sound ${written[i]!.effect}} and {sound ${one.effect}} are ${Math.round((one.time - written[i]!.time) * 1000)} ms apart and blur into one; keep one, or move one by ${APART * 1000} ms or more`);
      });
      effects.push(...kept);
    });
  });
  tune(effects, key);
  return { effects, advice };
}

/** What a Beat's Cues sound like by what they do. */
function automatic(beat: TimedBeat, stage: Stage): { effect: SoundEffectName; time: number }[] {
  const ids = new Map(stage.instances.map((i) => [i.id, i]));
  return beat.cues.flatMap(({ target, action, args, time }) => {
    if (target === WHOLE_STAGE && !ids.has(WHOLE_STAGE)) return action === 'hide' ? [{ effect: 'transition' as const, time }] : [];
    const [owner, part] = target.split('.') as [string, string?];
    // A target without its instance is that of the only one that has it.
    const inst = ids.get(owner) ?? stage.instances.find((i) => i.elements.some((e) => e.id === owner));
    if (inst === undefined) return [];
    const element = part ?? (inst.id === owner ? undefined : owner);
    const key = element === undefined ? inst.id : `${inst.id}.${element}`;
    // What is there already does not appear again.
    if (action === 'appear' && time > 0 && stage.stateAt(key, time - 1e-3).opacity > 0.5) return [];
    const component: Component = inst.component;
    const asked = { element, action, args, params: inst.params, model: inst.model };
    const effect = component.effect?.(asked) ?? OF_ACTION[action];
    if (effect === undefined || effect === 'none') return [];
    return [typeof effect === 'string' ? { effect, time } : { effect: effect.name, time: time + effect.after }];
  });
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
