import type { SoundEffectName } from '../../../src/sound/effects.ts';

/** What build.ts puts into the page. Samples are 16-bit, in base64. */
export interface Data {
  /** SHA-256 of Etoki's own sounds as Node makes them, take by take. */
  node: Record<SoundEffectName, string[]>;
  scenes: { effect: SoundEffectName; words: string[]; nth: number; at: number; level: number; speech: string; recordings: { name: string; from: string; hit: number; sound: string }[] }[];
}
/** Every sound is stored and played at this loudness on its own, in LUFS over its loudest 0.4 s. */
export const SOLO = -26;
