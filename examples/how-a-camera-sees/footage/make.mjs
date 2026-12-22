/**
 * Makes the Footage the explainer plays, two videos, from one still of the pinwheel (../assets/pinwheel.mp4,
 * which Etoki renders: scripts/pinwheel.yaml). Needs ffmpeg. From the repo root:
 *
 *   node examples/how-a-camera-sees/footage/make.mjs
 *
 *   sensor.mp4   what the lenses throw on the sensor: the wheel spins, then the picture comes closer
 *                until its pixels show, each behind a red, green or blue filter
 *   develop.mp4  what arrives at the monitor: the same mosaic, coarse enough to see, which a line
 *                from left to right turns into the full picture
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const assets = join(import.meta.dirname, '../assets');
const [W, H, FPS] = [1024, 576, 30];
const ffmpeg = (args, input) => {
  const { status, stdout, stderr } = spawnSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 2 ** 31 });
  if (status !== 0) throw new Error(String(stderr));
  return stdout;
};
const still = ffmpeg(['-ss', '4', '-i', join(assets, 'pinwheel.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);

/** Where the middle of the wheel is in the still. */
const HUB = [512, 244];
/** The wheel fills more of the picture than in the still. */
const LARGER = 1.8;

/** The colour of the picture at a point, 0..W and 0..H, with the wheel turned by `angle`. */
function look(x, y, angle, out) {
  const [dx, dy] = [(x - W / 2) / LARGER, (y - H / 2) / LARGER];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const u = Math.min(W - 1.001, Math.max(0, HUB[0] + dx * cos + dy * sin));
  const v = Math.min(H - 1.001, Math.max(0, HUB[1] - dx * sin + dy * cos));
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j];
  const at = 3 * (j * W + i);
  for (let c = 0; c < 3; c++) out[c] = (still[at + c] * (1 - a) + still[at + 3 + c] * a) * (1 - b) + (still[at + 3 * W + c] * (1 - a) + still[at + 3 * W + 3 + c] * a) * b;
}

const FILTERS = [[255, 52, 48], [40, 214, 96], [48, 110, 255]];
/** Which filter a pixel of the sensor has: half of them green, as in the Bayer pattern (and ../assets/pixels.ts). */
const filterOf = (column, row) => ((column + row) % 2 === 0 ? 1 : row % 2 === 0 ? 0 : 2);
const smooth = (x) => ((p) => p * p * (3 - 2 * p))(Math.min(1, Math.max(0, x)));
const mix = (a, b, p) => a + (b - a) * p;

/** `pictureAt(time)` gives how to draw each point: (x, y, out) => void. */
function film(name, seconds, pictureAt) {
  const frames = Buffer.alloc(W * H * 3 * Math.round(seconds * FPS));
  const out = [0, 0, 0];
  let to = 0;
  for (let n = 0; n < seconds * FPS; n++) {
    const draw = pictureAt(n / FPS);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      draw(x + 0.5, y + 0.5, out);
      for (let c = 0; c < 3; c++) frames[to++] = Math.round(out[c]);
    }
  }
  ffmpeg(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-threads', '1', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709', '-movflags', '+faststart', join(assets, name)], frames);
}

/** The picture as the sensor has it: pixels `size` across, each as bright as the light its filter lets through. `gap` darkens the line between them. */
function mosaic(x, y, size, angle, gap, out) {
  const [column, row] = [Math.floor(x / size), Math.floor(y / size)];
  look((column + 0.5) * size, (row + 0.5) * size, angle, out);
  const c = filterOf(column, row);
  const light = 0.12 + 0.95 * (out[c] / 255) ** 1.5;
  const [u, v] = [Math.abs(x / size - column - 0.5), Math.abs(y / size - row - 0.5)];
  const edge = 1 - gap * smooth((Math.max(u, v) - 0.42) / 0.06);
  for (let i = 0; i < 3; i++) out[i] = Math.min(255, FILTERS[c][i] * light * edge);
}

const TURN = Math.PI / 2;

// Pixels 4 across in the picture, seen from ever closer; where it goes to, blades of several colours meet.
const [SPIN, DIVE, STAY] = [2, 3, 3];
const TO = [W / 2 + 22, H / 2 - 26];
const PIXEL = 4;
film('sensor.mp4', SPIN + DIVE + STAY, (time) => {
  const p = smooth((time - SPIN) / DIVE);
  const zoom = 32 ** p;
  // The wheel comes to rest as the picture comes closer: nobody could follow it from here.
  const t = Math.min(time, SPIN + DIVE / 2);
  const angle = TURN * (t <= SPIN ? t : SPIN + (t - SPIN) - (t - SPIN) ** 2 / DIVE);
  // The point stays where it is while everything around it grows, and drifts to the middle.
  const middle = [mix(W / 2, TO[0], 1 - (1 - p) / zoom), mix(H / 2, TO[1], 1 - (1 - p) / zoom)];
  const shown = smooth((zoom * PIXEL - 7) / 14);
  const other = [0, 0, 0];
  return (x, y, out) => {
    const [u, v] = [middle[0] + (x - W / 2) / zoom, middle[1] + (y - H / 2) / zoom];
    look(u, v, angle, out);
    if (shown === 0) return;
    mosaic(u, v, PIXEL, angle, 0.75, other);
    for (let c = 0; c < 3; c++) out[c] = mix(out[c], other[c], shown);
  };
});

const [RAW, WORK, CLEAR] = [2.8, 2.6, 6.6];
const COARSE = 12;
film('develop.mp4', RAW + WORK + CLEAR, (time) => {
  const angle = TURN * time;
  const line = mix(-20, W + 20, smooth((time - RAW) / WORK));
  return (x, y, out) => {
    if (x < line) look(x, y, angle, out);
    else mosaic(x, y, COARSE, angle, 0.45, out);
    const glow = Math.exp(-(((x - line) / 5) ** 2));
    for (let c = 0; c < 3; c++) out[c] = mix(out[c], 255, glow);
  };
});
