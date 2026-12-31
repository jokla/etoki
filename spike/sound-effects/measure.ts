/** Measurements of a sound. They say how two sounds differ, never whether one is good. */
import { loudestPower, weighted } from '../../src/sound/loudness.ts';
import { RATE, type Stereo } from './wav.ts';

/** Power spectrum of `n` samples (a power of two) from `at` on, under a Hann window. */
export function spectrum(x: Float32Array, at: number, n: number, window: 'hann' | 'none' = 'hann'): Float64Array {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[at + i] ?? 0) * (window === 'hann' ? 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n) : 1);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < n; i += len) {
        const j = i + half, a = re[j]! * c - im[j]! * s, b = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - a; im[j] = im[i]! - b; re[i]! += a; im[i]! += b;
      }
    }
  }
  return Float64Array.from({ length: n / 2 + 1 }, (_, i) => (re[i]! ** 2 + im[i]! ** 2) / n);
}

/** Edges in Hz of bands as wide as those the ear tells apart (ERB scale), from 60 Hz to 18 kHz. */
export const BANDS: number[] = (() => {
  const erb = (f: number) => 21.4 * Math.log10(1 + 0.00437 * f), back = (e: number) => (10 ** (e / 21.4) - 1) / 0.00437;
  const low = erb(60), high = erb(18000), n = 32;
  return Array.from({ length: n + 1 }, (_, i) => back(low + ((high - low) * i) / n));
})();

/** Energy in each of `edges`' bands, from a power spectrum of `n` samples. */
export function inBands(power: Float64Array, n: number, edges = BANDS): Float64Array {
  const out = new Float64Array(edges.length - 1), width = RATE / n;
  for (let b = 0; b < out.length; b++) {
    const lo = edges[b]! / width, hi = edges[b + 1]! / width;
    for (let k = Math.floor(lo); k <= Math.ceil(hi) && k < power.length; k++) out[b]! += power[k]! * Math.max(0, Math.min(hi, k + 0.5) - Math.max(lo, k - 0.5));
  }
  return out;
}

/** Loudness in LUFS of the loudest `seconds`. */
export const loudest = (sound: Stereo, seconds = 0.4) => -0.691 + 10 * Math.log10(loudestPower(sound, seconds));

/** Loudness in LUFS of a whole programme, with BS.1770's gates. */
export function integrated(sound: Stereo): number {
  const [l, r] = sound.map(weighted) as [Float64Array, Float64Array];
  const block = 0.4 * RATE, hop = 0.1 * RATE, power: number[] = [];
  for (let at = 0; at + block <= l.length; at += hop) {
    let sum = 0;
    for (let i = at; i < at + block; i++) sum += l[i]! ** 2 + r[i]! ** 2;
    power.push(sum / block);
  }
  const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length, lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const loud = power.filter((p) => lufs(p) > -70), gate = lufs(mean(loud)) - 10;
  return lufs(mean(loud.filter((p) => lufs(p) > gate)));
}

export const peak = (sound: Stereo) => sound.reduce((m, side) => side.reduce((n, v) => Math.max(n, Math.abs(v)), m), 0);
export const db = (ratio: number) => 20 * Math.log10(ratio);
export const gain = (sound: Stereo, by: number): Stereo => [sound[0].map((v) => v * by), sound[1].map((v) => v * by)];

/** The first sample that reaches a tenth of the peak. */
export function onset(sound: Stereo): number {
  const p = peak(sound) * 0.1;
  return sound[0].findIndex((v, i) => Math.abs(v) >= p || Math.abs(sound[1][i]!) >= p);
}
