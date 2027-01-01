/**
 * Working on sound as plain samples. Used in Node, in the render page and in the Presentation, so it depends on none of them,
 * and the same samples come out of each.
 */

/** Everything is made and mixed at this rate. */
export const RATE = 48000;

type Samples = Float32Array | Float64Array;

/** Left and right, equally long. */
export type Stereo = readonly [Float32Array, Float32Array];

export const silence = (length: number): Stereo => [new Float32Array(length), new Float32Array(length)];
export const samplesIn = (seconds: number): number => Math.round(seconds * RATE);
export const fromDb = (db: number): number => 10 ** (db / 20);
export const toDb = (level: number): number => 20 * Math.log10(Math.max(level, 1e-12));

/** From 0 to 1 along half a cosine: a change nobody hears begin or end. */
export const rise = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x));

export function scale(sound: Stereo, gain: number): void {
  for (const side of sound) for (let i = 0; i < side.length; i++) side[i]! *= gain;
}

/** Add `sound` to `track` from sample `at` on. Unlike `addTo` it may go beyond full scale, for the limiter comes last. */
export function mixInto(track: Stereo, sound: Stereo, at = 0, gain = 1): void {
  track.forEach((side, s) => {
    const from = sound[s]!;
    for (let i = Math.max(0, -at); i < from.length && at + i < side.length; i++) side[at + i]! += from[i]! * gain;
  });
}

/** `sound` higher by `semitones`, and shorter by as much; at most `length` samples of it. */
export function shiftPitch(sound: Stereo, semitones: number, length = Infinity): Stereo {
  if (semitones === 0) return [sound[0].subarray(0, length), sound[1].subarray(0, length)];
  const ratio = 2 ** (semitones / 12);
  const count = Math.max(1, Math.min(length, Math.floor((sound[0].length - 2) / ratio)));
  const shift = (side: Float32Array) => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const place = i * ratio;
      const before = Math.floor(place);
      out[i] = side[before]! + (side[before + 1]! - side[before]!) * (place - before);
    }
    return out;
  };
  return [shift(sound[0]), shift(sound[1])];
}

/** How much of a sound at `pan` (-1 left, 1 right) goes to each side, equally loud everywhere. */
export const panGains = (pan: number): readonly [number, number] => [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)];

/** Bring left and right nearer together: 1 leaves them, 0 makes both the same. */
export function narrow([left, right]: Stereo, width: number): void {
  for (let i = 0; i < left.length; i++) {
    const middle = (left[i]! + right[i]!) / 2;
    const side = ((left[i]! - right[i]!) / 2) * width;
    left[i] = middle + side;
    right[i] = middle - side;
  }
}

/** A filter of second order, or of first with `b2` and `a2` at 0. */
export type Biquad = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

/** A Butterworth filter, as the sections it is run in. */
export function butterworth(kind: 'low' | 'high', order: number, frequency: number): Biquad[] {
  const w = (2 * Math.PI * frequency) / RATE;
  const cos = Math.cos(w);
  const sections: Biquad[] = [];
  for (let k = 0; k < Math.floor(order / 2); k++) {
    const alpha = Math.sin(w) * Math.sin((Math.PI * (2 * k + 1)) / (2 * order) );
    const a0 = 1 + alpha;
    const side = kind === 'low' ? (1 - cos) / 2 : (1 + cos) / 2;
    sections.push([side / a0, (kind === 'low' ? 2 : -2) * (side / a0), side / a0, (-2 * cos) / a0, (1 - alpha) / a0]);
  }
  if (order % 2 === 1) {
    const k = Math.tan(w / 2);
    const b = kind === 'low' ? k / (1 + k) : 1 / (1 + k);
    sections.push([b, kind === 'low' ? b : -b, 0, (k - 1) / (k + 1), 0]);
  }
  return sections;
}

/** Lifts or lowers what is around `frequency` by `db`. */
export function peaking(frequency: number, q: number, db: number): Biquad {
  const a = 10 ** (db / 40);
  const w = (2 * Math.PI * frequency) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha / a;
  return [(1 + alpha * a) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha * a) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha / a) / a0];
}

/** Run `sound` through each section, in place. */
export function filter<T extends Samples>(sound: T, sections: readonly Biquad[]): T {
  for (const [b0, b1, b2, a1, a2] of sections) {
    let [s1, s2] = [0, 0];
    for (let i = 0; i < sound.length; i++) {
      const x = sound[i]!;
      const y = b0 * x + s1;
      s1 = b1 * x - a1 * y + s2;
      s2 = b2 * x - a2 * y;
      sound[i] = y;
    }
  }
  return sound;
}

/** How the ear weighs frequencies, by ITU-R BS.1770-4 at 48 kHz: a shelf for the head and a high-pass. */
const K_WEIGHTING: readonly Biquad[] = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  [1, -2, 1, -1.99004745483398, 0.99007225036621],
];

/** Loudness in LUFS (ITU-R BS.1770-4, gated) of `sound` between two samples; undefined when nothing can be heard, or it is shorter than 0.4 s. */
export function loudness(sound: Stereo, from = 0, to = sound[0].length): number | undefined {
  const [left, right] = sound.map((side) => filter(side.slice(from, to), K_WEIGHTING)) as [Float32Array, Float32Array];
  const block = samplesIn(0.4);
  const step = samplesIn(0.1);
  // The power of each tenth of a second, of which every block has four.
  const steps = new Float64Array(Math.floor(left.length / step));
  for (let s = 0; s < steps.length; s++) {
    let sum = 0;
    for (let i = s * step; i < (s + 1) * step; i++) sum += left[i]! * left[i]! + right[i]! * right[i]!;
    steps[s] = sum;
  }
  const powers: number[] = [];
  for (let s = 0; s + 4 <= steps.length; s++) powers.push((steps[s]! + steps[s + 1]! + steps[s + 2]! + steps[s + 3]!) / block);
  const lufs = (power: number) => -0.691 + 10 * Math.log10(power);
  const mean = (list: readonly number[]) => list.reduce((sum, p) => sum + p, 0) / list.length;
  const heard = powers.filter((p) => p > 0 && lufs(p) > -70);
  if (heard.length === 0) return undefined;
  const gate = lufs(mean(heard)) - 10;
  return lufs(mean(heard.filter((p) => lufs(p) > gate)));
}

/** Bring `sound` to a loudness, measured between two samples. Silence stays silence. */
export function setLoudness(sound: Stereo, target: number, from?: number, to?: number): void {
  const now = loudness(sound, from, to);
  if (now !== undefined) scale(sound, fromDb(target - now));
}

/** The filters that give the three values between two samples, at four times the rate. */
const BETWEEN = [1, 2, 3].map((quarter) => {
  const reach = 10;
  const taps = Float64Array.from({ length: 2 * reach }, (_, t) => {
    const x = t - reach + 1 - quarter / 4;
    return (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / reach));
  });
  const sum = taps.reduce((a, b) => a + b, 0);
  return taps.map((t) => t / sum);
});

/** The highest level around each sample, as a loudspeaker will reach it between samples too (measured at four times the rate). */
export function truePeaks(sound: Stereo): Float32Array {
  const peaks = new Float32Array(sound[0].length);
  for (const side of sound) {
    for (let i = 0; i < side.length; i++) {
      let peak = Math.abs(side[i]!);
      for (const taps of BETWEEN) {
        const first = i - taps.length / 2 + 1;
        let value = 0;
        for (let t = Math.max(0, -first); t < taps.length && first + t < side.length; t++) value += taps[t]! * side[first + t]!;
        if (value > peak) peak = value;
        else if (-value > peak) peak = -value;
      }
      if (peak > peaks[i]!) peaks[i] = peak;
    }
  }
  return peaks;
}

export const highest = (values: Float32Array): number => values.reduce((a, b) => (b > a ? b : a), 0);

/**
 * Hold every true peak under `ceiling` (dBTP), in place: turned down over the 5 ms before a peak, and up again in about 60 ms.
 * The gain is the least that any peak in the next 5 ms allows, averaged over the last 5 ms, so it is smooth and in time for each.
 */
export function limit(sound: Stereo, ceiling = -1.05): void {
  const most = fromDb(ceiling);
  const peaks = truePeaks(sound);
  if (highest(peaks) <= most) return;
  const reach = samplesIn(0.005);
  // Where the highest peaks ahead are, from the highest down.
  const queue = new Int32Array(peaks.length);
  let [head, tail] = [0, 0];
  const up = Math.exp(-1 / (0.06 * RATE));
  const wanted = new Float64Array(peaks.length);
  let gain = 1;
  let sum = 0;
  for (let i = 0, next = 0; i < peaks.length; i++) {
    for (; next < peaks.length && next < i + reach; next++) {
      while (tail > head && peaks[queue[tail - 1]!]! <= peaks[next]!) tail--;
      queue[tail++] = next;
    }
    while (queue[head]! < i) head++;
    const allowed = Math.min(1, most / Math.max(peaks[queue[head]!]!, 1e-12));
    gain = Math.min(allowed, 1 - up * (1 - gain));
    wanted[i] = gain;
    // Before the first sample it was as it is there, for a clip may begin in the middle of something loud.
    if (i === 0) sum = gain * reach;
    else sum += gain - wanted[Math.max(0, i - reach)]!;
    for (const side of sound) side[i]! *= sum / reach;
  }
}

/** A fast Fourier transform of `size` (a power of two), in place. */
export function fourier(size: number): (re: Float64Array, im: Float64Array) => void {
  const cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
  const sin = Float64Array.from({ length: size / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / size));
  const bits = Math.log2(size);
  const swapped = Uint32Array.from({ length: size }, (_, i) => {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    return r;
  });
  return (re, im) => {
    for (let i = 0; i < size; i++) {
      const j = swapped[i]!;
      if (j <= i) continue;
      const [r, m] = [re[i]!, im[i]!];
      re[i] = re[j]!;
      im[i] = im[j]!;
      re[j] = r;
      im[j] = m;
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (2 * half);
      for (let start = 0; start < size; start += 2 * half) {
        for (let k = 0; k < half; k++) {
          // One by one: this is where most of a Bed's time goes, and a pair in brackets takes three times as long.
          const c = cos[k * step]!;
          const s = sin[k * step]!;
          const a = start + k;
          const b = a + half;
          const x = re[b]!;
          const y = im[b]!;
          const r = x * c - y * s;
          const m = x * s + y * c;
          const u = re[a]!;
          const v = im[a]!;
          re[b] = u - r;
          im[b] = v - m;
          re[a] = u + r;
          im[a] = v + m;
        }
      }
    }
  };
}

/** Each side of `sound` as it sounds in a room, `echo` being what the room makes of one click. As long as `sound`. */
export function convolve(sound: Stereo, echo: Stereo): Stereo {
  const size = 2 ** Math.ceil(Math.log2(echo[0].length * 2));
  const block = size - echo[0].length + 1;
  const transform = fourier(size);
  // Both sides at once: left as the real part, right as the imaginary one.
  const [hl, hr] = echo.map((side) => {
    const [re, im] = [new Float64Array(size), new Float64Array(size)];
    re.set(side);
    transform(re, im);
    return { re, im };
  }) as [{ re: Float64Array; im: Float64Array }, { re: Float64Array; im: Float64Array }];
  const out = silence(sound[0].length);
  for (let at = 0; at < sound[0].length; at += block) {
    const [re, im] = [new Float64Array(size), new Float64Array(size)];
    re.set(sound[0].subarray(at, at + block));
    im.set(sound[1].subarray(at, at + block));
    transform(re, im);
    const [yr, yi] = [new Float64Array(size), new Float64Array(size)];
    for (let k = 0; k < size; k++) {
      const m = (size - k) % size;
      const [lr, li] = [(re[k]! + re[m]!) / 2, (im[k]! - im[m]!) / 2];
      const [rr, ri] = [(im[k]! + im[m]!) / 2, (re[m]! - re[k]!) / 2];
      const [ar, ai] = [lr * hl.re[k]! - li * hl.im[k]!, lr * hl.im[k]! + li * hl.re[k]!];
      const [br, bi] = [rr * hr.re[k]! - ri * hr.im[k]!, rr * hr.im[k]! + ri * hr.re[k]!];
      // The inverse is the transform with the parts exchanged.
      yi[k] = ar - bi;
      yr[k] = ai + br;
    }
    transform(yr, yi);
    for (let i = 0; i < size && at + i < out[0].length; i++) {
      out[0][at + i]! += yi[i]! / size;
      out[1][at + i]! += yr[i]! / size;
    }
  }
  return out;
}

/** Numbers from 0 to 1 that look random and are the same every time (mulberry32). */
export function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
