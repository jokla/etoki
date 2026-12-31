/**
 * Virtual Acoustic Studio & Microphone Engine:
 * - 3D Image-Source early reflections (1st and 2nd order) with porous surface absorption
 * - Stereo ORTF / spaced cardioid condenser microphone pickup (exact ITD + ILD + polar pattern)
 * - 8-channel colorless Householder Feedback Delay Network (FDN) with frequency-dependent damping
 * - Subtle studio condenser capsule & preamp voicing (proximity, air shelf, soft transformer glue)
 */

import {
  AllpassDiffuser,
  Biquad,
  DcBlocker,
  FractionalDelay,
  OnePole,
  makeStereo,
} from './dsp.ts';
import { PI, SAMPLE_RATE, clamp, detCos, detExp, detTanh } from './math.ts';

const SPEED_OF_SOUND = 343.0; // m/s at 20 C

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PositionedSource {
  /** Mono dry acoustic pressure signal at 1 m reference (48 kHz). */
  signal: Float32Array;
  /** Source 3D position inside the studio (meters). */
  pos: Vec3;
  /** Relative direct-sound level multiplier. */
  gain?: number;
}

export interface StudioSpaceConfig {
  /** Room dimensions in meters [width X, depth Y, height Z]. */
  room: Vec3;
  /** Center position of stereo microphone pair (meters). */
  micCenter: Vec3;
  /** Capsule spacing (meters), e.g. 0.17 for ORTF, 0.24 for tight AB. */
  micSpacing: number;
  /** Half-angle between left/right mic axes (radians), e.g. 55 deg = 0.96 rad for ORTF. */
  micAngleRad: number;
  /** Cardioid coefficient: 0 = omni, 0.5 = cardioid, 0.7 = hypercardioid. */
  cardioid: number;
  /** Wall reflection coefficient (0..0.95). Lower = tighter studio treatment. */
  wallReflect: number;
  /** Wall porous-absorber low-pass cutoff (Hz) per bounce. */
  wallAbsorbHz: number;
  /** FDN diffuse late tail wet level (0..1). */
  lateWet: number;
  /** Late tail RT60 at low frequencies (seconds). */
  rt60Low: number;
  /** Late tail RT60 at high frequencies (seconds). */
  rt60High: number;
  /** Close-mic proximity bass warmth (dB at 140 Hz, 0 = neutral). */
  proximityDb?: number;
  /** Condenser capsule subtle air shelf (dB at 8.5 kHz, 0 = neutral). */
  airShelfDb?: number;
  /** Ultra-gentle preamp saturation drive (0 = linear, e.g. 0.12 for subtle glue). */
  preampDrive?: number;
}

/** Intimate wood-treated studio room tuned for close-miked tactile foley (`switch`, `tick`, `pop`). */
export const STUDIO_CLOSE_BOOTH: StudioSpaceConfig = {
  room: { x: 3.4, y: 2.9, z: 2.55 },
  micCenter: { x: 1.7, y: 1.25, z: 1.28 },
  micSpacing: 0.14,
  micAngleRad: (48 * PI) / 180,
  cardioid: 0.45,
  wallReflect: 0.42,
  wallAbsorbHz: 4200,
  lateWet: 0.085,
  rt60Low: 0.24,
  rt60High: 0.09,
  proximityDb: 1.6,
  airShelfDb: 1.2,
  preampDrive: 0.12,
};

/** Medium warm wood studio room for acoustic percussion (`success`, `error`). */
export const STUDIO_WOOD_HALL: StudioSpaceConfig = {
  room: { x: 5.8, y: 4.9, z: 3.4 },
  micCenter: { x: 2.9, y: 1.9, z: 1.65 },
  micSpacing: 0.19,
  micAngleRad: (55 * PI) / 180,
  cardioid: 0.5,
  wallReflect: 0.58,
  wallAbsorbHz: 3600,
  lateWet: 0.16,
  rt60Low: 0.58,
  rt60High: 0.22,
  proximityDb: 0.8,
  airShelfDb: 0.8,
  preampDrive: 0.08,
};

/**
 * Render one or more 3D-positioned acoustic sources through:
 * 1) Direct path + 1st- and 2nd-order 3D Image-Source early reflections to stereo cardioid mics
 * 2) 8-channel Householder FDN studio late tail
 * 3) Condenser microphone + preamp voicing & DC blocking
 */
export function renderInStudioSpace(
  sources: readonly PositionedSource[],
  totalSamples: number,
  cfg: StudioSpaceConfig,
  sr = SAMPLE_RATE,
): [Float32Array, Float32Array] {
  const [outL, outR] = makeStereo(totalSamples);
  const fdnSendL = new Float32Array(totalSamples);
  const fdnSendR = new Float32Array(totalSamples);

  const halfSep = cfg.micSpacing * 0.5;
  const micL: Vec3 = { x: cfg.micCenter.x - halfSep, y: cfg.micCenter.y, z: cfg.micCenter.z };
  const micR: Vec3 = { x: cfg.micCenter.x + halfSep, y: cfg.micCenter.y, z: cfg.micCenter.z };
  // Unit pointing vectors in XY plane (+Y is forward toward source)
  const dirLx = -Math.sqrt(1 - detCos(cfg.micAngleRad) ** 2);
  const dirLy = detCos(cfg.micAngleRad);
  const dirRx = -dirLx;
  const dirRy = dirLy;

  const micGain = (src: Vec3, mic: Vec3, dxAxis: number, dyAxis: number): { dist: number; gain: number } => {
    const vx = src.x - mic.x;
    const vy = src.y - mic.y;
    const vz = src.z - mic.z;
    const dist = Math.max(0.08, Math.sqrt(vx * vx + vy * vy + vz * vz));
    const cosTheta = (vx * dxAxis + vy * dyAxis) / dist;
    const polar = Math.max(0.12, 1 - cfg.cardioid + cfg.cardioid * cosTheta);
    return { dist, gain: polar / dist };
  };

  for (const src of sources) {
    const sGain = src.gain ?? 1;
    // Direct reference distance for normalizing direct arrival near unity
    const refDist = Math.max(
      0.15,
      Math.sqrt(
        (src.pos.x - cfg.micCenter.x) ** 2 +
          (src.pos.y - cfg.micCenter.y) ** 2 +
          (src.pos.z - cfg.micCenter.z) ** 2,
      ),
    );

    // Collect image sources: order 0 (direct), order 1 (6 walls), and key order 2 (12 edge bounces)
    const images: Array<{ pos: Vec3; order: number }> = [];
    for (let ix = -1; ix <= 1; ix++) {
      for (let iy = -1; iy <= 1; iy++) {
        for (let iz = -1; iz <= 1; iz++) {
          const order = Math.abs(ix) + Math.abs(iy) + Math.abs(iz);
          if (order > 2) continue;
          const mirror = (coord: number, dim: number, idx: number): number => {
            if (idx === 0) return coord;
            if (idx === -1) return -coord;
            return 2 * dim - coord;
          };
          images.push({
            pos: {
              x: mirror(src.pos.x, cfg.room.x, ix),
              y: mirror(src.pos.y, cfg.room.y, iy),
              z: mirror(src.pos.z, cfg.room.z, iz),
            },
            order,
          });
        }
      }
    }

    // Reference direct flight time (so direct sound starts cleanly at t = 0 without extra pre-delay)
    const minFlightSamples = (refDist / SPEED_OF_SOUND) * sr;

    for (const img of images) {
      const mL = micGain(img.pos, micL, dirLx, dirLy);
      const mR = micGain(img.pos, micR, dirRx, dirRy);
      // Reflectivity^order with polarity inversion on hard reflections for realistic phase scatter
      const refl = img.order === 0 ? 1 : (img.order === 1 ? -1 : 1) * cfg.wallReflect ** img.order;
      const ampL = sGain * refDist * mL.gain * refl;
      const ampR = sGain * refDist * mR.gain * refl;

      const delayL = Math.max(0, (mL.dist / SPEED_OF_SOUND) * sr - minFlightSamples);
      const delayR = Math.max(0, (mR.dist / SPEED_OF_SOUND) * sr - minFlightSamples);

      // Apply per-order acoustic air + porous surface absorption
      const lp1 = img.order >= 1 ? new OnePole(cfg.wallAbsorbHz, sr) : undefined;
      const lp2 = img.order >= 2 ? new OnePole(cfg.wallAbsorbHz * 0.72, sr) : undefined;

      const dLine = new FractionalDelay(Math.ceil(Math.max(delayL, delayR)) + 8);
      const isDirect = img.order === 0;
      const srcLen = src.signal.length;

      for (let i = 0; i < totalSamples; i++) {
        let x = i < srcLen ? src.signal[i]! : 0;
        if (lp1 !== undefined) x = lp1.process(x);
        if (lp2 !== undefined) x = lp2.process(x);
        dLine.push(x);

        const vL = delayL < 1 ? x : dLine.read(delayL);
        const vR = delayR < 1 ? x : dLine.read(delayR);

        outL[i] = outL[i]! + vL * ampL;
        outR[i] = outR[i]! + vR * ampR;

        // Feed early reflections + attenuated direct into FDN diffuse studio tail
        const sendWeight = isDirect ? 0.35 : 0.7;
        fdnSendL[i] = fdnSendL[i]! + vL * ampL * sendWeight;
        fdnSendR[i] = fdnSendR[i]! + vR * ampR * sendWeight;
      }
    }
  }

  // 8-channel Householder FDN late diffuse studio tail
  if (cfg.lateWet > 0) {
    const [tailL, tailR] = processHouseholderFdn(
      fdnSendL,
      fdnSendR,
      cfg.rt60Low,
      cfg.rt60High,
      sr,
    );
    for (let i = 0; i < totalSamples; i++) {
      outL[i] = outL[i]! + tailL[i]! * cfg.lateWet;
      outR[i] = outR[i]! + tailR[i]! * cfg.lateWet;
    }
  }

  // Studio condenser microphone & preamp voicing stage
  applyMicrophoneVoicing(outL, outR, cfg, sr);
  return [outL, outR];
}

/**
 * 8-channel orthogonal Householder Feedback Delay Network (FDN).
 * Mutually prime delay lines + input allpass diffusion + per-line frequency-dependent
 * wood-studio damping produce a completely smooth, non-metallic, stereo-decorrelated room tail.
 */
export function processHouseholderFdn(
  inL: Float32Array,
  inR: Float32Array,
  rt60Low: number,
  rt60High: number,
  sr = SAMPLE_RATE,
): [Float32Array, Float32Array] {
  const n = inL.length;
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);

  // Mutually prime studio delay lengths (~6.5 ms to ~22.5 ms at 48 kHz)
  const delays = [313, 389, 467, 563, 661, 773, 907, 1061];
  const lines = delays.map((len) => new Float64Array(len));
  const idxs = new Int32Array(8);

  // Input micro-diffusers to eliminate any comb grain on crisp transients (`switch`, `tick`)
  const diffL1 = new AllpassDiffuser(67, 0.45);
  const diffL2 = new AllpassDiffuser(113, 0.42);
  const diffR1 = new AllpassDiffuser(79, 0.45);
  const diffR2 = new AllpassDiffuser(131, 0.42);

  // Per-line frequency-dependent damping: g(DC) from rt60Low, pole coeff from rt60High/rt60Low
  const gLow = new Float64Array(8);
  const damp = new Float64Array(8);
  const lpState = new Float64Array(8);
  for (let k = 0; k < 8; k++) {
    const dSec = delays[k]! / sr;
    const g0 = detExp((-6.907755278982137 * dSec) / Math.max(0.04, rt60Low));
    const gHi = detExp((-6.907755278982137 * dSec) / Math.max(0.02, Math.min(rt60Low, rt60High)));
    gLow[k] = g0;
    // One-pole lowpass damping coefficient so Nyquist/high frequencies decay at rt60High
    const ratio = clamp(gHi / Math.max(1e-6, g0), 0.12, 0.99);
    damp[k] = clamp(1 - ratio, 0.04, 0.78);
  }

  // Stereo tap weights (decorrelated orthogonal polarities)
  const tapL = [0.38, -0.34, 0.36, -0.32, 0.35, -0.31, 0.33, -0.3];
  const tapR = [0.32, 0.36, -0.34, -0.35, -0.31, 0.35, -0.3, 0.34];
  const inSignL = [1, -1, 1, -1, 1, 1, -1, -1];
  const inSignR = [1, 1, -1, -1, -1, 1, 1, -1];

  const hpL = Biquad.highpass(130, 0.707, sr);
  const hpR = Biquad.highpass(130, 0.707, sr);

  const read = new Float64Array(8);

  for (let i = 0; i < n; i++) {
    const xL = diffL2.process(diffL1.process(inL[i]!));
    const xR = diffR2.process(diffR1.process(inR[i]!));

    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const yRaw = lines[k]![idxs[k]!]!;
      // Frequency-dependent damping one-pole filter inside feedback loop
      const d = damp[k]!;
      const yFilt = yRaw * (1 - d) + lpState[k]! * d;
      lpState[k] = yFilt;
      const yDamped = yFilt * gLow[k]!;
      read[k] = yDamped;
      sum += yDamped;
    }

    // Orthogonal Householder reflection: H * v = v - (2/8) * sum(v)
    const hTerm = 0.25 * sum;
    let accL = 0;
    let accR = 0;
    for (let k = 0; k < 8; k++) {
      const fb = read[k]! - hTerm;
      const inj = 0.25 * (xL * inSignL[k]! + xR * inSignR[k]!);
      lines[k]![idxs[k]!] = fb + inj;
      idxs[k] = (idxs[k]! + 1) % delays[k]!;
      accL += read[k]! * tapL[k]!;
      accR += read[k]! * tapR[k]!;
    }

    outL[i] = hpL.process(accL);
    outR[i] = hpR.process(accR);
  }

  return [outL, outR];
}

function applyMicrophoneVoicing(
  l: Float32Array,
  r: Float32Array,
  cfg: StudioSpaceConfig,
  sr: number,
): void {
  const proxDb = cfg.proximityDb ?? 0;
  const airDb = cfg.airShelfDb ?? 0;
  const drive = cfg.preampDrive ?? 0;

  const dcL = new DcBlocker(18, sr);
  const dcR = new DcBlocker(18, sr);
  const proxL = proxDb !== 0 ? Biquad.lowShelf(150, proxDb, 0.8, sr) : undefined;
  const proxR = proxDb !== 0 ? Biquad.lowShelf(150, proxDb, 0.8, sr) : undefined;
  const airL = airDb !== 0 ? Biquad.highShelf(8500, airDb, 0.75, sr) : undefined;
  const airR = airDb !== 0 ? Biquad.highShelf(8500, airDb, 0.75, sr) : undefined;
  // Gentle condenser capsule top-end roll-off (~17.5 kHz) removes digital aliasing glare
  const capL = Biquad.lowpass(17500, 0.65, sr);
  const capR = Biquad.lowpass(17500, 0.65, sr);

  const invDrive = drive > 0 ? 1 / detTanh(drive) : 1;

  for (let i = 0; i < l.length; i++) {
    let vl = dcL.process(l[i]!);
    let vr = dcR.process(r[i]!);
    if (proxL !== undefined) vl = proxL.process(vl);
    if (proxR !== undefined) vr = proxR.process(vr);
    if (airL !== undefined) vl = airL.process(vl);
    if (airR !== undefined) vr = airR.process(vr);
    vl = capL.process(vl);
    vr = capR.process(vr);
    if (drive > 0) {
      vl = detTanh(vl * drive) * invDrive;
      vr = detTanh(vr * drive) * invDrive;
    }
    l[i] = vl;
    r[i] = vr;
  }
}
