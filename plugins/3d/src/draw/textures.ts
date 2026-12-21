/** The patterns of surfaces, as pictures worked out here number by number, so they are the same everywhere. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Texture } from 'three';

/** Numbers 0..1 that look random but are always the same for a seed (mulberry32). */
function numbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function texture(pixels: Uint8Array, size: number): Texture {
  const made = new DataTexture(pixels, size, size);
  made.wrapS = made.wrapT = RepeatWrapping;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}

/** Each is made when first used, and once. */
const once = (make: () => Texture) => {
  let made: Texture | undefined;
  return () => (made ??= make());
};

/** Lines along the first axis, of many strengths; 0.5 (128) is none. */
export const streakTexture = once(() => {
  const size = 512;
  const random = numbers(7);
  const pixels = new Uint8Array(4 * size * size);
  const level = new Float32Array(size * size);
  // Scratches of all lengths, each on a line of its own.
  for (let i = 0; i < 9000; i++) {
    const y = Math.floor(random() * size);
    const start = Math.floor(random() * size);
    const length = Math.floor((0.1 + 0.9 * random() ** 2) * size);
    const depth = (random() - 0.5) * 0.5;
    for (let x = 0; x < length; x++) level[y * size + ((start + x) % size)]! += depth * Math.sin((Math.PI * x) / length);
  }
  for (let i = 0; i < level.length; i++) {
    const value = Math.round(255 * Math.min(1, Math.max(0, 0.5 + 0.5 * level[i]!)));
    pixels.set([value, value, value, 255], 4 * i);
  }
  return texture(pixels, size);
});

/** A circuit board. Red: tracks under the mask, green: bare metal, blue: white print. */
export const boardTexture = once(() => {
  const size = 1024;
  const cells = 64;
  const cell = size / cells;
  const random = numbers(11);
  const int = (n: number) => Math.floor(random() * n);
  const pixels = new Uint8Array(4 * size * size);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;

  /** Draw all pixels nearer than `radius` to the line from a to b, in cells, softened over a pixel. */
  const line = (channel: number, a: readonly [number, number], b: readonly [number, number], radius: number, value = 1) => {
    const [ax, ay, bx, by] = [a[0] * cell, a[1] * cell, b[0] * cell, b[1] * cell];
    const r = radius * cell;
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    for (let y = Math.floor(Math.min(ay, by) - r - 1); y <= Math.max(ay, by) + r + 1; y++) {
      for (let x = Math.floor(Math.min(ax, bx) - r - 1); x <= Math.max(ax, bx) + r + 1; x++) {
        const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length));
        const share = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))));
        const at = 4 * ((((y % size) + size) % size) * size + (((x % size) + size) % size)) + channel;
        pixels[at] = Math.round(pixels[at]! + (255 * value - pixels[at]!) * share);
      }
    }
  };
  const taken = new Uint8Array(cells * cells);
  const at = (x: number, y: number) => (((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells);
  const free = (x: number, y: number, w: number, h: number) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (taken[at(x + i, y + j)] !== 0) return false;
    return true;
  };
  const take = (x: number, y: number, w: number, h: number) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken[at(x + i, y + j)] = 1;
  };
  /** Ends of pads, where tracks may start, and the way they leave. */
  const starts: [number, number, number, number][] = [];

  // Footprints of chips: a frame in print between two rows of pads.
  for (let tries = 0, placed = 0; tries < 200 && placed < 7; tries++) {
    const [w, h] = [6 + 2 * int(4), 6 + int(4)];
    const [x, y] = [int(cells), int(cells)];
    if (!free(x - 2, y - 2, w + 4, h + 4)) continue;
    take(x - 1, y - 1, w + 2, h + 2);
    placed++;
    for (let i = 0; i <= w; i++) {
      line(1, [x + i, y - 0.3], [x + i, y + 0.6], 0.22);
      line(1, [x + i, y + h - 0.6], [x + i, y + h + 0.3], 0.22);
      starts.push([x + i, y - 1, 0, -1], [x + i, y + h + 1, 0, 1]);
      line(0, [x + i, y], [x + i, y - 1], 0.14);
      line(0, [x + i, y + h], [x + i, y + h + 1], 0.14);
    }
    const [l, r, t, b] = [x - 0.4, x + w + 0.4, y + 1.4, y + h - 1.4];
    line(2, [l, t], [r, t], 0.07);
    line(2, [r, t], [r, b], 0.07);
    line(2, [r, b], [l, b], 0.07);
    line(2, [l, b], [l, t], 0.07);
    line(2, [x + 0.5, t + 0.7], [x + 0.5, t + 0.7], 0.2);
  }
  // Small parts: two pads between two strokes of print.
  for (let tries = 0, placed = 0; tries < 400 && placed < 26; tries++) {
    const [x, y] = [int(cells), int(cells)];
    if (!free(x - 1, y - 1, 5, 3)) continue;
    take(x, y - 1, 3, 3);
    placed++;
    for (const dx of [0.4, 1.6]) for (const dy of [-0.2, 0.2]) line(1, [x + dx, y + dy], [x + dx, y + dy], 0.34);
    for (const dy of [-0.75, 0.75]) line(2, [x + 0.2, y + dy], [x + 1.8, y + dy], 0.06);
    starts.push([x - 1, y, -1, 0], [x + 3, y, 1, 0]);
    line(0, [x, y], [x - 1, y], 0.14);
    line(0, [x + 2, y], [x + 3, y], 0.14);
  }
  // Tracks: straight on, now and then at 45 degrees, until they meet something. Each ends in a hole through the board.
  for (const [x0, y0, dx0, dy0] of starts) {
    let [x, y, dx, dy] = [x0, y0, dx0, dy0];
    if (!free(x, y, 1, 1)) continue;
    take(x, y, 1, 1);
    const turn = random() < 0.5 ? 1 : -1;
    const [first, second] = [2 + int(7), 3 + int(9)];
    for (let i = 0; i < 40; i++) {
      if (i === first) [dx, dy] = dx0 === 0 ? [turn, dy0] : [dx0, turn];
      if (i === first + second) [dx, dy] = random() < 0.5 ? [dx0, dy0] : dx0 === 0 ? [turn, 0] : [0, turn];
      if (!free(x + dx, y + dy, 1, 1) || (dx !== 0 && dy !== 0 && !free(x + dx, y, 1, 1) && !free(x, y + dy, 1, 1)) || (i > first + second && random() < 0.05)) break;
      line(0, [x, y], [x + dx, y + dy], 0.14);
      x += dx;
      y += dy;
      take(x, y, 1, 1);
    }
    line(1, [x, y], [x, y], 0.32);
    line(1, [x, y], [x, y], 0.14, 0);
    line(0, [x, y], [x, y], 0.14, 0);
  }
  return texture(pixels, size);
});
