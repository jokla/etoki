/**
 * Etoki procedural sound effects engine — 100% code-only, zero shipped recordings,
 * bit-exact deterministic 48 kHz stereo PCM across Node, desktop browsers, and iPad Safari.
 *
 * Six restrained explainer cues designed to sit cleanly under -16 LUFS Kokoro narration:
 *   - `pop`        — Element appears (Minnaert acoustic cavity pop)
 *   - `switch`     — Toggle / state flip (close-miked precision mechanical selector switch)
 *   - `success`    — Positive resolution (coupled rosewood marimba + brass resonator tube, C5 -> G5)
 *   - `error`      — Stall / failure (damped felt-mallet dead-stroke rosewood, Eb4 -> C4)
 *   - `tick`       — Counter / micro-step (horological escapement double-impulse micro-tick)
 *   - `transition` — Stage / scene change (3D Doppler aeroacoustic vortex-shedding sweep)
 */

import { renderError } from './cues/error.ts';
import { renderPop } from './cues/pop.ts';
import { renderSuccess } from './cues/success.ts';
import { renderSwitch } from './cues/switch.ts';
import { renderTick } from './cues/tick.ts';
import { renderTransition } from './cues/transition.ts';
import type { StereoBuffer } from './dsp.ts';
import {
  encodeWav16,
  measureLufs,
  measurePeakDbfs,
  measureTruePeakDbtp,
  normalizeToLufs,
  normalizeToPeak,
  scaleStereo,
} from './loudness.ts';
import { SAMPLE_RATE } from './math.ts';

export { SAMPLE_RATE } from './math.ts';
export type { StereoBuffer } from './dsp.ts';
export {
  encodeWav16,
  measureLufs,
  measurePeakDbfs,
  measureTruePeakDbtp,
  normalizeToLufs,
  normalizeToPeak,
  scaleStereo,
} from './loudness.ts';

export const SOUND_EFFECTS = [
  'pop',
  'switch',
  'success',
  'error',
  'tick',
  'transition',
] as const;

export type SoundEffectName = (typeof SOUND_EFFECTS)[number];

export interface SoundEffectMeta {
  readonly name: SoundEffectName;
  readonly label: string;
  readonly role: string;
  /** Recommended K-weighted momentary loudness (LUFS) when mixed under -16 LUFS Kokoro speech. */
  readonly underVoiceLufs: number;
  /** Loudness integration window (seconds) appropriate for this cue's duration. */
  readonly loudnessWindowSec: number;
}

export const SOUND_EFFECT_META: Readonly<Record<SoundEffectName, SoundEffectMeta>> = {
  pop: {
    name: 'pop',
    label: 'Pop',
    role: 'An Element appears',
    underVoiceLufs: -25,
    loudnessWindowSec: 0.1,
  },
  switch: {
    name: 'switch',
    label: 'Switch',
    role: 'A toggle or state flips',
    underVoiceLufs: -24,
    loudnessWindowSec: 0.08,
  },
  success: {
    name: 'success',
    label: 'Success',
    role: 'Something works or resolves',
    underVoiceLufs: -25,
    loudnessWindowSec: 0.4,
  },
  error: {
    name: 'error',
    label: 'Error',
    role: 'Something stalls or fails',
    underVoiceLufs: -24,
    loudnessWindowSec: 0.4,
  },
  tick: {
    name: 'tick',
    label: 'Tick',
    role: 'A counter or index steps',
    underVoiceLufs: -27,
    loudnessWindowSec: 0.05,
  },
  transition: {
    name: 'transition',
    label: 'Transition',
    role: 'The Stage shifts or changes',
    underVoiceLufs: -24,
    loudnessWindowSec: 0.4,
  },
};

export interface RenderCueOptions {
  /** Optional deterministic seed override for subtle physical micro-variation. */
  seed?: number;
  /**
   * Output level calibration:
   * - `'solo'` (default): normalized cleanly to -3 dBFS peak for inspection or custom mixing
   * - `'under-voice'`: loudness-calibrated to sit cleanly under -16 LUFS Kokoro narration
   * - `{ lufs: number }` or `{ peakDbfs: number }`: explicit target
   */
  level?: 'solo' | 'under-voice' | { lufs: number } | { peakDbfs: number };
}

/**
 * Render one of Etoki's 6 procedural Sound effects as deterministic 48 kHz stereo PCM.
 * Identical inputs produce bit-identical bytes on every run across Node, desktop, and iPad.
 */
export function renderSoundEffect(
  name: SoundEffectName,
  options: RenderCueOptions = {},
): StereoBuffer {
  const raw = renderRawCue(name, options.seed);
  const mode = options.level ?? 'solo';

  if (mode === 'solo') {
    return raw;
  }
  const meta = SOUND_EFFECT_META[name];
  if (mode === 'under-voice') {
    normalizeToLufs(raw, meta.underVoiceLufs, meta.loudnessWindowSec, -3);
    return raw;
  }
  if ('lufs' in mode) {
    normalizeToLufs(raw, mode.lufs, meta.loudnessWindowSec, -1);
    return raw;
  }
  normalizeToPeak(raw, mode.peakDbfs);
  return raw;
}

/** Render a Sound effect directly to standard 48 kHz 16-bit stereo WAV bytes. */
export function renderSoundEffectWav(
  name: SoundEffectName,
  options: RenderCueOptions = {},
): Uint8Array {
  return encodeWav16(renderSoundEffect(name, options), SAMPLE_RATE);
}

/**
 * Create a Web Audio `AudioBuffer` from a 48 kHz `StereoBuffer` in any browser (including iPad Safari).
 * Uses `createBuffer(2, n, 48000)` and copies channels directly — Web Audio hardware resamples
 * transparently on devices locked to 44.1 kHz without altering synthesis determinism.
 */
export function toAudioBuffer(ctx: BaseAudioContext, stereo: StereoBuffer): AudioBuffer {
  const buffer = ctx.createBuffer(2, stereo[0].length, SAMPLE_RATE);
  buffer.copyToChannel(new Float32Array(stereo[0]), 0);
  buffer.copyToChannel(new Float32Array(stereo[1]), 1);
  return buffer;
}

function renderRawCue(name: SoundEffectName, seed?: number): [Float32Array, Float32Array] {
  let out: StereoBuffer;
  switch (name) {
    case 'pop':
      out = renderPop({ seed });
      break;
    case 'switch':
      out = renderSwitch({ seed });
      break;
    case 'success':
      out = renderSuccess({ seed });
      break;
    case 'error':
      out = renderError({ seed });
      break;
    case 'tick':
      out = renderTick({ seed });
      break;
    case 'transition':
      out = renderTransition({ seed });
      break;
  }
  return [out[0], out[1]];
}
