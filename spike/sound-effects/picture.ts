/** Pictures of sounds: level over time in dB, and pitch over time. node picture.ts <out.png> <seconds> <file.wav[@from s]>... */
import { execFileSync } from 'node:child_process';
import { peak, spectrum } from './measure.ts';
import { RATE, readWav } from './wav.ts';

const [out, length, ...files] = process.argv.slice(2);
const seconds = Number(length), W = 420, G = 780, H = 190, n = 1024, low = 60, high = 19000;
const pixels = Buffer.alloc((W + G) * H * files.length * 3, 18);
const put = (x: number, y: number, c: number[]) => { const i = (y * (W + G) + x) * 3; for (let k = 0; k < 3; k++) pixels[i + k] = c[k]!; };
const heat = (v: number) => { const t = Math.max(0, Math.min(1, v)); return [255 * Math.min(1, Math.max(0, t * 2.6 - 0.55)), 255 * Math.min(1, Math.max(0, t * 1.9 - 0.75)), 255 * Math.min(1, t < 0.45 ? t * 1.7 : Math.max(0.15, 1.45 - t * 1.6) + Math.max(0, t - 0.8) * 3)]; };
files.forEach((arg, row) => {
  const [file, from = '0'] = arg.split('@'), s = readWav(file!), start = Math.round(Number(from) * RATE), top = peak([s[0].subarray(start, start + seconds * RATE), s[1].subarray(start, start + seconds * RATE)]);
  for (let x = 0; x < W; x++) {
    const a = start + Math.floor((x / W) * seconds * RATE), b = start + Math.floor(((x + 1) / W) * seconds * RATE);
    s.forEach((side, c) => { let p = 0; for (let i = a; i < b; i++) p = Math.max(p, Math.abs(side[i] ?? 0)); const h = Math.max(0, 1 + (20 * Math.log10(p / top + 1e-9)) / 70) * (H / 2 - 4), mid = c ? H / 2 : H / 2 - 1; for (let y = 0; y < h; y++) put(x, Math.round(row * H + mid + (c ? y : -y)), c ? [240, 170, 90] : [120, 190, 250]); });
  }
  const grid: number[][] = [];
  let loud = 1e-20;
  for (let x = 0; x < G; x++) {
    const at = start + Math.round((x / G) * seconds * RATE), short = s.map((side) => spectrum(side, at - 128, 256)), long = s.map((side) => spectrum(side, at - n / 2, n));
    grid.push(Array.from({ length: H }, (_, y) => {
      const f = low * (high / low) ** (1 - y / H), fine = Math.max(0, Math.min(1, (3500 - f) / 2000));
      const pick = (p: Float64Array[], size: number) => p.reduce((sum, q) => { const k = (f * size) / RATE, i = Math.floor(k); return sum + q[i]! * (1 - k + i) + (q[i + 1] ?? 0) * (k - i); }, 0);
      const v = fine * pick(long, n) + (1 - fine) * pick(short, 256);
      loud = Math.max(loud, v);
      return v;
    }));
  }
  grid.forEach((column, x) => column.forEach((v, y) => put(W + x, row * H + y, heat(1 + (10 * Math.log10(v / loud + 1e-12)) / 75))));
  for (const f of [100, 1000, 10000]) for (let x = 0; x < G; x += 6) put(W + x, row * H + Math.round(H * (1 - Math.log(f / low) / Math.log(high / low))), [110, 110, 110]);
  for (let x = 0; x < W + G; x++) put(x, row * H, [70, 70, 70]);
});
const names = files.map((f, i) => `drawtext=text='${f.split('/').pop()!.replace(/[:']/g, '')}':x=6:y=${i * H + 5}:fontcolor=white:fontsize=14`).join(',');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W + G}x${H * files.length}`, '-i', '-', '-vf', names, '-frames:v', '1', out!], { input: pixels });
