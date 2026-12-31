/** Prints what a recording is made of: node partials.ts <file.wav> [from s] [fft size] [how many] */
import { inBands, onset, spectrum } from './measure.ts';
import { RATE, readWav } from './wav.ts';

const [file, from = '0', size = '16384', many = '14'] = process.argv.slice(2);
const s = readWav(file!), n = Number(size), start = onset(s) + Math.round(Number(from) * RATE);
const add = (a: Float64Array, b: Float64Array) => a.map((v, i) => v + b[i]!);
const at = (i: number, len = n) => add(spectrum(s[0], i, len), spectrum(s[1], i, len));
const power = at(start);
const peaks: [number, number][] = [];
for (let k = 3; k < power.length - 3; k++) {
  const v = power[k]!;
  if (v > power[k - 1]! && v > power[k + 1]! && v > power[k - 2]! && v > power[k + 2]!) {
    const [a, b, c] = [power[k - 1]!, v, power[k + 1]!].map((p) => Math.log(p));
    peaks.push([((k + (0.5 * (a! - c!)) / (a! - 2 * b! + c!)) * RATE) / n, v]);
  }
}
peaks.sort((a, b) => b[1] - a[1]);
const top = peaks.slice(0, Number(many)).sort((a, b) => a[0] - b[0]);
const loud = peaks[0]![1];
console.log(`${file!.split('/').pop()}  onset ${(onset(s) / RATE * 1000).toFixed(1)} ms`);
for (const [f, v] of top) {
  // Decay: a line through the level of the band around the partial, while it is above the noise.
  const len = f > 2000 ? 512 : f > 700 ? 1024 : 4096, hop = len / 4, wide = Math.max(40, f * 0.03, (1.5 * RATE) / len), level: number[] = [];
  for (let i = 0; i < 400; i++) level.push(10 * Math.log10(inBands(at(start + i * hop, len), len, [f - wide, f + wide])[0]! + 1e-20));
  const topAt = level.indexOf(Math.max(...level.slice(0, 60))), floor = Math.min(...level.filter((x) => x > -190)) + 8;
  let end = topAt;
  while (end < level.length - 1 && level[end]! > Math.max(floor, level[topAt]! - 30)) end++;
  const m = end - topAt, xs = Array.from({ length: m }, (_, i) => i), mean = (m - 1) / 2, my = level.slice(topAt, end).reduce((a, b) => a + b, 0) / m;
  const slope = xs.reduce((a, i) => a + (i - mean) * (level[topAt + i]! - my), 0) / xs.reduce((a, i) => a + (i - mean) ** 2, 0);
  console.log(`${f.toFixed(1).padStart(8)} Hz  ${(10 * Math.log10(v / loud)).toFixed(1).padStart(6)} dB  T60 ${m > 2 ? ((-60 / slope) * (hop / RATE) * 1000).toFixed(0) : '?'} ms`);
}
