/**
 * Procedural physical model for `pop` — a warm, organic acoustic cavity/meniscus pop
 * for Elements appearing on Stage.
 *
 * Physics modeled:
 * 1. Minnaert / Helmholtz acoustic cavity pressure release: rising instantaneous frequency
 *    f(t) = f0 * (1 + gamma * t) as the aperture opens, driven by a rapid asymmetric pressure step
 * 2. Meniscus / lip separation micro-transient (~1.8 ms band-limited air snap at 1.4-6.5 kHz)
 * 3. Fast-damped warm wooden/ceramic shell body modes (780-2400 Hz) so it reads as a tactile
 *    physical object rather than a pure sine chirp
 * 4. Close-miked studio booth reflections & condenser voicing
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
import { Rng, SAMPLE_RATE, TAU, detExp, detSin, detTanh } from '../math.ts';
import { STUDIO_CLOSE_BOOTH, renderInStudioSpace } from '../space.ts';

export interface PopOptions {
  /** Deterministic variation seed (default 404). */
  seed?: number;
  /** Target peak level in dBFS (default -3). */
  peakDbfs?: number;
}

/** Generate a warm, restrained acoustic cavity pop (48 kHz stereo). */
export function renderPop(options: PopOptions = {}): StereoBuffer {
  const seed = options.seed ?? 404;
  const peakDbfs = options.peakDbfs ?? -3;
  const rng = new Rng(seed);

  const durationSec = 0.12;
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);

  const onset = Math.round(0.003 * SAMPLE_RATE);
  const dry = new Float32Array(totalSamples);

  // 1. Minnaert / Helmholtz expanding-aperture acoustic oscillator
  // Rising pitch from ~255 Hz -> ~615 Hz with smooth physical damping (never a sharp synth blip)
  const f0 = 258 * rng.range(0.985, 1.015);
  const riseRate = 48.0; // s^-1: rapid initial pitch bloom as mouth/cork opens
  const dampRate = 58.0; // s^-1: clean warm decay (~60 ms)
  let phase = 0;

  // Meniscus snap micro-impulse (soft pressure release air puff)
  const snapHp = Biquad.highpass(1100, 0.707, SAMPLE_RATE);
  const snapLp = Biquad.lowpass(5800, 0.707, SAMPLE_RATE);

  for (let i = onset; i < totalSamples; i++) {
    const t = (i - onset) / SAMPLE_RATE;
    const f = f0 * (1 + 1.38 * (1 - detExp(-t * riseRate)));
    phase += (TAU * f) / SAMPLE_RATE;
    const att = 1 - detExp(-t / 0.0018);
    const env = att * detExp(-t * dampRate);
    // Warm fundamental + tiny natural 2nd harmonic asymmetry from nonlinear orifice flow
    const cavity = (detSin(phase) + 0.14 * detSin(2 * phase + 0.35) * detExp(-t * 95)) * env;

    // Brief air-release micro-snap (first 3 ms)
    const snapEnv = (1 - detExp(-t / 0.00025)) * detExp(-t / 0.0014);
    const snap = snapLp.process(snapHp.process(rng.gaussian())) * snapEnv * 0.11;

    dry[i] = cavity + snap;
  }

  // 2. Subtle tactile wooden-rim resonance modes excited by the release impulse
  const force = new Float64Array(totalSamples);
  const pulse = solveHuntCrossleyImpact(
    {
      massKg: 0.0022,
      stiffness: 1.4e7,
      exponent: 2.0,
      hysteresis: 0.5,
      velocity: 0.85,
      maxDurationSec: 0.004,
    },
    SAMPLE_RATE,
  );
  for (let i = 0; i < pulse.length && onset + i < totalSamples; i++) {
    force[onset + i] = pulse[i]!;
  }
  const rimModes: ModeSpec[] = [
    { freqHz: 790 * rng.range(0.98, 1.02), decayRate: 165, gain: 0.35 },
    { freqHz: 1265 * rng.range(0.98, 1.02), decayRate: 220, gain: 0.32 },
    { freqHz: 1980 * rng.range(0.98, 1.02), decayRate: 280, gain: 0.22 },
    { freqHz: 2940 * rng.range(0.98, 1.02), decayRate: 360, gain: 0.12 },
  ];
  const [rimL] = renderModalBank(force, rimModes, totalSamples, SAMPLE_RATE);
  let rPk = 1e-9;
  for (let i = 0; i < totalSamples; i++) rPk = Math.max(rPk, Math.abs(rimL[i]!));

  const dc = new DcBlocker(35, SAMPLE_RATE);
  const hp = Biquad.highpass(130, 0.707, SAMPLE_RATE);
  for (let i = 0; i < totalSamples; i++) {
    const combined = dry[i]! + (rimL[i]! / rPk) * 0.14;
    dry[i] = detTanh(hp.process(dc.process(combined)) * 1.08) * 0.92;
  }

  const [outL, outR] = renderInStudioSpace(
    [{ signal: dry, pos: { x: 1.69, y: 1.46, z: 1.27 }, gain: 1.0 }],
    totalSamples,
    {
      ...STUDIO_CLOSE_BOOTH,
      micSpacing: 0.08,
      wallReflect: 0.34,
      wallAbsorbHz: 3800,
      lateWet: 0.055,
      rt60Low: 0.17,
      rt60High: 0.07,
      proximityDb: 0.8,
      airShelfDb: 0.6,
      preampDrive: 0.1,
    },
    SAMPLE_RATE,
  );

  fadeEdges([outL, outR], 0.4, 20);
  normalizeToPeak([outL, outR], peakDbfs);
  softLimit([outL, outR], -0.5);
  return [outL, outR];
}
