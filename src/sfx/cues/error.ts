/**
 * Procedural physical model for `error` — a calm, restrained muted dead-stroke rosewood
 * double-tap descending minor third (Eb4 -> C4) struck with soft felt mallets.
 *
 * Designed strictly for Mayer's Coherence Principle under -16 LUFS Kokoro narration:
 * immediately communicates "stalled / rejected / fault" via falling harmonic weight and
 * damped dead-stroke articulation, without harsh game-show buzzers or grating dissonance.
 *
 * Physics modeled:
 * 1. Heavy soft-felt mallet Hunt-Crossley nonlinear contact (wider ~4.2 ms damped force pulse)
 * 2. Dead-stroke damped rosewood bar + suppressed brass resonator tube (fast wood decay ~7.5-9.5/s,
 *    giving tactile "stopped / muted" physical finality!)
 * 3. Subtle muted wood-frame double knock + dark undercut 4x overtone flash
 * 4. Warm wood studio room stereo capture
 */

import {
  Biquad,
  renderCoupledBarTube,
  renderModalBank,
  solveHuntCrossleyImpact,
  type ModeSpec,
  type StereoBuffer,
} from '../dsp.ts';
import { fadeEdges, normalizeToPeak, softLimit } from '../loudness.ts';
import { Rng, SAMPLE_RATE, detExp } from '../math.ts';
import { STUDIO_WOOD_HALL, renderInStudioSpace } from '../space.ts';

export interface ErrorOptions {
  /** Deterministic variation seed (default 606). */
  seed?: number;
  /** Target peak level in dBFS (default -3). */
  peakDbfs?: number;
}

function peakAbs(buf: Float32Array): number {
  let pk = 1e-12;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]!);
    if (a > pk) pk = a;
  }
  return pk;
}

function synthesizeDeadStrokeBar(
  freqHz: number,
  onsetSec: number,
  barDecay: number,
  level: number,
  totalSamples: number,
  rng: Rng,
): Float32Array {
  const onset = Math.round(onsetSec * SAMPLE_RATE);
  const avail = totalSamples - onset;
  if (avail <= 0) return new Float32Array(totalSamples);

  // Soft heavy felt mallet -> wider, warmer ~4.0 ms asymmetric force pulse
  const impact = solveHuntCrossleyImpact(
    {
      massKg: 0.017,
      stiffness: 6.5e5,
      exponent: 2.55,
      hysteresis: 0.58,
      velocity: 0.85,
      bodyMassKg: 0.16,
      bodyStiffness: 1.5e5,
      bodyDamping: 26,
      maxDurationSec: 0.014,
    },
    SAMPLE_RATE,
  );

  // Dead-stroke damped fundamental + slightly detuned muffled tube
  const fund = renderCoupledBarTube(
    impact,
    {
      barFreqHz: freqHz,
      barDecay,
      tubeFreqHz: freqHz * 0.992,
      tubeDecay: barDecay * 1.15,
      coupling: 0.0038,
      tubeMix: 0.52,
      pitchDroop: 0.0014,
    },
    avail,
    SAMPLE_RATE,
  );
  const fHp = Biquad.highpass(freqHz * 0.58, 0.707, SAMPLE_RATE);
  for (let i = 0; i < avail; i++) fund[i] = fHp.process(fund[i]!);
  const fScale = 1 / peakAbs(fund);

  // Muted dark 4x arch mode + heavy dead-stroke hardwood knock (slight downward pitch feel)
  const [archRaw] = renderModalBank(
    impact,
    [{ freqHz: freqHz * 3.98, decayRate: 28, gain: 1.0 }],
    avail,
    SAMPLE_RATE,
  );
  const archScale = 0.15 / peakAbs(archRaw);

  const knockModes: ModeSpec[] = [
    { freqHz: freqHz * 1.58, decayRate: 95, gain: 0.48 },
    { freqHz: freqHz * 2.26, decayRate: 125, gain: 0.52 },
    { freqHz: freqHz * 3.05, decayRate: 155, gain: 0.36 },
    { freqHz: freqHz * 4.85, decayRate: 195, gain: 0.18 },
  ];
  const [knockRaw] = renderModalBank(impact, knockModes, avail, SAMPLE_RATE);
  const knockScale = 0.13 / peakAbs(knockRaw);

  // Soft felt contact thud (band-limited 450 - 2400 Hz, zero sub boom)
  const feltHp = Biquad.highpass(450, 0.707, SAMPLE_RATE);
  const feltLp = Biquad.lowpass(2400, 0.707, SAMPLE_RATE);

  const out = new Float32Array(totalSamples);
  for (let i = 0; i < avail; i++) {
    const fImp = i < impact.length ? impact[i]! : 0;
    const tMs = (i / SAMPLE_RATE) * 1000;
    const env = fImp * 0.8 + 0.2 * detExp(-tMs / 4.2) * (tMs < 18 ? 1 : 0);
    const felt = feltLp.process(feltHp.process(rng.gaussian())) * env * 0.036;
    out[onset + i] =
      (fund[i]! * fScale + archRaw[i]! * archScale + knockRaw[i]! * knockScale + felt) * level;
  }
  return out;
}

/** Generate a restrained dead-stroke wooden `error` cue (48 kHz stereo, 0.68 s). */
export function renderError(options: ErrorOptions = {}): StereoBuffer {
  const seed = options.seed ?? 606;
  const peakDbfs = options.peakDbfs ?? -3;
  const rng = new Rng(seed);

  const durationSec = 0.68;
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);

  // Eb4 (311.13 Hz) -> C4 (261.63 Hz) @ +138 ms: calm, unmistakable descending dead-stroke stop
  const bar1 = synthesizeDeadStrokeBar(311.13, 0.004, 8.8, 0.84, totalSamples, rng);
  const bar2 = synthesizeDeadStrokeBar(261.63, 0.142, 6.8, 1.0, totalSamples, rng);

  const [outL, outR] = renderInStudioSpace(
    [
      { signal: bar1, pos: { x: 3.02, y: 2.62, z: 1.15 }, gain: 1.0 },
      { signal: bar2, pos: { x: 2.72, y: 2.64, z: 1.15 }, gain: 1.0 },
    ],
    totalSamples,
    {
      ...STUDIO_WOOD_HALL,
      micSpacing: 0.34,
      wallReflect: 0.52,
      wallAbsorbHz: 2900,
      lateWet: 0.14,
      rt60Low: 0.44,
      rt60High: 0.17,
      proximityDb: 0.3,
      airShelfDb: 0.0,
      preampDrive: 0.08,
    },
    SAMPLE_RATE,
  );

  // Clean high-pass @ 140 Hz (keeps Kokoro's 200 Hz fundamental clear!) & warm top roll-off
  const hpL = Biquad.highpass(140, 0.707, SAMPLE_RATE);
  const hpR = Biquad.highpass(140, 0.707, SAMPLE_RATE);
  const lpL = Biquad.lowpass(9500, 0.707, SAMPLE_RATE);
  const lpR = Biquad.lowpass(9500, 0.707, SAMPLE_RATE);
  for (let i = 0; i < totalSamples; i++) {
    outL[i] = lpL.process(hpL.process(outL[i]!));
    outR[i] = lpR.process(hpR.process(outR[i]!));
  }

  fadeEdges([outL, outR], 1.2, 90);
  normalizeToPeak([outL, outR], peakDbfs);
  softLimit([outL, outR], -0.5);
  return [outL, outR];
}
