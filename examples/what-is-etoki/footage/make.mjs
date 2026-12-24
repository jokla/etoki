/**
 * Makes ../assets/styles.mp4: a product, a pipeline and cards in one picture (scripts/looks.yaml),
 * which one Style after another sweeps across, until all nine stand side by side in it as slanted
 * strips, which slide on for a while. What moves goes on moving, for every Style is rendered over the whole time. Needs ffmpeg
 * and a build of Etoki (npm run build). Drawn on the graphics card, so the file differs a little
 * between machines. From the repo root:
 *
 *   node examples/what-is-etoki/footage/make.mjs
 *
 * The Script shows the names of the Styles: keep its Cues in step with ORDER, SWEEPS and FAN.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** In the order they sweep in; at the end from the right to the left, each beside one that it stands out from. */
const ORDER = ['sketch', 'aurora', 'papercut', 'blueprint', 'diorama', 'overprint', 'transit', 'watercolour', 'plain'];
/** When the second Style and those after it begin to sweep in, and how long each takes. */
const [SWEEPS, SWEEP] = [[1.6, 2.7, 3.8, 4.9], 0.9];
/** When the strips begin to come in from both sides, how long each takes, and when the film ends. */
const [FAN, CLOSE, END] = [6, 1.4, 11.5];
/** Then the strips slide on, by so many of them, in this time. */
const [SLIDE, SLIDING] = [3, 3.4];
const [W, H, FPS] = [1920, 570, 30];
/** How far a strip leans over its height, and the white line between two. */
const [LEAN, LINE] = [190, 6];

const root = import.meta.dirname;
const work = mkdtempSync(join(tmpdir(), 'etoki-styles-'));
const settings = join(root, 'etoki.yaml');
const written = readFileSync(settings, 'utf8');
const done = async (child, name) => {
  let said = '';
  child.stderr.on('data', (data) => (said += data));
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error(`${name}\n${said}`);
};

try {
  for (const style of ORDER) {
    writeFileSync(settings, written.replace(/style: .*/, `style: ${style}`));
    await done(spawn(process.execPath, [join(root, '../../../dist/etoki.mjs'), 'render', join(root, 'scripts/looks.yaml'), '--gpu', '--no-captions', '--only', 'video', '--out', join(work, style)]), style);
  }
} finally {
  writeFileSync(settings, written);
}

const SPAN = W + LEAN;
const ease = (x) => ((p) => p * p * (3 - 2 * p))(Math.min(1, Math.max(0, x)));
/** Where the front between Style k - 1, on its right, and Style k, on its left, is at a time: 0 on the left to SPAN on the right. */
function front(k, time) {
  const swept = SWEEPS[k - 1] === undefined ? 0 : SPAN * ease((time - SWEEPS[k - 1]) / SWEEP);
  const rest = SPAN * (1 - k / ORDER.length);
  // Those furthest in start first, so that the strips open like a fan.
  const late = (SWEEPS[k - 1] === undefined ? k - SWEEPS.length - 1 : SWEEPS.length - k) * 0.12;
  return swept + (rest - swept) * ease((time - FAN - late) / CLOSE) + (SPAN / ORDER.length) * SLIDE * ease((time - FAN - CLOSE - 0.1) / SLIDING);
}

/** The frames of a film, one after another. */
async function* frames(style) {
  const size = W * H * 3;
  const child = spawn('ffmpeg', ['-v', 'error', '-i', join(work, style, 'looks.mp4'), '-vf', `crop=${W}:${H}:0:0`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  let [parts, held] = [[], 0];
  for await (const data of child.stdout) {
    parts.push(data);
    held += data.length;
    if (held < size) continue;
    let all = Buffer.concat(parts);
    for (; all.length >= size; all = all.subarray(size)) yield all.subarray(0, size);
    [parts, held] = [[all], all.length];
  }
}

const films = ORDER.map(frames);
const out = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-g', '30', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709', '-movflags', '+faststart', join(root, '../assets/styles.mp4')]);
const ended = done(out, 'ffmpeg');
for (let n = 0; n < END * FPS; n++) {
  const pictures = await Promise.all(films.map(async (film) => (await film.next()).value));
  const frame = Buffer.alloc(W * H * 3, 255);
  // Those that slide out on the right come in again on the left.
  const strips = Array.from({ length: ORDER.length + SLIDE }, (_, k) => k);
  const fronts = [2 * SPAN, ...strips.slice(1).map((k) => front(k, n / FPS)), -LINE];
  for (let y = 0; y < H; y++) {
    const shift = LEAN * (1 - y / H);
    strips.forEach((k) => {
      // Between its own front, on its right, and the next one's.
      const from = Math.max(0, Math.round(fronts[k + 1] - LEAN + shift + LINE / 2));
      const to = Math.min(W, Math.round(fronts[k] - LEAN + shift - LINE / 2));
      if (to > from) pictures[k % ORDER.length].copy(frame, (y * W + from) * 3, (y * W + from) * 3, (y * W + to) * 3);
    });
  }
  if (!out.stdin.write(frame)) await once(out.stdin, 'drain');
}
out.stdin.end();
await ended;
await Promise.all(films.map((film) => film.return()));
rmSync(work, { recursive: true, force: true });
