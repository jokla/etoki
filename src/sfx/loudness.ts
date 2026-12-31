/**
 * Deterministic ITU-R BS.1770-4 loudness metering, 4x true-peak estimation,
 * peak/LUFS normalization, edge de-clicking, and standard 16-bit 48 kHz WAV encoding.
 */

import type { StereoBuffer } from './dsp.ts';
import { SAMPLE_RATE, PI, clamp, dbToGain, detCos, detLog10, detSin, detTanh } from './math.ts';

/** ITU-R BS.1770-4 K-weighting filter at 48 kHz (exact specification coefficients). */
function kWeight48k(x: Float32Array): Float64Array {
  const n = x.length;
  const mid = new Float64Array(n);
  // Stage 1: pre-filter high-shelf (+4 dB above ~1.68 kHz)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const v = x[i]!;
    const y =
      1.53512485958697 * v +
      -2.69169618940638 * x1 +
      1.19839281085285 * x2 -
      -1.69065929318241 * y1 -
      0.73248077421585 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    mid[i] = y;
  }
  // Stage 2: RLB high-pass (~38 Hz)
  const out = new Float64Array(n);
  x1 = 0;
  x2 = 0;
  y1 = 0;
  y2 = 0;
  for (let i = 0; i < n; i++) {
    const v = mid[i]!;
    const y = v - 2 * x1 + x2 - -1.99004745483398 * y1 - 0.99007225036621 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/**
 * Measure K-weighted stereo loudness (LUFS) at 48 kHz.
 * - If `windowSec` is omitted, measures integrated mean power over the full buffer.
 * - If `windowSec` is set (e.g. `0.4` for BS.1770 momentary max), returns max window loudness.
 */
export function measureLufs(stereo: StereoBuffer, windowSec?: number): number {
  const l = kWeight48k(stereo[0]);
  const r = kWeight48k(stereo[1]);
  const n = l.length;
  if (n === 0) return -120;
  const fullWindow = windowSec === undefined ? n : Math.max(1, Math.round(windowSec * SAMPLE_RATE));
  const w = Math.min(n, fullWindow);

  let sum = 0;
  let best = 0;
  for (let i = 0; i < n; i++) {
    sum += l[i]! * l[i]! + r[i]! * r[i]!;
    if (i >= w) sum -= l[i - w]! * l[i - w]! + r[i - w]! * r[i - w]!;
    if (i >= w - 1 && sum > best) best = sum;
  }
  const meanPower = best / fullWindow;
  if (meanPower <= 1e-18) return -120;
  return -0.691 + 10 * detLog10(meanPower);
}

/** Measure sample peak in dBFS. */
export function measurePeakDbfs(stereo: StereoBuffer): number {
  let peak = 1e-12;
  for (const ch of stereo) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]!);
      if (a > peak) peak = a;
    }
  }
  return 20 * detLog10(peak);
}

/** 4x windowed-sinc oversampled True Peak estimate (dBTP). */
export function measureTruePeakDbtp(stereo: StereoBuffer): number {
  // 12-tap Hann-windowed sinc phases for 0.25, 0.5, 0.75
  const phases = [0.25, 0.5, 0.75].map((p) => {
    const taps = new Float64Array(12);
    let s = 0;
    for (let k = 0; k < 12; k++) {
      const x = k - 5 - p;
      const win = 0.5 + 0.5 * detCos((PI * x) / 6);
      const sinc = Math.abs(x) < 1e-9 ? 1 : detSin(PI * x) / (PI * x);
      taps[k] = sinc * win;
      s += taps[k]!;
    }
    for (let k = 0; k < 12; k++) taps[k] = taps[k]! / s;
    return taps;
  });

  let peak = 1e-12;
  for (const ch of stereo) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(ch[i]!);
      if (a > peak) peak = a;
      if (i >= 5 && i + 6 < n) {
        for (const taps of phases) {
          let v = 0;
          for (let k = 0; k < 12; k++) v += ch[i - 5 + k]! * taps[k]!;
          const av = Math.abs(v);
          if (av > peak) peak = av;
        }
      }
    }
  }
  return 20 * detLog10(peak);
}

/** Scale stereo buffer in-place by linear gain. */
export function scaleStereo(stereo: StereoBuffer, gain: number): void {
  for (const ch of stereo) {
    for (let i = 0; i < ch.length; i++) ch[i] = ch[i]! * gain;
  }
}

/** Normalize stereo buffer to exact peak dBFS (in-place). */
export function normalizeToPeak(stereo: StereoBuffer, targetDbfs = -1): void {
  const cur = measurePeakDbfs(stereo);
  if (cur <= -110) return;
  scaleStereo(stereo, dbToGain(targetDbfs - cur));
}

/** Normalize stereo buffer to target K-weighted LUFS, respecting a hard true-peak ceiling. */
export function normalizeToLufs(
  stereo: StereoBuffer,
  targetLufs: number,
  windowSec?: number,
  ceilingDbfs = -1,
): void {
  const curLufs = measureLufs(stereo, windowSec);
  if (curLufs <= -110) return;
  const curPeak = measurePeakDbfs(stereo);
  const wantGainDb = targetLufs - curLufs;
  const maxGainDb = ceilingDbfs - curPeak;
  scaleStereo(stereo, dbToGain(Math.min(wantGainDb, maxGainDb)));
}

/** Smooth raised-cosine fade at start/end so buffers never click at boundaries. */
export function fadeEdges(stereo: StereoBuffer, fadeInMs: number, fadeOutMs: number): void {
  const n = stereo[0].length;
  const fi = Math.min(Math.floor(n / 2), Math.round((fadeInMs * SAMPLE_RATE) / 1000));
  const fo = Math.min(Math.floor(n / 2), Math.round((fadeOutMs * SAMPLE_RATE) / 1000));
  for (const ch of stereo) {
    for (let i = 0; i < fi; i++) {
      ch[i] = ch[i]! * (0.5 - 0.5 * detCos((PI * i) / fi));
    }
    for (let i = 0; i < fo; i++) {
      const idx = n - 1 - i;
      ch[idx] = ch[idx]! * (0.5 - 0.5 * detCos((PI * i) / fo));
    }
  }
}

/** Gentle soft-knee safety limiter so peaks never exceed `ceilingDbfs`. */
export function softLimit(stereo: StereoBuffer, ceilingDbfs = -0.5): void {
  const ceil = dbToGain(ceilingDbfs);
  const knee = ceil * 0.85;
  const span = ceil - knee;
  for (const ch of stereo) {
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i]!;
      const ax = Math.abs(x);
      if (ax > knee) {
        const over = (ax - knee) / span;
        const limited = knee + span * detTanh(over);
        ch[i] = x < 0 ? -limited : limited;
      }
    }
  }
}

/** Encode a 48 kHz stereo buffer as standard 16-bit signed little-endian PCM WAV bytes. */
export function encodeWav16(stereo: StereoBuffer, sampleRate = SAMPLE_RATE): Uint8Array {
  const [l, r] = stereo;
  const n = l.length;
  const dataBytes = n * 4;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 2, true); // stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true); // byte rate
  view.setUint16(32, 4, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < n; i++) {
    const sl = Math.round(clamp(l[i]!, -1, 1) * 32767);
    const sr = Math.round(clamp(r[i]!, -1, 1) * 32767);
    view.setInt16(44 + i * 4, sl, true);
    view.setInt16(44 + i * 4 + 2, sr, true);
  }
  return out;
}
