/** Mixing sound as plain samples, so the result does not depend on a browser's audio engine. */

/** Zero crossings of the filter on each side of a sample: enough that nothing audible folds over. */
const REACH = 16;

/** `length` samples of `input` at another rate, by band-limited (windowed sinc) interpolation. */
export function resample(input: Float32Array, fromRate: number, toRate: number, length: number): Float32Array {
  const out = new Float32Array(length);
  if (fromRate === toRate) {
    out.set(input.subarray(0, length));
    return out;
  }
  const divisor = gcd(fromRate, toRate);
  const step = fromRate / divisor;
  const phases = toRate / divisor;
  // Going down in rate, what the new rate cannot hold is filtered out.
  const cutoff = Math.min(1, toRate / fromRate);
  const half = Math.ceil(REACH / cutoff);
  // The filter only depends on where between two input samples an output sample falls, which repeats.
  const filters = Array.from({ length: phases }, (_, phase) => {
    const taps = new Float32Array(2 * half);
    let sum = 0;
    for (let t = 0; t < taps.length; t++) {
      const x = (t - half + 1 - phase / phases) * cutoff;
      const window = Math.abs(x) < REACH ? 0.5 + 0.5 * Math.cos((Math.PI * x) / REACH) : 0;
      taps[t] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * window;
      sum += taps[t]!;
    }
    return taps.map((v) => v / sum);
  });
  for (let n = 0; n < length; n++) {
    const taps = filters[(n * step) % phases]!;
    const first = Math.floor((n * step) / phases) - half + 1;
    let value = 0;
    for (let t = Math.max(0, -first); t < taps.length && first + t < input.length; t++) value += taps[t]! * input[first + t]!;
    out[n] = value;
  }
  return out;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Add `sound` to `track` from sample `at` on, never beyond full scale. */
export function addTo(track: Float32Array, sound: Float32Array, at: number, gain = 1): void {
  for (let i = Math.max(0, -at); i < sound.length && at + i < track.length; i++) track[at + i] = Math.max(-1, Math.min(1, track[at + i]! + sound[i]! * gain));
}

/** Fade the first or last `length` samples, so that a cut does not click. */
export function fade(sound: Float32Array, length: number, edges: { start: boolean; end: boolean }): void {
  const n = Math.min(length, Math.floor(sound.length / 2));
  for (let i = 0; i < n; i++) {
    if (edges.start) sound[i]! *= i / n;
    if (edges.end) sound[sound.length - 1 - i]! *= i / n;
  }
}
