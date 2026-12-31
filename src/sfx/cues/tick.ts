/**
 * Procedural physical model for `tick` — an ultra-crisp, restrained horological escapement /
 * precision caliper micro-tick for live counters and small incremental state changes.
 *
 * Physics modeled:
 * 1. Authentic Swiss-lever escapement double-impulse microstructure:
 *    unlock tick (0.0 ms) + main impulse-stone drop (+1.25 ms) + faint guard-pin settle (+2.9 ms)
 * 2. 22-mode ultra-fast-damped brass & boxwood miniature cavity (1.2 - 14.5 kHz, 95% energy
 *    finished within 12 ms so rapid repeated ticks never smear or mask Kokoro speech)
 * 3. Intimate close-miked studio booth with crisp high-frequency air above Kokoro's 12 kHz ceiling
 */

import {
  Biquad,
  DcBlocker,
  renderModalBank,
  solveHuntCrossleyImpact,
  type ModeSpec,
  type StereoBuffer,
} from '../dsp.ts';
import { fadeEdges, normalizeToPeak, softLimit } from '../loudness.ts';
import { Rng, SAMPLE_RATE, detExp, detTanh } from '../math.ts';
import { STUDIO_CLOSE_BOOTH, renderInStudioSpace } from '../space.ts';

export interface TickOptions {
  /** Deterministic variation seed (default 505). */
  seed?: number;
  /** Target peak level in dBFS (default -3). */
  peakDbfs?: number;
}

function addPulse(dest: Float64Array, pulse: Float64Array, at: number, gain: number): void {
  const start = Math.max(0, Math.round(at));
  for (let i = 0; i < pulse.length && start + i < dest.length; i++) {
    dest[start + i] = dest[start + i]! + pulse[i]! * gain;
  }
}

/** Generate a precision horological micro-tick (48 kHz stereo, 65 ms). */
export function renderTick(options: TickOptions = {}): StereoBuffer {
  const seed = options.seed ?? 505;
  const peakDbfs = options.peakDbfs ?? -3;
  const rng = new Rng(seed);

  const durationSec = 0.065;
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);

  const force = new Float64Array(totalSamples);
  const direct = new Float64Array(totalSamples);
  const t0 = Math.round(0.0025 * SAMPLE_RATE);

  // 1. Pallet-fork unlock micro-contact (0.0 ms, quiet crisp lead-in)
  const unlock = solveHuntCrossleyImpact(
    {
      massKg: 0.00018,
      stiffness: 1.9e8,
      exponent: 1.5,
      hysteresis: 0.22,
      velocity: 1.1,
      maxDurationSec: 0.0015,
    },
    SAMPLE_RATE,
  );
  addPulse(force, unlock, t0, 0.34);

  // 2. Main escapement tooth impulse (+1.25 ms — crisp primary tick)
  const tMain = t0 + Math.round(0.00125 * SAMPLE_RATE);
  const mainPulse = solveHuntCrossleyImpact(
    {
      massKg: 0.00022,
      stiffness: 2.4e8,
      exponent: 1.5,
      hysteresis: 0.24,
      velocity: 1.65,
      maxDurationSec: 0.0018,
    },
    SAMPLE_RATE,
  );
  addPulse(force, mainPulse, tMain, 1.0);

  // Tiny broadband micro-contact transient (2.2 - 15 kHz, 0.28 ms decay)
  const cHp = Biquad.highpass(2200, 0.707, SAMPLE_RATE);
  const cLp = Biquad.lowpass(15200, 0.707, SAMPLE_RATE);
  for (let j = 0; j < 72 && tMain + j < totalSamples; j++) {
    const tMs = (j / SAMPLE_RATE) * 1000;
    const env = (1 - detExp(-tMs / 0.03)) * detExp(-tMs / 0.26);
    direct[tMain + j] = direct[tMain + j]! + cLp.process(cHp.process(rng.gaussian())) * env * 0.52;
  }

  // 3. Guard-pin lock settle (+2.95 ms, very quiet tactile finish)
  const tLock = t0 + Math.round(0.00295 * SAMPLE_RATE);
  addPulse(force, unlock, tLock, 0.22);

  // 4. 22-mode miniature boxwood + brass horological resonator bank
  const modes: ModeSpec[] = [];
  const freqs = [
    1240, 1580, 1920, 2290, 2680, 3110, 3560, 4040,
    4580, 5140, 5780, 6460, 7210, 8040, 8920, 9850,
    10820, 11850, 12900, 13850, 14650, 15400,
  ];
  for (let i = 0; i < freqs.length; i++) {
    const f = freqs[i]! * rng.range(0.98, 1.02);
    const df = (f - 4400) / 2400;
    const contour = 0.42 + 0.85 * detExp(-(df * df));
    modes.push({
      freqHz: f,
      decayRate: 285 + i * 44 + rng.range(-20, 30),
      gain: contour * rng.range(0.75, 1.25),
      pan: rng.range(-0.08, 0.08),
    });
  }

  const [mL, mR] = renderModalBank(force, modes, totalSamples, SAMPLE_RATE);
  let mPk = 1e-9;
  for (let i = 0; i < totalSamples; i++) mPk = Math.max(mPk, Math.abs(mL[i]!), Math.abs(mR[i]!));

  const hp = Biquad.highpass(420, 0.707, SAMPLE_RATE);
  const dc = new DcBlocker(35, SAMPLE_RATE);
  const dry = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const mid = (0.5 * (mL[i]! + mR[i]!)) / mPk;
    dry[i] = detTanh(hp.process(dc.process(mid * 0.82 + direct[i]! * 0.55)) * 1.08) * 0.92;
  }

  const [outL, outR] = renderInStudioSpace(
    [{ signal: dry, pos: { x: 1.70, y: 1.42, z: 1.27 }, gain: 1.0 }],
    totalSamples,
    {
      ...STUDIO_CLOSE_BOOTH,
      micSpacing: 0.06,
      wallReflect: 0.25,
      wallAbsorbHz: 4600,
      lateWet: 0.032,
      rt60Low: 0.11,
      rt60High: 0.05,
      proximityDb: 0.0,
      airShelfDb: 1.5,
      preampDrive: 0.1,
    },
    SAMPLE_RATE,
  );

  fadeEdges([outL, outR], 0.2, 14);
  normalizeToPeak([outL, outR], peakDbfs);
  softLimit([outL, outR], -0.5);
  return [outL, outR];
}
