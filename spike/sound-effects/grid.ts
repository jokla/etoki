/** Level of a sound in wide bands over time: node grid.ts <file.wav> [from ms before the peak] [step ms] [rows] */
import { inBands, onset, spectrum } from './measure.ts';
import { RATE, readWav } from './wav.ts';

const [file, before = '20', step = '4', rows = '40', from] = process.argv.slice(2);
const s = readWav(file!);
const edges = [60, 150, 300, 500, 800, 1200, 1800, 2700, 4000, 6000, 9000, 13000, 19000], n = 512;
const start = from === undefined ? onset(s) : Math.round(Number(from) * RATE);
console.log(`${file!.split('/').pop()}  onset ${((onset(s) / RATE) * 1000).toFixed(1)} ms of ${((s[0].length / RATE) * 1000).toFixed(0)}`);
console.log('    ms ' + edges.slice(0, -1).map((e) => String(e).padStart(6)).join('') + '   L-R');
for (let i = 0; i < Number(rows); i++) {
  const ms = -Number(before) + i * Number(step), at = start + Math.round((ms / 1000) * RATE) - n / 2;
  const [l, r] = s.map((x) => inBands(spectrum(x, at, n), n, edges)) as [Float64Array, Float64Array];
  const total = (x: Float64Array) => x.reduce((a, b) => a + b, 1e-14);
  console.log(ms.toFixed(1).padStart(6) + ' ' + Array.from(l, (v, b) => (10 * Math.log10(v + r[b]! + 1e-14)).toFixed(0).padStart(6)).join('') + (10 * Math.log10(total(l) / total(r))).toFixed(1).padStart(6));
}
