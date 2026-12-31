/**
 * Procedural physical model for `switch` (v2) — a crisp, tactile precision mechanical
 * selector/toggle switch modeled after close-miked studio condenser acoustics.
 *
 * Physics modeled:
 * 1. Brief pre-travel cam-lobe friction micro-asperities (~2.5 ms before snap)
 * 2. Asymmetric over-center leaf-spring snap & hard-stop impact (4x-oversampled Hunt-Crossley
 *    contact pulse + high-frequency broadband contact-asperity scatter up to 15 kHz)
 * 3. Physical spring rebound micro-bounce (+1.8 ms) and damped detent pawl seat (+5.4 ms)
 * 4. 36-mode elastodynamic assembly tuned from real mechanical chassis acoustics:
 *    - Tight damped wooden/anodized mounting body (680-1350 Hz, decaying cleanly by ~40 ms)
 *    - Dense non-tonal switch housing & internal cavity modes (1550-5400 Hz, peak snap ~3.4 kHz)
 *    - Rapidly damped brass leaf-spring & contact pin modes (5800-14500 Hz, gone in < 8 ms)
 *    - Ultra-brief (< 10 ms) mechanical mounting impulse (zero hollow low-mid boom!)
 * 5. Close-miked studio booth with subtle desk reflection & condenser capsule voicing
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

export interface SwitchOptions {
  /** Deterministic variation seed (default 101). */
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

/** Generate a crisp, tactile precision mechanical switch actuation (48 kHz stereo). */
export function renderSwitch(options: SwitchOptions = {}): StereoBuffer {
  const seed = options.seed ?? 101;
  const peakDbfs = options.peakDbfs ?? -3;
  const rng = new Rng(seed);

  const durationSec = 0.14;
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);

  const forceMain = new Float64Array(totalSamples);
  const contactDirect = new Float64Array(totalSamples);

  // 1. Pre-travel cam-lobe friction micro-asperities (2.6 ms lead-in before main snap)
  const snapSample = Math.round(0.0085 * SAMPLE_RATE);
  const scrapeBp = Biquad.peaking(4600, 1.5, 4.5, SAMPLE_RATE);
  const scrapeHp = Biquad.highpass(1800, 0.707, SAMPLE_RATE);
  for (let k = 0; k < 7; k++) {
    const t = snapSample - Math.round((0.0028 - k * 0.00037 + rng.range(-0.00006, 0.00006)) * SAMPLE_RATE);
    if (t < 0) continue;
    const amp = 0.024 * detExp(-((6 - k) * 0.22)) * rng.range(0.7, 1.3);
    for (let j = 0; j < 22 && t + j < totalSamples; j++) {
      const env = detExp(-j / 4.2);
      const grain = scrapeBp.process(scrapeHp.process(rng.gaussian())) * env * amp;
      forceMain[t + j] = forceMain[t + j]! + grain * 0.6;
      contactDirect[t + j] = contactDirect[t + j]! + grain * 0.55;
    }
  }

  // 2. Primary over-center leaf-spring snap impact (stiff brass-on-acetal Hunt-Crossley pulse)
  const snapForce = solveHuntCrossleyImpact(
    {
      massKg: 0.00052,
      stiffness: 1.45e8,
      exponent: 1.52,
      hysteresis: 0.25,
      velocity: 1.7,
      bodyMassKg: 0.01,
      bodyStiffness: 6.2e5,
      bodyDamping: 28,
      maxDurationSec: 0.003,
    },
    SAMPLE_RATE,
  );
  addPulse(forceMain, snapForce, snapSample, 1.0);

  // High-resolution micro-asperity contact scatter (non-tonal crisp studio snap 1.4 - 16 kHz)
  const clickHp = Biquad.highpass(1100, 0.65, SAMPLE_RATE);
  const clickFocus = Biquad.peaking(3600, 0.9, 4.5, SAMPLE_RATE);
  const clickLp = Biquad.lowpass(15800, 0.68, SAMPLE_RATE);
  for (let j = 0; j < 140 && snapSample + j < totalSamples; j++) {
    const tMs = (j / SAMPLE_RATE) * 1000;
    // Ultra-crisp 0.05 ms rise, dual-slope decay (0.38 ms contact + 1.6 ms micro-ring scatter)
    const env = (1 - detExp(-tMs / 0.045)) * (0.78 * detExp(-tMs / 0.36) + 0.22 * detExp(-tMs / 1.8));
    const n = clickLp.process(clickFocus.process(clickHp.process(rng.gaussian())));
    // Tiny phase-coherent bipolar micro-transient at contact instant (0.12 ms)
    const imp = j < 5 ? (j < 2 ? 0.55 : -0.32) : 0;
    const sample = (n * 0.92 + imp) * env;
    contactDirect[snapSample + j] = contactDirect[snapSample + j]! + sample * 0.72;
    forceMain[snapSample + j] = forceMain[snapSample + j]! + sample * 0.35;
  }

  // 3. Spring micro-rebound (+1.85 ms after snap)
  const bounceSample = snapSample + Math.round(0.00185 * SAMPLE_RATE);
  const bounceForce = solveHuntCrossleyImpact(
    {
      massKg: 0.00052,
      stiffness: 9.8e7,
      exponent: 1.6,
      hysteresis: 0.36,
      velocity: 0.78,
      maxDurationSec: 0.0025,
    },
    SAMPLE_RATE,
  );
  addPulse(forceMain, bounceForce, bounceSample, 0.32);
  for (let j = 0; j < 72 && bounceSample + j < totalSamples; j++) {
    const tMs = (j / SAMPLE_RATE) * 1000;
    const env = detExp(-tMs / 0.34);
    const n = clickLp.process(clickFocus.process(clickHp.process(rng.gaussian())));
    contactDirect[bounceSample + j] = contactDirect[bounceSample + j]! + n * env * 0.24;
  }

  // 4. Detent ball/pawl final seat (+5.6 ms — darker, brief tactile confirmation)
  const seatSample = snapSample + Math.round(0.0056 * SAMPLE_RATE);
  const seatForce = solveHuntCrossleyImpact(
    {
      massKg: 0.0011,
      stiffness: 3.4e7,
      exponent: 1.75,
      hysteresis: 0.48,
      velocity: 0.52,
      maxDurationSec: 0.0035,
    },
    SAMPLE_RATE,
  );
  addPulse(forceMain, seatForce, seatSample, 0.22);

  // 5. 36-mode physical assembly (NO hollow 250-500 Hz boom!)
  const modes: ModeSpec[] = [];

  // (a) Brief damped panel impulse modes (220 - 540 Hz) — ultra-fast decay (< 12 ms), zero hollow ring!
  const subFreqs = [225, 345, 485];
  for (let i = 0; i < subFreqs.length; i++) {
    modes.push({
      freqHz: subFreqs[i]! * rng.range(0.98, 1.02),
      decayRate: 220 + i * 35,
      gain: 0.018 * rng.range(0.85, 1.15),
      phase: rng.range(0, 6.28),
      pan: rng.range(-0.08, 0.08),
    });
  }

  // (b) Warm wooden/polymer mounting chassis body (700 - 1340 Hz) — clean 20-35 ms studio body
  const bodyFreqs = [705, 762, 828, 898, 976, 1068, 1172, 1288];
  const bodyWeights = [0.62, 0.84, 0.96, 1.0, 0.88, 0.72, 0.58, 0.45];
  for (let i = 0; i < bodyFreqs.length; i++) {
    modes.push({
      freqHz: bodyFreqs[i]! * rng.range(0.985, 1.015),
      decayRate: 122 + i * 18 + rng.range(-8, 10),
      gain: bodyWeights[i]! * 1.15 * rng.range(0.88, 1.12),
      pitchDroop: 0.0014,
      pan: rng.range(-0.07, 0.07),
    });
  }

  // (c) Dense switch housing & cavity modes (1520 - 5400 Hz) — focused mechanical snap ~2.8-4.6 kHz
  const housingFreqs = [
    1540, 1745, 1980, 2230, 2490, 2760, 3040, 3310,
    3590, 3860, 4140, 4430, 4750, 5120,
  ];
  for (let i = 0; i < housingFreqs.length; i++) {
    const f = housingFreqs[i]! * rng.range(0.98, 1.02);
    const df = (f - 3750) / 1350;
    const contour = 0.55 + 0.88 * detExp(-(df * df));
    modes.push({
      freqHz: f,
      decayRate: 225 + i * 28 + rng.range(-18, 22),
      gain: contour * 1.45 * rng.range(0.78, 1.22),
      pitchDroop: 0.0022,
      pan: rng.range(-0.09, 0.09),
    });
  }

  // (d) Brass leaf-spring & contact pin modes (5700 - 14400 Hz) — ultra-fast precision click air
  const springFreqs = [5780, 6340, 6980, 7640, 8390, 9180, 10050, 10980, 11920, 12950, 13980, 14900];
  for (let i = 0; i < springFreqs.length; i++) {
    const f = springFreqs[i]! * rng.range(0.975, 1.025);
    const rolloff = detExp(-(f - 5600) / 6200);
    modes.push({
      freqHz: f,
      decayRate: 460 + i * 68 + rng.range(-30, 40),
      gain: rolloff * 1.35 * rng.range(0.75, 1.25),
      pan: rng.range(-0.1, 0.1),
    });
  }

  const [modalL, modalR] = renderModalBank(forceMain, modes, totalSamples, SAMPLE_RATE);

  // Normalize modal energy cleanly to sit seamlessly alongside micro-asperity contact scatter
  let mPeak = 1e-9;
  for (let i = 0; i < totalSamples; i++) {
    mPeak = Math.max(mPeak, Math.abs(modalL[i]!), Math.abs(modalR[i]!));
  }
  const mNorm = 0.85 / mPeak;

  // Clean high-pass at 175 Hz + subtle low-mid clarity carve at 330 Hz (kills boxy/hollow artifact)
  const hpDry = Biquad.highpass(175, 0.707, SAMPLE_RATE);
  const deBox = Biquad.peaking(330, 0.9, -5.0, SAMPLE_RATE);
  const dcDry = new DcBlocker(25, SAMPLE_RATE);

  const dryMono = new Float32Array(totalSamples);
  const sideDiff = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const mMid = 0.5 * (modalL[i]! + modalR[i]!) * mNorm;
    const mSide = 0.5 * (modalL[i]! - modalR[i]!) * mNorm;
    const raw = dcDry.process(deBox.process(hpDry.process(mMid + contactDirect[i]! * 0.62)));
    dryMono[i] = detTanh(raw * 1.1) * 0.91;
    sideDiff[i] = mSide * 0.12;
  }

  // Close-miked studio booth (0.17 m from condenser pair — tight, focused stereo image!)
  const [spaceL, spaceR] = renderInStudioSpace(
    [
      {
        signal: dryMono,
        pos: { x: 1.706, y: 1.42, z: 1.26 },
        gain: 1.0,
      },
    ],
    totalSamples,
    {
      ...STUDIO_CLOSE_BOOTH,
      micSpacing: 0.06,
      wallReflect: 0.28,
      wallAbsorbHz: 4200,
      lateWet: 0.038,
      rt60Low: 0.14,
      rt60High: 0.06,
      proximityDb: 0.2,
      airShelfDb: 1.4,
      preampDrive: 0.12,
    },
    SAMPLE_RATE,
  );

  // Final studio polish: tight woody warmth at ~920 Hz, subtle crispness at ~4.1 kHz
  const bodyEqL = Biquad.peaking(910, 1.3, 1.8, SAMPLE_RATE);
  const bodyEqR = Biquad.peaking(910, 1.3, 1.8, SAMPLE_RATE);
  const snapEqL = Biquad.peaking(4100, 1.1, 1.2, SAMPLE_RATE);
  const snapEqR = Biquad.peaking(4100, 1.1, 1.2, SAMPLE_RATE);

  for (let i = 0; i < totalSamples; i++) {
    spaceL[i] = snapEqL.process(bodyEqL.process(spaceL[i]! + sideDiff[i]!));
    spaceR[i] = snapEqR.process(bodyEqR.process(spaceR[i]! - sideDiff[i]!));
  }

  fadeEdges([spaceL, spaceR], 0.3, 28);
  normalizeToPeak([spaceL, spaceR], peakDbfs);
  softLimit([spaceL, spaceR], -0.5);
  return [spaceL, spaceR];
}
