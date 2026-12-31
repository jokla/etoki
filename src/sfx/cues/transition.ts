/**
 * Procedural computational-aeroacoustics model for `transition` (v2) — a sleek, restrained
 * aerodynamic air/vane sweep designed to glide effortlessly under -16 LUFS Kokoro narration.
 *
 * Refinements from v1 spectral & ear critique:
 * - Tighter, more purposeful aerodynamic velocity peak centered at ~0.15 s (not a wide flat pillow)
 * - Cleaner sub-120 Hz pressure control (warm physical proximity without muddy sub rumble)
 * - Richer dual-mic stereo spatial motion & wake decorrelation across the closest pass
 * - Velocity-gated velvety air silk tightly bound to peak airflow (zero steady hiss shelf)
 * - Deep Kokoro-safe 1.3-4.0 kHz speech-intelligibility pocket
 */

import {
  Biquad,
  DcBlocker,
  FractionalDelay,
  OnePole,
  SvfFilter,
  makeStereo,
  type StereoBuffer,
} from '../dsp.ts';
import { fadeEdges, normalizeToPeak, softLimit } from '../loudness.ts';
import { PI, Rng, SAMPLE_RATE, clamp, detCos, detExp, detPow, detSin, detTanh } from '../math.ts';
import { processHouseholderFdn } from '../space.ts';

const SPEED_OF_SOUND = 343.0;

export interface TransitionOptions {
  /** Deterministic variation seed (default 202). */
  seed?: number;
  /** Duration in seconds (default 0.45). */
  durationSec?: number;
  /** Target peak level in dBFS (default -3). */
  peakDbfs?: number;
}

/** Generate a physically-modeled aerodynamic studio transition whoosh (48 kHz stereo). */
export function renderTransition(options: TransitionOptions = {}): StereoBuffer {
  const seed = options.seed ?? 202;
  const durationSec = options.durationSec ?? 0.45;
  const peakDbfs = options.peakDbfs ?? -3;
  const rng = new Rng(seed);

  const totalSamples = Math.round(durationSec * SAMPLE_RATE);

  const delayDirectL = new FractionalDelay(2048);
  const delayDirectR = new FractionalDelay(2048);
  const delayFloorL = new FractionalDelay(2048);
  const delayFloorR = new FractionalDelay(2048);

  // Cascaded 4-pole ZDF SVFs for silky Strouhal vortex shedding without noise grit
  const svfMainL = new SvfFilter(260, 2.3, SAMPLE_RATE);
  const svfMainR = new SvfFilter(260, 2.3, SAMPLE_RATE);
  const svfMain2L = new SvfFilter(260, 1.6, SAMPLE_RATE);
  const svfMain2R = new SvfFilter(260, 1.6, SAMPLE_RATE);

  const svfLowL = new SvfFilter(175, 1.8, SAMPLE_RATE);
  const svfLowR = new SvfFilter(175, 1.8, SAMPLE_RATE);

  const svfHarmL = new SvfFilter(520, 2.5, SAMPLE_RATE);
  const svfHarmR = new SvfFilter(520, 2.5, SAMPLE_RATE);

  const svfSilkL = new SvfFilter(4800, 1.15, SAMPLE_RATE);
  const svfSilkR = new SvfFilter(5100, 1.15, SAMPLE_RATE);

  // Controlled near-field wake pressure gust (band-limited 55-155 Hz so zero sub mud)
  const wakeLpL = new OnePole(125, SAMPLE_RATE);
  const wakeLpR = new OnePole(125, SAMPLE_RATE);
  const wakeHpL = Biquad.highpass(58, 0.8, SAMPLE_RATE);
  const wakeHpR = Biquad.highpass(58, 0.8, SAMPLE_RATE);

  // Organic rolling turbulent eddy modulators (14-30 Hz)
  const eddyFreqA = new OnePole(18, SAMPLE_RATE);
  const eddyFreqB = new OnePole(22, SAMPLE_RATE);
  const eddyAmpL = new OnePole(25, SAMPLE_RATE);
  const eddyAmpR = new OnePole(23, SAMPLE_RATE);
  const eddySilk = new OnePole(34, SAMPLE_RATE);

  const floorAbsL = new OnePole(2000, SAMPLE_RATE);
  const floorAbsR = new OnePole(2000, SAMPLE_RATE);

  // Spaced dual-mic studio capture geometry (0.44 m wide stereo pair -> natural 3D pass!)
  const micLx = -0.22;
  const micLy = 0.0;
  const micLz = 0.86;
  const micRx = 0.22;
  const micRy = 0.05;
  const micRz = 1.04;

  const baseDelaySamples = 96;
  let vortexPhaseL = rng.range(0, 2 * PI);
  let vortexPhaseR = vortexPhaseL + rng.range(0.9, 2.2);

  const [rawL, rawR] = makeStereo(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const u = t / durationSec;

    // Sleek, focused aerodynamic velocity profile peaking cleanly at u = 0.30 (t ~ 0.135 s)
    // and tapering gracefully so the wake clears before Kokoro's next phrase
    let vNorm: number;
    if (u <= 0.30) {
      const r = clamp(u / 0.30, 0, 1);
      vNorm = detSin((PI / 2) * detPow(r, 1.55));
    } else {
      const d = (u - 0.30) / 0.145;
      vNorm = detExp(-detPow(d, 1.45));
    }
    vNorm = clamp(vNorm, 0, 1);

    // 3D curved pass across front of stereo mic pair (fast swoop through center around u=0.33)
    const arcProgress = clamp((u - 0.04) / 0.72, 0, 1);
    const sweepPos = -1.05 + 2.1 * (0.5 - 0.5 * detCos(PI * detPow(arcProgress, 0.78)));
    const sx = sweepPos;
    const sy = 0.22 + 0.38 * sweepPos * sweepPos;
    const sz = 0.98 + 0.12 * detSin(PI * u);

    const dL = Math.sqrt(
      (sx - micLx) * (sx - micLx) + (sy - micLy) * (sy - micLy) + (sz - micLz) * (sz - micLz),
    );
    const dR = Math.sqrt(
      (sx - micRx) * (sx - micRx) + (sy - micRy) * (sy - micRy) + (sz - micRz) * (sz - micRz),
    );
    const dfL = Math.sqrt(
      (sx - micLx) * (sx - micLx) + (sy - micLy) * (sy - micLy) + (-sz - micLz) * (-sz - micLz),
    );
    const dfR = Math.sqrt(
      (sx - micRx) * (sx - micRx) + (sy - micRy) * (sy - micRy) + (-sz - micRz) * (-sz - micRz),
    );

    const dipoleGain = detPow(vNorm, 2.05);

    const edF1 = eddyFreqA.process(rng.gaussian());
    const edF2 = eddyFreqB.process(rng.gaussian());
    const edAL = 1 + 0.34 * clamp(eddyAmpL.process(rng.gaussian()) * 2.4, -0.7, 0.85);
    const edAR = 1 + 0.34 * clamp(eddyAmpR.process(rng.gaussian()) * 2.4, -0.7, 0.85);

    // Strouhal vortex-shedding trajectory: pronounced organic rise & Doppler fall!
    // 160 Hz (approach) -> 485 Hz (peak pass @ 0.14s) -> 165 Hz (receding wake)
    const fStBase = 160 + 325 * detPow(vNorm, 1.05);
    const fStL = clamp(fStBase * (1 + 0.11 * edF1), 115, 650);
    const fStR = clamp(fStBase * (1 + 0.11 * edF2) * 1.03, 115, 670);

    const qMain = 2.4 + 1.35 * vNorm;
    svfMainL.set(fStL, qMain, SAMPLE_RATE);
    svfMainR.set(fStR, qMain, SAMPLE_RATE);
    svfMain2L.set(fStL * 1.03, 1.65, SAMPLE_RATE);
    svfMain2R.set(fStR * 0.97, 1.65, SAMPLE_RATE);

    svfLowL.set(fStL * 0.62, 1.85, SAMPLE_RATE);
    svfLowR.set(fStR * 0.64, 1.85, SAMPLE_RATE);

    svfHarmL.set(fStL * 1.72, 2.4, SAMPLE_RATE);
    svfHarmR.set(fStR * 1.68, 2.4, SAMPLE_RATE);

    // Warm velvety air-edge formant (peaks near 3.2 - 5.4 kHz at peak speed, NOT flat 14 kHz hiss)
    svfSilkL.set(2900 + 2500 * vNorm, 1.25, SAMPLE_RATE);
    svfSilkR.set(3150 + 2500 * vNorm, 1.25, SAMPLE_RATE);

    // Dual-mic wake turbulence: strongly decorrelated near closest pass (matches real dual-mic bamboo!)
    const shared = rng.pink() * 1.7;
    const indepL = rng.pink() * 1.7;
    const indepR = rng.pink() * 1.7;
    const indepMix = 0.48 + 0.46 * vNorm;
    const sharedMix = Math.sqrt(Math.max(0.04, 1 - indepMix * indepMix));
    const excL = shared * sharedMix + indepL * indepMix;
    const excR = shared * sharedMix + indepR * indepMix;

    // Subtle coherent vortex tone inside turbulence (adds real hollow bamboo/vane air character)
    vortexPhaseL += (2 * PI * fStL) / SAMPLE_RATE;
    vortexPhaseR += (2 * PI * fStR) / SAMPLE_RATE;
    const aeolianL = detSin(vortexPhaseL) * 0.036 * detPow(vNorm, 2.4) * edAL;
    const aeolianR = detSin(vortexPhaseR) * 0.036 * detPow(vNorm, 2.4) * edAR;

    const bodyL = svfMain2L.bandpass(svfMainL.bandpass(excL)) * 2.15 * edAL;
    const bodyR = svfMain2R.bandpass(svfMainR.bandpass(excR)) * 2.15 * edAR;

    const lowL = svfLowL.bandpass(excL) * 0.72;
    const lowR = svfLowR.bandpass(excR) * 0.72;

    const harmL = svfHarmL.bandpass(excL) * 0.36 * detPow(vNorm, 1.4);
    const harmR = svfHarmR.bandpass(excR) * 0.36 * detPow(vNorm, 1.4);

    // Tightly velocity-gated silky high air (peaks briefly right at closest pass, vanishes elsewhere!)
    const silkEnv = detPow(vNorm, 3.6) * (0.72 + 0.28 * clamp(eddySilk.process(rng.gaussian()) * 2.2, -0.65, 0.85));
    const silkL = svfSilkL.bandpass(rng.pink() * 2.0) * 0.048 * silkEnv;
    const silkR = svfSilkR.bandpass(rng.pink() * 2.0) * 0.048 * silkEnv;

    const srcL = (bodyL + lowL + harmL + aeolianL) * dipoleGain + silkL;
    const srcR = (bodyR + lowR + harmR + aeolianR) * dipoleGain + silkR;

    delayDirectL.push(srcL);
    delayDirectR.push(srcR);
    delayFloorL.push(floorAbsL.process(srcL));
    delayFloorR.push(floorAbsR.process(srcR));

    const tauL = baseDelaySamples + (dL / SPEED_OF_SOUND) * SAMPLE_RATE;
    const tauR = baseDelaySamples + (dR / SPEED_OF_SOUND) * SAMPLE_RATE;
    const tauFL = baseDelaySamples + (dfL / SPEED_OF_SOUND) * SAMPLE_RATE;
    const tauFR = baseDelaySamples + (dfR / SPEED_OF_SOUND) * SAMPLE_RATE;

    // Physical inverse-distance + slight directional focus -> crisp stereo sweep L -> R!
    const invDL = 0.44 / Math.max(0.22, detPow(dL, 1.05));
    const invDR = 0.44 / Math.max(0.22, detPow(dR, 1.05));
    const invDFL = -0.12 / Math.max(0.5, dfL);
    const invDFR = -0.12 / Math.max(0.5, dfR);

    // Restrained near-field wake gust (band-limited 58-125 Hz, ~-14 dB below air body)
    const wakeU = clamp((u - 0.16) / 0.52, 0, 1);
    const sWake = detSin(PI * wakeU);
    const wakeEnv = sWake * sWake * detExp(-Math.max(0, u - 0.36) * 4.5);
    const gustL = wakeHpL.process(wakeLpL.process(rng.pink() * 2.2)) * wakeEnv * 0.19;
    const gustR = wakeHpR.process(wakeLpR.process(rng.pink() * 2.2)) * wakeEnv * 0.19;

    rawL[i] = delayDirectL.read(tauL) * invDL + delayFloorL.read(tauFL) * invDFL + gustL;
    rawR[i] = delayDirectR.read(tauR) * invDR + delayFloorR.read(tauFR) * invDFR + gustR;
  }

  // Light warm studio room tail
  const [tailL, tailR] = processHouseholderFdn(rawL, rawR, 0.24, 0.095, SAMPLE_RATE);

  // Clean high-pass @ 68 Hz (removes sub-bass mud!), Kokoro speech-pocket dip @ 2.2 kHz, silky 10 kHz roll-off
  const dcL = new DcBlocker(25, SAMPLE_RATE);
  const dcR = new DcBlocker(25, SAMPLE_RATE);
  const hpL = Biquad.highpass(68, 0.707, SAMPLE_RATE);
  const hpR = Biquad.highpass(68, 0.707, SAMPLE_RATE);
  const dipL = Biquad.peaking(2250, 0.85, -7.0, SAMPLE_RATE);
  const dipR = Biquad.peaking(2250, 0.85, -7.0, SAMPLE_RATE);
  const airCoreL = Biquad.peaking(370, 0.95, 2.2, SAMPLE_RATE);
  const airCoreR = Biquad.peaking(370, 0.95, 2.2, SAMPLE_RATE);
  const capL = Biquad.lowpass(8200, 0.65, SAMPLE_RATE);
  const capR = Biquad.lowpass(8200, 0.65, SAMPLE_RATE);

  const [outL, outR] = makeStereo(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    let vl = rawL[i]! + tailL[i]! * 0.09;
    let vr = rawR[i]! + tailR[i]! * 0.09;
    vl = capL.process(airCoreL.process(dipL.process(hpL.process(dcL.process(vl)))));
    vr = capR.process(airCoreR.process(dipR.process(hpR.process(dcR.process(vr)))));
    outL[i] = detTanh(vl * 0.92) * 1.08;
    outR[i] = detTanh(vr * 0.92) * 1.08;
  }

  fadeEdges([outL, outR], 12, 60);
  normalizeToPeak([outL, outR], peakDbfs);
  softLimit([outL, outR], -0.5);
  return [outL, outR];
}
