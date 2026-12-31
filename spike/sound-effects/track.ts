/** How one partial moves: node track.ts <file.wav> <Hz> [bandwidth Hz] : level and pitch of each side over time. */
import { onset } from './measure.ts';
import { RATE, readWav } from './wav.ts';

const [file, hz, wide = '60'] = process.argv.slice(2);
const s = readWav(file!), start = onset(s), f = Number(hz), half = Math.round(RATE / Number(wide));
const times = [-6, -3, 0, 2, 4, 6, 9, 12, 16, 20, 25, 30, 36, 42, 50, 60, 70, 85, 100, 130, 160, 200, 260, 330, 420, 550, 700];
const probe = (x: Float32Array, at: number) => {
  let re = 0, im = 0, sum = 0;
  for (let i = -half; i <= half; i++) {
    const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / half), n = at + i, v = (x[n] ?? 0) * w;
    re += v * Math.cos((2 * Math.PI * f * n) / RATE); im -= v * Math.sin((2 * Math.PI * f * n) / RATE); sum += w;
  }
  return [Math.hypot(re, im) / sum * 2, Math.atan2(im, re)] as const;
};
const rows = s.map((x) => times.map((ms) => {
  const at = start + Math.round((ms / 1000) * RATE), [a, p] = probe(x, at), [, q] = probe(x, at + 24);
  let d = q - p; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  return `${(20 * Math.log10(a + 1e-9)).toFixed(0)}/${((d * RATE) / 24 / 2 / Math.PI).toFixed(0)}`;
}));
console.log(`${file!.split('/').pop()} ${f} Hz`);
console.log('ms ' + times.map((t) => String(t).padStart(7)).join(''));
rows.forEach((r, i) => console.log((i ? 'R  ' : 'L  ') + r.map((v) => v.padStart(7)).join('')));
