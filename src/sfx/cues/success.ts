/**
 * Procedural physical model for `success` (v2) — a warm, luminous two-note studio concert
 * rosewood marimba resolution (C5 -> G5) struck with medium-soft yarn mallets.
 *
 * Refinements from v1 spectral & ear critique:
 * - High-pass & exact mallet-contact filtering eliminates the fake 20-200 Hz thud blob on attack!
 * - Properly scaled 2nd arch-tuned bending mode (4.01*f0 -> ~2105 Hz on C5, ~3142 Hz on G5)
 *   and 3rd bending mode (~9.25*f0) so both bars have luminous real rosewood articulation!
 * - Balanced note-to-note decay & loudness (C5 blooms warmly, G5 arrives crisply as the hero)
 * - Wider realistic concert-studio stereo condenser placement (spaced small-diaphragm pair over
 *   the marimba rail + authentic wood-studio early reflections & warm diffuse tail)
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

export interface SuccessOptions {
  /** Deterministic variation seed (default 303). */
  seed?: number;
  /** Target peak level in dBFS (default -3). */
  peakDbfs?: number;
}

interface BarStrikeConfig {
  freqHz: number;
  barDecay: number;
  tubeDecay: number;
  velocity: number;
  malletStiffness: number;
  archRatio: number;
  /** Relative peak ratio of 4x arch-tuned bending mode to fundamental peak (e.g. 0.34). */
  archRelPeak: number;
  archDecay: number;
  /** Relative peak ratio of 3rd bending mode (~9.26x) to fundamental peak. */
  thirdRelPeak: number;
  onsetSec: number;
  level: number;
}

function peakAbs(buf: Float32Array): number {
  let pk = 1e-12;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]!);
    if (a > pk) pk = a;
  }
  return pk;
}

/** Synthesize one physical rosewood bar + brass resonator tube strike (mono pressure at 1 m). */
function synthesizeMarimbaBar(
  cfg: BarStrikeConfig,
  totalSamples: number,
  rng: Rng,
): Float32Array {
  const onsetSamples = Math.round(cfg.onsetSec * SAMPLE_RATE);
  const avail = totalSamples - onsetSamples;
  if (avail <= 0) return new Float32Array(totalSamples);

  // 1. 4x-oversampled Hunt-Crossley nonlinear yarn-mallet contact force pulse (~2.2-3.0 ms)
  const impact = solveHuntCrossleyImpact(
    {
      massKg: 0.0105,
      stiffness: cfg.malletStiffness,
      exponent: 2.32,
      hysteresis: 0.42,
      velocity: cfg.velocity,
      bodyMassKg: 0.14,
      bodyStiffness: 2.1e5,
      bodyDamping: 18,
      maxDurationSec: 0.01,
    },
    SAMPLE_RATE,
  );

  // 2. Coupled 2-DOF Bar Fundamental + Cylindrical Brass Resonator Tube
  // Weak physical acoustic coupling (0.0042) -> smooth tube bloom with ZERO tremolo beating!
  const fundamental = renderCoupledBarTube(
    impact,
    {
      barFreqHz: cfg.freqHz,
      barDecay: cfg.barDecay,
      tubeFreqHz: cfg.freqHz * rng.range(0.996, 1.003),
      tubeDecay: cfg.tubeDecay,
      coupling: 0.0042,
      tubeMix: 0.58,
      pitchDroop: 0.0018,
    },
    avail,
    SAMPLE_RATE,
  );
  // High-pass fundamental cleanly below 0.62*f0 to remove any sub-band impulse pedestal!
  const fundHp = Biquad.highpass(cfg.freqHz * 0.62, 0.707, SAMPLE_RATE);
  for (let i = 0; i < avail; i++) fundamental[i] = fundHp.process(fundamental[i]!);
  const fundScale = 1 / peakAbs(fundamental);

  // 3. Separately calibrated 2nd arch-tuned bending mode (~4.01*f0) — the hallmark of rosewood!
  // Driven by the exact Hunt-Crossley pulse so attack phase & contact rounding are physical,
  // then scaled cleanly relative to fundamental peak (matching -6 to -11 dB in 0-25 ms studio window!)
  const f0 = cfg.freqHz;
  const [archRaw] = renderModalBank(
    impact,
    [
      {
        freqHz: f0 * cfg.archRatio,
        decayRate: cfg.archDecay,
        gain: 1.0,
        phase: 0.12,
        pitchDroop: 0.0028,
      },
    ],
    avail,
    SAMPLE_RATE,
  );
  const archScale = cfg.archRelPeak / peakAbs(archRaw);

  // 4. 3rd bending mode (~9.26*f0) + subtle studio tube-coupling sideband + fast hardwood knock modes
  const [thirdRaw] = renderModalBank(
    impact,
    [
      {
        freqHz: f0 * 9.26,
        decayRate: cfg.archDecay * 2.4,
        gain: 1.0,
        phase: rng.range(0, 6.28),
      },
    ],
    avail,
    SAMPLE_RATE,
  );
  const thirdScale = cfg.thirdRelPeak / peakAbs(thirdRaw);

  // Non-tuned torsional & lateral rosewood knock modes (decay in 8-22 ms -> tactile wood hit!)
  const knockModes: ModeSpec[] = [
    // Subtle resonator-coupling shoulder beside f0 (~0.967*f0, -32 dB)
    { freqHz: f0 * 0.967, decayRate: cfg.barDecay * 1.9, gain: 0.12, phase: rng.range(0, 6.28) },
    // Fast-decaying hardwood torsional/lateral impact modes (NO fake 2*f0!)
    { freqHz: f0 * 1.66, decayRate: 110, gain: 0.32, phase: rng.range(0, 6.28) },
    { freqHz: f0 * 2.38, decayRate: 138, gain: 0.42, phase: rng.range(0, 6.28) },
    { freqHz: f0 * 3.16, decayRate: 160, gain: 0.38, phase: rng.range(0, 6.28) },
    { freqHz: f0 * 5.48, decayRate: 195, gain: 0.28, phase: rng.range(0, 6.28) },
    { freqHz: f0 * 6.82, decayRate: 235, gain: 0.18, phase: rng.range(0, 6.28) },
  ];
  const [woodKnockRaw] = renderModalBank(impact, knockModes, avail, SAMPLE_RATE);
  const woodKnockScale = 0.085 / peakAbs(woodKnockRaw);

  // 5. Delicate band-limited yarn-on-rosewood micro-contact transient (ONLY 700-4800 Hz, ZERO sub thud!)
  const yarnHp = Biquad.highpass(750, 0.707, SAMPLE_RATE);
  const yarnBp = Biquad.peaking(f0 * 3.1, 1.3, 4.5, SAMPLE_RATE);
  const yarnLp = Biquad.lowpass(5200, 0.707, SAMPLE_RATE);

  const out = new Float32Array(totalSamples);
  for (let i = 0; i < avail; i++) {
    const fImp = i < impact.length ? impact[i]! : 0;
    const tMs = (i / SAMPLE_RATE) * 1000;
    const yarnEnv = fImp * 0.85 + 0.15 * detExp(-tMs / 3.2) * (tMs < 14 ? 1 : 0);
    const yarn = yarnLp.process(yarnBp.process(yarnHp.process(rng.gaussian()))) * yarnEnv * 0.028;

    const sample =
      (fundamental[i]! * fundScale +
        archRaw[i]! * archScale +
        thirdRaw[i]! * thirdScale +
        woodKnockRaw[i]! * woodKnockScale +
        yarn) *
      cfg.level;
    out[onsetSamples + i] = sample;
  }

  return out;
}

/** Generate a physically-modeled studio concert rosewood marimba `success` cue (48 kHz stereo). */
export function renderSuccess(options: SuccessOptions = {}): StereoBuffer {
  const seed = options.seed ?? 303;
  const peakDbfs = options.peakDbfs ?? -3;
  const rng = new Rng(seed);

  const durationSec = 1.05;
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);

  // Note 1: C5 (523.25 Hz) — warm lead-in, balanced natural concert rosewood decay
  const bar1 = synthesizeMarimbaBar(
    {
      freqHz: 523.25,
      barDecay: 3.05,
      tubeDecay: 3.85,
      velocity: 0.94,
      malletStiffness: 1.95e6,
      archRatio: 4.017,
      archRelPeak: 0.31, // warm wooden 4x flash at strike (~-10 dB), fades gracefully by ~320 ms
      archDecay: 14.2,
      thirdRelPeak: 0.036,
      onsetSec: 0.004,
      level: 0.77,
    },
    totalSamples,
    rng,
  );

  // Note 2: G5 (783.99 Hz) @ +115 ms — luminous perfect-fifth arrival, clean upper rosewood bloom
  const bar2 = synthesizeMarimbaBar(
    {
      freqHz: 783.99,
      barDecay: 4.10,
      tubeDecay: 4.85,
      velocity: 1.15,
      malletStiffness: 2.65e6,
      archRatio: 4.013,
      archRelPeak: 0.28, // crisp, natural 3146 Hz rosewood 4x harmonic!
      archDecay: 16.5,
      thirdRelPeak: 0.028,
      onsetSec: 0.119,
      level: 1.0,
    },
    totalSamples,
    rng,
  );

  // Subtle frame-rail mechanical sympathy (hitting G5 gently excites C5's tube by -32 dB)
  const sympStart = Math.round(0.120 * SAMPLE_RATE);
  const sympImp = solveHuntCrossleyImpact(
    {
      massKg: 0.014,
      stiffness: 7e5,
      exponent: 2.2,
      hysteresis: 0.5,
      velocity: 0.35,
      maxDurationSec: 0.008,
    },
    SAMPLE_RATE,
  );
  const sympRing = renderCoupledBarTube(
    sympImp,
    {
      barFreqHz: 523.25,
      barDecay: 3.6,
      tubeFreqHz: 522.2,
      tubeDecay: 4.2,
      coupling: 0.018,
      tubeMix: 0.78,
    },
    totalSamples - sympStart,
    SAMPLE_RATE,
  );
  const sympHp = Biquad.highpass(260, 0.707, SAMPLE_RATE);
  for (let i = 0; i < sympRing.length; i++) sympRing[i] = sympHp.process(sympRing[i]!);
  const sPk = peakAbs(sympRing);
  const rampLen = 48; // 1 ms de-click ramp on frame sympathy onset
  for (let i = 0; i < sympRing.length; i++) {
    const r = i < rampLen ? i / rampLen : 1;
    bar1[sympStart + i] = bar1[sympStart + i]! + (sympRing[i]! / sPk) * 0.022 * r;
  }

  // Concert wood studio with spaced stereo small-diaphragm condensers (0.42 m AB/ORTF hybrid)
  // C5 placed slightly left on rail, G5 slightly right -> authentic studio stereo image & room bloom!
  const [outL, outR] = renderInStudioSpace(
    [
      {
        signal: bar1,
        pos: { x: 2.62, y: 2.66, z: 1.15 },
        gain: 1.0,
      },
      {
        signal: bar2,
        pos: { x: 3.14, y: 2.64, z: 1.15 },
        gain: 1.0,
      },
    ],
    totalSamples,
    {
      ...STUDIO_WOOD_HALL,
      micSpacing: 0.42,
      micAngleRad: (58 * Math.PI) / 180,
      cardioid: 0.55,
      wallReflect: 0.64,
      wallAbsorbHz: 3500,
      lateWet: 0.21,
      rt60Low: 0.64,
      rt60High: 0.24,
      proximityDb: 0.0,
      airShelfDb: 0.5,
      preampDrive: 0.06,
    },
    SAMPLE_RATE,
  );

  // Clean final acoustic band-shaping: steeper 4th-order high-pass @ 240 Hz removes all sub thud
  const hpL1 = Biquad.highpass(240, 0.707, SAMPLE_RATE);
  const hpR1 = Biquad.highpass(240, 0.707, SAMPLE_RATE);
  const hpL2 = Biquad.highpass(240, 0.707, SAMPLE_RATE);
  const hpR2 = Biquad.highpass(240, 0.707, SAMPLE_RATE);
  const lpL = Biquad.lowpass(12500, 0.707, SAMPLE_RATE);
  const lpR = Biquad.lowpass(12500, 0.707, SAMPLE_RATE);
  for (let i = 0; i < totalSamples; i++) {
    outL[i] = lpL.process(hpL2.process(hpL1.process(outL[i]!)));
    outR[i] = lpR.process(hpR2.process(hpR1.process(outR[i]!)));
  }

  fadeEdges([outL, outR], 1.0, 140);
  normalizeToPeak([outL, outR], peakDbfs);
  softLimit([outL, outR], -0.5);
  return [outL, outR];
}
