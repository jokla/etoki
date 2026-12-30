/**
 * Sound effects made by calculation alone: no recording, no file and nothing from the network. The same name and take
 * give the same bytes in Node and in every browser, so an MP4 and a Presentation sound the same.
 */
import { STRIKES } from './bar.ts';
import { errorSound } from './error.ts';
import { gainTo } from './loudness.ts';
import { popLands, popSound } from './pop.ts';
import type { Sides } from './ring.ts';
import { successSound } from './success.ts';
import { SWITCH_LANDS, switchSound } from './switch.ts';
import { TICK_LANDS, tickSound } from './tick.ts';
import { transitionPasses, transitionSound } from './transition.ts';

export const SOUND_EFFECTS = ['pop', 'switch', 'success', 'error', 'tick', 'transition'] as const;
export type SoundEffectName = (typeof SOUND_EFFECTS)[number];

/** `lands`: seconds into the sound that belong on the Cue's word. `lufs`: its loudest 0.4 s, under narration at -16 LUFS. */
const MAKES: Record<SoundEffectName, { make: (take: number) => Sides; lands: number; lufs: number }> = {
  switch: { make: switchSound, lands: SWITCH_LANDS, lufs: -38 },
  transition: { make: transitionSound, lands: transitionPasses(), lufs: -31 },
  success: { make: successSound, lands: STRIKES, lufs: -30 },
  pop: { make: popSound, lands: popLands(), lufs: -34 },
  error: { make: errorSound, lands: STRIKES, lufs: -27 },
  tick: { make: tickSound, lands: TICK_LANDS, lufs: -37 },
};
export const underNarration = (name: SoundEffectName) => MAKES[name].lufs;

/** One sound effect, 48 kHz stereo. Every `take` is another go at it, as no two flicks of a switch are the same. */
export function soundEffect(name: SoundEffectName, take = 0, lufs = MAKES[name].lufs): { sides: Sides; lands: number } {
  const { make, lands } = MAKES[name], sides = make(take), g = gainTo(sides, lufs);
  for (const side of sides) for (let i = 0; i < side.length; i++) side[i]! *= g;
  return { sides, lands };
}
