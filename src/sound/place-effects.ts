/** Which Sound effects an explainer has, and the moments they are heard. */
import type { Stage } from '../stage/stage.ts';
import type { Timeline } from '../timing/compile.ts';
import { random } from './dsp.ts';
import { EFFECTS, hasEffect, type EffectEngine } from './effects.ts';
import type { SoundEffectName } from './names.ts';
import { semitonesTo, type Key } from './notation.ts';

export interface PlacedEffect {
  effect: SoundEffectName;
  beatId: string;
  /** When it begins: exactly with the Cue it is written beside, whoever is speaking, for a sound and its picture belong together. */
  time: number;
  /** How much higher it is played than it was recorded. */
  semitones: number;
}

export interface EffectOptions {
  engine: EffectEngine;
  /** The key of the Bed, if it has one. */
  key: Key | undefined;
}

/** Only what the Script asks for, as many as it likes: which event matters is something no Cue says. */
export function placeEffects(timeline: Timeline, stage: Stage, { engine, key }: EffectOptions): { effects: PlacedEffect[]; advice: string[] } {
  const advice: string[] = [];
  const effects: PlacedEffect[] = [];
  for (const beat of timeline.chapters.flatMap((c) => c.beats)) {
    for (const { effect, time, beside } of beat.sounds ?? []) {
      if (hasEffect(engine, effect)) effects.push({ effect, beatId: beat.id, time: beside === undefined ? time : seenAt(stage, beside, time), semitones: 0 });
      else advice.push(`beat "${beat.id}": {sound ${effect}} is not heard, for the engine "${engine}" has no such sound; set sound.effects.engine to "sfz"`);
    }
  }
  effects.sort((x, y) => x.time - y.time);
  tune(effects, key);
  return { effects, advice };
}

/** When a Cue written for `time` fires: what comes in as `{all hide}` clears the stage waits until that is done. */
function seenAt(stage: Stage, target: string, time: number): number {
  const owner = target.split('.')[0]!;
  // A target without its instance is that of the only one that has it.
  const instance = stage.instances.find((i) => i.id === owner) ?? stage.instances.find((i) => i.elements.some((e) => e.id === owner));
  return instance === undefined ? time : stage.firesAt(instance.id, time);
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
