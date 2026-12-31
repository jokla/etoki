/**
 * How a struck thing rings, measured from a recording of it: damped sines, found one by one in what the ones before leave over.
 * node fit-modes.ts <file.wav> <from s> <length s> <modes> [out.json]
 */
import { writeFileSync } from 'node:fs';
import { RATE, readWav } from './wav.ts';

const [file, from = '0', length = '0.1', many = '60', out] = process.argv.slice(2);
const s = readWav(file!), a0 = Math.round(Number(from) * RATE), n = Math.round(Number(length) * RATE);
const target = s.map((x) => Float64Array.from({ length: n }, (_, i) => x[a0 + i] ?? 0));
const power = (x: Float64Array[]) => x.reduce((sum, side) => sum + side.reduce((a, v) => a + v * v, 0), 0);
interface Mode { f: number; d: number } // Hz, and decay per second
const size = 1 << Math.ceil(Math.log2(n * 2));

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, wr = Math.cos((2 * Math.PI) / len), wi = -Math.sin((2 * Math.PI) / len);
    for (let i = 0; i < n; i += len) for (let k = 0, c = 1, d = 0; k < half; k++) {
      const p = i + k, q = p + half, x = re[q]! * c - im[q]! * d, y = re[q]! * d + im[q]! * c;
      re[q] = re[p]! - x; im[q] = im[p]! - y; re[p]! += x; im[p]! += y;
      const t = c * wr - d * wi; d = c * wi + d * wr; c = t;
    }
  }
}
/** How much of `x` a damped sine explains. */
const explains = (x: Float64Array[], { f, d }: Mode) => {
  const cr = Math.exp(-d / RATE) * Math.cos((2 * Math.PI * f) / RATE), ci = Math.exp(-d / RATE) * Math.sin((2 * Math.PI * f) / RATE);
  let e = 0, sum = 0;
  x.forEach((side, c) => {
    let zr = 1, zi = 0, re = 0, im = 0;
    for (let i = 0; i < n; i++) { re += side[i]! * zr; im += side[i]! * zi; if (c === 0) e += zr * zr + zi * zi; const t = zr * cr - zi * ci; zi = zr * ci + zi * cr; zr = t; }
    sum += re * re + im * im;
  });
  return (2 * sum) / e;
};
const decays = [2, 4, 8, 16, 32, 64, 128, 256, 400].map((ms) => 6.91 / (ms / 1000));
function next(x: Float64Array[]): Mode {
  let best: Mode = { f: 0, d: 0 }, top = 0;
  for (const d of decays) {
    const re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < n; i++) { const w = Math.exp((-d * i) / RATE); re[i] = x[0]![i]! * w; im[i] = x[1]![i]! * w; }
    fft(re, im);
    const e = (1 - Math.exp((-2 * d * n) / RATE)) / (1 - Math.exp((-2 * d) / RATE));
    for (let k = Math.ceil((55 * size) / RATE); k < (17500 * size) / RATE; k++) {
      const j = size - k, v = (re[k]! ** 2 + im[k]! ** 2 + re[j]! ** 2 + im[j]! ** 2) / 2;
      if ((2 * v) / e > top) { top = (2 * v) / e; best = { f: (k * RATE) / size, d }; }
    }
  }
  let step = RATE / size / 2, ratio = 1.4;
  for (let i = 0; i < 9; i++) {
    for (const t of [{ f: best.f - step, d: best.d }, { f: best.f + step, d: best.d }, { f: best.f, d: best.d * ratio }, { f: best.f, d: best.d / ratio }]) {
      if (t.d < 8 || t.d > 5000) continue;
      const v = explains(x, t);
      if (v > top) { top = v; best = t; }
    }
    if (i % 2) { step /= 2; ratio = Math.sqrt(ratio); }
  }
  return best;
}
/** The strengths of all modes together that leave the least over, and what is left. */
function solve(modes: Mode[]) {
  const m = modes.length * 2, cols = modes.flatMap(({ f, d }) => {
    const c = new Float64Array(n), si = new Float64Array(n);
    for (let i = 0; i < n; i++) { const w = Math.exp((-d * i) / RATE), p = (2 * Math.PI * f * i) / RATE; c[i] = w * Math.cos(p); si[i] = w * Math.sin(p); }
    return [c, si];
  });
  const A = Array.from({ length: m }, () => new Float64Array(m + 2));
  const dot = (a: Float64Array, b: Float64Array) => { let v = 0; for (let i = 0; i < n; i++) v += a[i]! * b[i]!; return v; };
  for (let i = 0; i < m; i++) { for (let j = 0; j <= i; j++) A[i]![j] = A[j]![i] = dot(cols[i]!, cols[j]!); A[i]![i]! *= 1 + 1e-6; A[i]![m] = dot(cols[i]!, target[0]!); A[i]![m + 1] = dot(cols[i]!, target[1]!); }
  for (let i = 0; i < m; i++) {
    let p = i; for (let r = i + 1; r < m; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[p]![i]!)) p = r;
    [A[i], A[p]] = [A[p]!, A[i]!];
    for (let r = i + 1; r < m; r++) { const q = A[r]![i]! / A[i]![i]!; if (q) for (let c = i; c < m + 2; c++) A[r]![c]! -= q * A[i]![c]!; }
  }
  const x = [new Float64Array(m), new Float64Array(m)];
  for (let s = 0; s < 2; s++) for (let i = m - 1; i >= 0; i--) { let v = A[i]![m + s]!; for (let c = i + 1; c < m; c++) v -= A[i]![c]! * x[s]![c]!; x[s]![i] = v / A[i]![i]!; }
  const rest = target.map((t, s) => { const r = t.slice(); cols.forEach((col, k) => { const g = x[s]![k]!; for (let i = 0; i < n; i++) r[i]! -= g * col[i]!; }); return r; });
  return { x, rest };
}
const modes: Mode[] = [], whole = power(target);
let state = { x: [new Float64Array(0), new Float64Array(0)], rest: target };
while (modes.length < Number(many)) { modes.push(next(state.rest)); state = solve(modes); if (modes.length % 10 === 0) console.error(`${modes.length} modes leave ${(10 * Math.log10(power(state.rest) / whole)).toFixed(1)} dB`); }
const table = modes.map(({ f, d }, k) => ({ f, t60: (6.91 / d) * 1000, l: [state.x[0]![2 * k]!, state.x[0]![2 * k + 1]!], r: [state.x[1]![2 * k]!, state.x[1]![2 * k + 1]!] })).sort((a, b) => a.f - b.f);
const size1 = (m: (typeof table)[0]) => Math.hypot(...m.l, ...m.r), loud = Math.max(...table.map(size1));
for (const m of table) console.log(`${m.f.toFixed(0).padStart(6)} Hz ${m.t60.toFixed(1).padStart(7)} ms ${(20 * Math.log10(size1(m) / loud)).toFixed(1).padStart(6)} dB  L/R ${(20 * Math.log10(Math.hypot(...m.l) / Math.hypot(...m.r))).toFixed(1)}`);
if (out) writeFileSync(out, JSON.stringify(table));
