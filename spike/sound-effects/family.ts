/**
 * Does a made sound lie among the recorded ones? node family.ts <click|whoosh|note> real <files> made <files>
 * The distance between two sounds is how much their level differs, in dB, over 32 bands of hearing and time from the
 * onset on. It says how alike they are, not how good.
 */
import { BANDS, inBands, peak, spectrum } from './measure.ts';
import { RATE, readWav, type Stereo } from './wav.ts';

export const TIMES: Record<string, number[]> = {
  click: [-12, -6, -2, 0, 1.5, 3, 5, 8, 12, 18, 26, 38, 55, 80, 110],
  whoosh: Array.from({ length: 21 }, (_, i) => -100 + i * 15),
  note: [0, 3, 7, 12, 20, 32, 50, 80, 120, 180, 270, 400],
};
/** How far below the loudest a level still counts: above the noise of the recordings. */
const FLOOR: Record<string, number> = { click: -45, whoosh: -32, note: -48 };
export function profile(s: Stereo, kind: string, times = TIMES[kind]!): number[][] {
  const n = 512;
  let zero = 0;
  if (kind === 'whoosh') {
    // The middle of the loudest 40 ms.
    let sum = 0, best = 0; const w = 0.04 * RATE;
    for (let i = 0; i < s[0].length; i++) { sum += s[0][i]! ** 2 + s[1][i]! ** 2; if (i >= w) sum -= s[0][i - w]! ** 2 + s[1][i - w]! ** 2; if (sum > best) { best = sum; zero = i - w / 2; } }
  } else { const p = peak(s) * 0.3; zero = s[0].findIndex((v, i) => Math.abs(v) > p || Math.abs(s[1][i]!) > p); }
  // A click is over in a few milliseconds: its high bands are looked at more briefly, which their width allows.
  const quick = kind === 'click' ? 128 : n;
  const rows = times.map((ms) => {
    const at = zero + Math.round((ms / 1000) * RATE), sum = new Float64Array(BANDS.length - 1);
    for (const x of s) { const slow = inBands(spectrum(x, at - n / 2, n), n), fast = quick === n ? slow : inBands(spectrum(x, at - quick / 2, quick), quick); for (let b = 0; b < sum.length; b++) sum[b]! += BANDS[b]! > 2500 ? fast[b]! : slow[b]!; }
    return Array.from(sum);
  });
  const loud = Math.max(...rows.map((r) => r.reduce((x, y) => x + y, 0))), logs = rows.map((r) => r.map((v) => Math.max(FLOOR[kind]!, 10 * Math.log10(v / loud + 1e-9))));
  const flat = logs.flat(), mean = flat.reduce((x, y) => x + y, 0) / flat.length;
  return logs.map((r) => r.map((v) => v - mean));
}
export const distance = (a: number[][], b: number[][]) => Math.sqrt(a.reduce((sum, r, i) => sum + r.reduce((q, v, k) => q + (v - b[i]![k]!) ** 2, 0), 0) / (a.length * BANDS.length));

if (process.argv[1]?.includes('family')) {
  const [kind, ...rest] = process.argv.slice(2), split = rest.indexOf('made'), real = rest.slice(1, split), made = rest.slice(split + 1);
  const read = (arg: string) => { const [file, from, to] = arg.split('@'); const s = readWav(file!), cut = (x: Float32Array) => x.subarray(Math.round(Number(from ?? 0) * RATE), to ? Math.round(Number(to) * RATE) : undefined); return profile([cut(s[0]), cut(s[1])], kind!); };
  const R = real.map(read), M = made.map(read), name = (f: string) => f.split('/').pop()!.replace('.wav', '');
  const show = (label: string, d: number[]) => console.log(label.padEnd(30), 'nearest', Math.min(...d).toFixed(1), ' middle', d.sort((a, b) => a - b)[d.length >> 1]!.toFixed(1));
  R.forEach((r, i) => show(`real ${name(real[i]!)}`, R.flatMap((q, k) => (k === i ? [] : [distance(r, q)]))));
  M.forEach((m, i) => show(`MADE ${name(made[i]!)}`, R.map((q) => distance(m, q))));
}
