/**
 * Physical-modeling DSP building blocks:
 * - Zero-Delay Feedback (ZDF / Cytomic) State-Variable Filter (artifact-free modulation)
 * - Exact TDF-II Biquad EQ & Resonators
 * - 4x oversampled Hunt-Crossley nonlinear Hertzian impact force solver
 * - Coupled 2-DOF Bar + Helmholtz Resonator Tube ODE solver
 * - Multi-mode elastodynamic modal resonator bank with nonlinear pitch droop
 * - Cubic-Hermite fractional delay line (true physical Doppler & early reflections)
 * - Schroeder allpass micro-diffuser
 */

import {
  SAMPLE_RATE,
  TAU,
  PI,
  clamp,
  detCos,
  detExp,
  detPow,
  detSin,
  detTan,
} from './math.ts';

export type StereoBuffer = readonly [Float32Array, Float32Array];

/** Allocate a zeroed stereo buffer of `samples` frames. */
export function makeStereo(samples: number): [Float32Array, Float32Array] {
  return [new Float32Array(samples), new Float32Array(samples)];
}

/**
 * Cytomic / Andrew Simper Zero-Delay Feedback (trapezoidal) State-Variable Filter.
 * Remains strictly stable and click-free even under sample-rate cutoff & Q sweeps.
 */
export class SvfFilter {
  private ic1eq = 0;
  private ic2eq = 0;
  private g = 0;
  private k = 1;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;

  constructor(cutoffHz = 1000, q = 0.7071, sr = SAMPLE_RATE) {
    this.set(cutoffHz, q, sr);
  }

  set(cutoffHz: number, q: number, sr = SAMPLE_RATE): void {
    const fc = clamp(cutoffHz, 8, sr * 0.46);
    const qq = Math.max(0.1, q);
    this.g = detTan((PI * fc) / sr);
    this.k = 1 / qq;
    this.a1 = 1 / (1 + this.g * (this.g + this.k));
    this.a2 = this.g * this.a1;
    this.a3 = this.g * this.a2;
  }

  reset(): void {
    this.ic1eq = 0;
    this.ic2eq = 0;
  }

  /** Tick and return `{ lp, bp, hp, notch }`; `bp` has unit peak gain when scaled by `k`. */
  step(v0: number): { lp: number; bp: number; hp: number; notch: number; bpNorm: number } {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    const lp = v2;
    const bp = v1;
    const hp = v0 - this.k * v1 - v2;
    const notch = v0 - this.k * v1;
    return { lp, bp, hp, notch, bpNorm: bp * this.k };
  }

  lowpass(x: number): number {
    return this.step(x).lp;
  }

  highpass(x: number): number {
    return this.step(x).hp;
  }

  /** Constant-0 dB-peak bandpass output (ideal for aeroacoustic formants). */
  bandpass(x: number): number {
    return this.step(x).bpNorm;
  }
}

/** Transposed Direct Form II Biquad filter for fixed studio EQ & resonators. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private s1 = 0;
  private s2 = 0;

  setCoeffs(b0: number, b1: number, b2: number, a1: number, a2: number): this {
    this.b0 = b0;
    this.b1 = b1;
    this.b2 = b2;
    this.a1 = a1;
    this.a2 = a2;
    return this;
  }

  reset(): void {
    this.s1 = 0;
    this.s2 = 0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.s1;
    this.s1 = this.b1 * x - this.a1 * y + this.s2;
    this.s2 = this.b2 * x - this.a2 * y;
    return y;
  }

  static lowpass(freqHz: number, q = 0.7071, sr = SAMPLE_RATE): Biquad {
    const w0 = (TAU * clamp(freqHz, 10, sr * 0.47)) / sr;
    const cw = detCos(w0);
    const alpha = detSin(w0) / (2 * q);
    const a0 = 1 + alpha;
    return new Biquad().setCoeffs(
      ((1 - cw) * 0.5) / a0,
      (1 - cw) / a0,
      ((1 - cw) * 0.5) / a0,
      (-2 * cw) / a0,
      (1 - alpha) / a0,
    );
  }

  static highpass(freqHz: number, q = 0.7071, sr = SAMPLE_RATE): Biquad {
    const w0 = (TAU * clamp(freqHz, 10, sr * 0.47)) / sr;
    const cw = detCos(w0);
    const alpha = detSin(w0) / (2 * q);
    const a0 = 1 + alpha;
    return new Biquad().setCoeffs(
      ((1 + cw) * 0.5) / a0,
      -(1 + cw) / a0,
      ((1 + cw) * 0.5) / a0,
      (-2 * cw) / a0,
      (1 - alpha) / a0,
    );
  }

  static peaking(freqHz: number, q: number, gainDb: number, sr = SAMPLE_RATE): Biquad {
    const A = detPow(10, gainDb / 40);
    const w0 = (TAU * clamp(freqHz, 10, sr * 0.47)) / sr;
    const cw = detCos(w0);
    const alpha = detSin(w0) / (2 * q);
    const a0 = 1 + alpha / A;
    return new Biquad().setCoeffs(
      (1 + alpha * A) / a0,
      (-2 * cw) / a0,
      (1 - alpha * A) / a0,
      (-2 * cw) / a0,
      (1 - alpha / A) / a0,
    );
  }

  static lowShelf(freqHz: number, gainDb: number, slope = 1, sr = SAMPLE_RATE): Biquad {
    const A = detPow(10, gainDb / 40);
    const w0 = (TAU * clamp(freqHz, 10, sr * 0.47)) / sr;
    const cw = detCos(w0);
    const sw = detSin(w0);
    const alpha = (sw / 2) * Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
    const twoSqrtA = 2 * Math.sqrt(A) * alpha;
    const a0 = A + 1 + (A - 1) * cw + twoSqrtA;
    return new Biquad().setCoeffs(
      (A * (A + 1 - (A - 1) * cw + twoSqrtA)) / a0,
      (2 * A * (A - 1 - (A + 1) * cw)) / a0,
      (A * (A + 1 - (A - 1) * cw - twoSqrtA)) / a0,
      (-2 * (A - 1 + (A + 1) * cw)) / a0,
      (A + 1 + (A - 1) * cw - twoSqrtA) / a0,
    );
  }

  static highShelf(freqHz: number, gainDb: number, slope = 1, sr = SAMPLE_RATE): Biquad {
    const A = detPow(10, gainDb / 40);
    const w0 = (TAU * clamp(freqHz, 10, sr * 0.47)) / sr;
    const cw = detCos(w0);
    const sw = detSin(w0);
    const alpha = (sw / 2) * Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
    const twoSqrtA = 2 * Math.sqrt(A) * alpha;
    const a0 = A + 1 - (A - 1) * cw + twoSqrtA;
    return new Biquad().setCoeffs(
      (A * (A + 1 + (A - 1) * cw + twoSqrtA)) / a0,
      (-2 * A * (A - 1 + (A + 1) * cw)) / a0,
      (A * (A + 1 + (A - 1) * cw - twoSqrtA)) / a0,
      (2 * (A - 1 - (A + 1) * cw)) / a0,
      (A + 1 - (A - 1) * cw - twoSqrtA) / a0,
    );
  }
}

/** One-pole low-pass smoother/absorber. */
export class OnePole {
  private y = 0;
  private a = 0;

  constructor(cutoffHz: number, sr = SAMPLE_RATE) {
    this.set(cutoffHz, sr);
  }

  set(cutoffHz: number, sr = SAMPLE_RATE): void {
    const fc = clamp(cutoffHz, 1, sr * 0.49);
    this.a = 1 - detExp((-TAU * fc) / sr);
  }

  reset(val = 0): void {
    this.y = val;
  }

  process(x: number): number {
    this.y += this.a * (x - this.y);
    return this.y;
  }
}

/** DC blocking high-pass filter (~12 Hz at 48 kHz). */
export class DcBlocker {
  private x1 = 0;
  private y1 = 0;
  private readonly r: number;

  constructor(cutoffHz = 12, sr = SAMPLE_RATE) {
    this.r = detExp((-TAU * cutoffHz) / sr);
  }

  process(x: number): number {
    const y = x - this.x1 + this.r * this.y1;
    this.x1 = x;
    this.y1 = y;
    return y;
  }
}

/**
 * 4-point Catmull-Rom cubic Hermite interpolated fractional delay line.
 * Essential for smooth physical Doppler shifts and fractional-sample early reflections.
 */
export class FractionalDelay {
  private readonly buf: Float64Array;
  private readonly mask: number;
  private writeIdx = 0;

  constructor(maxSamples: number) {
    let size = 16;
    while (size < maxSamples + 8) size <<= 1;
    this.buf = new Float64Array(size);
    this.mask = size - 1;
  }

  push(x: number): void {
    this.buf[this.writeIdx] = x;
    this.writeIdx = (this.writeIdx + 1) & this.mask;
  }

  /** Read `delaySamples` ago (supports fractional values >= 1). */
  read(delaySamples: number): number {
    const d = Math.max(1, delaySamples);
    const iDelay = Math.floor(d);
    const frac = d - iDelay;
    const base = this.writeIdx - 1 - iDelay;
    const ym1 = this.buf[(base + 1) & this.mask]!;
    const y0 = this.buf[base & this.mask]!;
    const y1 = this.buf[(base - 1) & this.mask]!;
    const y2 = this.buf[(base - 2) & this.mask]!;
    // Catmull-Rom cubic interpolation
    const c0 = y0;
    const c1 = 0.5 * (y1 - ym1);
    const c2 = ym1 - 2.5 * y0 + 2 * y1 - 0.5 * y2;
    const c3 = 0.5 * (y2 - ym1) + 1.5 * (y0 - y1);
    return ((c3 * frac + c2) * frac + c1) * frac + c0;
  }
}

/** Schroeder allpass diffuser for micro-dispersion. */
export class AllpassDiffuser {
  private readonly buf: Float64Array;
  private idx = 0;
  private readonly g: number;

  constructor(delaySamples: number, g: number) {
    this.buf = new Float64Array(Math.max(1, Math.round(delaySamples)));
    this.g = clamp(g, -0.85, 0.85);
  }

  process(x: number): number {
    const d = this.buf[this.idx]!;
    const v = x + this.g * d;
    this.buf[this.idx] = v;
    this.idx = (this.idx + 1) % this.buf.length;
    return d - this.g * v;
  }
}

export interface HuntCrossleyParams {
  /** Mallet / striker effective mass (kg). E.g. 0.012 kg for yarn marimba mallet, 0.0015 kg for switch pawl. */
  massKg: number;
  /** Nonlinear contact stiffness K in F = K * delta^p * (1 + alpha * v_rel). */
  stiffness: number;
  /** Hertz contact exponent p (1.5 for sphere, 2.0-2.8 for yarn/felt wound mallet). */
  exponent: number;
  /** Hysteresis damping factor alpha (s/m) — makes impact force asymmetric (faster rise, rounder release). */
  hysteresis: number;
  /** Initial impact velocity (m/s). */
  velocity: number;
  /** Target body compliance/admittance (gives natural velocity-dependent contact width & optional double-tap). */
  bodyStiffness?: number;
  bodyMassKg?: number;
  bodyDamping?: number;
  /** Maximum contact window to simulate (seconds). */
  maxDurationSec?: number;
}

/**
 * 4x-oversampled (192 kHz) Hunt-Crossley nonlinear contact force solver.
 * Integrates striker + compliant target bar/body ODE via RK4 and downsamples
 * the resulting contact force pulse `F(t)` cleanly to 48 kHz (peak-normalized to 1.0).
 *
 * Physical consequence: softer/heavier mallets automatically produce wider, asymmetric
 * force pulses that naturally low-pass upper bar modes with exact physical phase!
 */
export function solveHuntCrossleyImpact(params: HuntCrossleyParams, sr = SAMPLE_RATE): Float64Array {
  const os = 4;
  const dt = 1 / (sr * os);
  const maxSec = params.maxDurationSec ?? 0.025;
  const outLen = Math.ceil(maxSec * sr);
  const force = new Float64Array(outLen);

  const m = params.massKg;
  const K = params.stiffness;
  const p = params.exponent;
  const alpha = params.hysteresis;
  const mb = params.bodyMassKg ?? m * 8;
  const kb = params.bodyStiffness ?? 0;
  const cb = params.bodyDamping ?? 0;

  let xm = 0; // mallet displacement (toward body)
  let vm = params.velocity;
  let xb = 0; // body local displacement
  let vb = 0;

  const evalForce = (xm_: number, vm_: number, xb_: number, vb_: number): number => {
    const delta = xm_ - xb_;
    if (delta <= 0) return 0;
    const ddot = vm_ - vb_;
    const f = K * detPow(delta, p) * (1 + alpha * ddot);
    return f > 0 ? f : 0;
  };

  let maxF = 0;
  let separatedSamples = 0;
  let actualEnd = outLen;

  for (let n = 0; n < outLen; n++) {
    let acc = 0;
    for (let s = 0; s < os; s++) {
      // Symplectic Velocity-Verlet / midpoint sub-step (energy-stable for stiff nonlinear contacts)
      const f0 = evalForce(xm, vm, xb, vb);
      const am0 = -f0 / m;
      const ab0 = (f0 - kb * xb - cb * vb) / mb;

      const xmHalf = xm + 0.5 * dt * vm;
      const vmHalf = vm + 0.5 * dt * am0;
      const xbHalf = xb + 0.5 * dt * vb;
      const vbHalf = vb + 0.5 * dt * ab0;

      const f1 = evalForce(xmHalf, vmHalf, xbHalf, vbHalf);
      const am1 = -f1 / m;
      const ab1 = (f1 - kb * xbHalf - cb * vbHalf) / mb;

      xm += dt * vmHalf;
      vm += dt * am1;
      xb += dt * vbHalf;
      vb += dt * ab1;

      acc += f1;
      if (f1 > 0) separatedSamples = 0;
      else if (maxF > 0) separatedSamples++;
    }
    const fAvg = acc / os;
    force[n] = fAvg;
    if (fAvg > maxF) maxF = fAvg;
    if (separatedSamples > os * 12 && n > 16) {
      actualEnd = n + 1;
      break;
    }
  }

  const trimmed = force.subarray(0, actualEnd);
  if (maxF > 0) {
    for (let i = 0; i < trimmed.length; i++) trimmed[i] = trimmed[i]! / maxF;
  }
  return trimmed;
}

export interface ModeSpec {
  /** Mode resting frequency (Hz). */
  freqHz: number;
  /** Exponential amplitude decay rate (1/s), where T60 = 6.9078 / decayRate. */
  decayRate: number;
  /** Relative coupling / radiation weight of this mode. */
  gain: number;
  /** Optional initial phase offset in radians (default 0). */
  phase?: number;
  /** Optional von Karman nonlinear pitch lift ratio on peak energy (e.g. 0.003 = +5 cents at attack). */
  pitchDroop?: number;
  /** Stereo pan in [-1, 1] for mode-dependent acoustic radiation pattern. */
  pan?: number;
}

/**
 * Physical elastodynamic modal resonator bank driven by a time-domain excitation force F[n].
 * Uses 2x-oversampled velocity-Verlet integration of the true 2nd-order modal ODE:
 *   x'' + 2*d*x' + w0(t)^2 * x = F(t)
 * Radiated acoustic pressure is proportional to modal velocity v = x' (which has an exact
 * physical zero at DC — eliminating unipolar force pedestals on struck bars and switches!),
 * with optional von Karman amplitude-dependent pitch droop.
 */
export function renderModalBank(
  force: Float64Array,
  modes: readonly ModeSpec[],
  totalSamples: number,
  sr = SAMPLE_RATE,
): [Float32Array, Float32Array] {
  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);
  const os = 2;
  const dt = 1 / (sr * os);

  for (const mode of modes) {
    if (mode.freqHz >= sr * 0.45 || mode.freqHz <= 10 || Math.abs(mode.gain) < 1e-9) continue;
    const w0 = TAU * mode.freqHz;
    const twoD = 2 * mode.decayRate;
    const droop = mode.pitchDroop ?? 0;
    const pan = clamp(mode.pan ?? 0, -1, 1);
    const gL = detCos((pan + 1) * (PI / 4)) * mode.gain;
    const gR = detSin((pan + 1) * (PI / 4)) * mode.gain;
    // Scale excitation so modal velocity peak is well-conditioned across frequencies
    const fScale = w0 * 0.05;

    let x = 0;
    let v = 0;
    let env = 0;
    const envDecay = detExp(-45 * dt);

    if (droop === 0) {
      const w2 = w0 * w0;
      for (let i = 0; i < totalSamples; i++) {
        const f0 = i < force.length ? force[i]! * fScale : 0;
        const f1 = i + 1 < force.length ? force[i + 1]! * fScale : 0;
        let vOut = 0;
        for (let s = 0; s < os; s++) {
          const f = s === 0 ? f0 : 0.5 * (f0 + f1);
          const a = f - twoD * v - w2 * x;
          v += a * dt;
          x += v * dt;
          vOut += v;
        }
        const y = (vOut / os) / w0;
        outL[i] = outL[i]! + y * gL;
        outR[i] = outR[i]! + y * gR;
      }
    } else {
      let refAmp = 1e-6;
      for (let i = 0; i < totalSamples; i++) {
        const f0 = i < force.length ? force[i]! * fScale : 0;
        const f1 = i + 1 < force.length ? force[i + 1]! * fScale : 0;
        let vOut = 0;
        for (let s = 0; s < os; s++) {
          const f = s === 0 ? f0 : 0.5 * (f0 + f1);
          const mag = Math.abs(x);
          if (mag > refAmp) refAmp = mag;
          env = mag > env ? mag : env * envDecay + mag * (1 - envDecay);
          const w = w0 * (1 + droop * Math.min(1, (env / refAmp) * 0.85));
          const a = f - twoD * v - w * w * x;
          v += a * dt;
          x += v * dt;
          vOut += v;
        }
        const y = (vOut / os) / w0;
        outL[i] = outL[i]! + y * gL;
        outR[i] = outR[i]! + y * gR;
      }
    }
  }
  return [outL, outR];
}

export interface CoupledBarTubeParams {
  /** Bar fundamental frequency (Hz). */
  barFreqHz: number;
  /** Bar intrinsic damping rate (1/s). */
  barDecay: number;
  /** Resonator tube tuning frequency (Hz), typically within 0.5-2% of barFreqHz. */
  tubeFreqHz: number;
  /** Resonator tube damping rate (1/s) — controls air-column ring & attack bloom. */
  tubeDecay: number;
  /** Acoustic coupling strength between bar and air column (dimensionless, e.g. 0.015 - 0.045). */
  coupling: number;
  /** Mix ratio of tube mouth radiation vs direct bar radiation (0..1, e.g. 0.65). */
  tubeMix: number;
  /** Nonlinear pitch droop on bar fundamental during initial high amplitude (e.g. 0.0025). */
  pitchDroop?: number;
}

/**
 * 2-DOF Coupled Bar + Cylindrical Helmholtz Resonator Tube physical solver.
 *
 * Solves the coupled differential equations (at 2x oversampling via velocity-Verlet):
 *   x_b'' + 2*d_b*x_b' + w_b(t)^2 * x_b = F(t) + c_k * w_b * w_t * x_t
 *   x_t'' + 2*d_t*x_t' + w_t^2    * x_t =        c_k * w_b * w_t * x_b
 *
 * Physically produces:
 * 1) Authentic 4-10 ms acoustic bloom as the brass tube fills with air pressure
 * 2) Subtle dual-pole impedance shoulder right beside f0 (observed in VSCO2 concert marimba!)
 * 3) Organic non-exponential envelope interaction between bar and resonator tube.
 */
export function renderCoupledBarTube(
  force: Float64Array,
  params: CoupledBarTubeParams,
  totalSamples: number,
  sr = SAMPLE_RATE,
): Float32Array {
  const out = new Float32Array(totalSamples);
  const os = 2;
  const dt = 1 / (sr * os);

  const wb0 = TAU * params.barFreqHz;
  const wt = TAU * params.tubeFreqHz;
  const wt2 = wt * wt;
  const db = 2 * params.barDecay;
  const dtube = 2 * params.tubeDecay;
  const ck = params.coupling * wb0 * wt;
  const droop = params.pitchDroop ?? 0;

  let xb = 0;
  let vb = 0;
  let xt = 0;
  let vt = 0;
  let peakRef = 1e-6;

  // Normalize excitation so output magnitude is independent of frequency
  const forceScale = wb0 * wb0 * 0.025;

  for (let n = 0; n < totalSamples; n++) {
    const f0 = n < force.length ? force[n]! * forceScale : 0;
    const f1 = n + 1 < force.length ? force[n + 1]! * forceScale : 0;
    let ySample = 0;

    for (let s = 0; s < os; s++) {
      const f = s === 0 ? f0 : 0.5 * (f0 + f1);
      const disp = Math.abs(xb);
      if (disp > peakRef) peakRef = disp;
      const wb = droop > 0 ? wb0 * (1 + droop * Math.min(1, (disp / peakRef) * 0.8)) : wb0;
      const wb2 = wb * wb;

      const ab = f - db * vb - wb2 * xb + ck * xt;
      const at = -dtube * vt - wt2 * xt + ck * xb;

      vb += ab * dt;
      xb += vb * dt;
      vt += at * dt;
      xt += vt * dt;

      // Acoustic radiation: proportional to velocity (bar dipole + tube monopole mouth)
      ySample += (1 - params.tubeMix) * (vb / wb0) + params.tubeMix * (vt / wt);
    }
    out[n] = ySample / os;
  }

  return out;
}
