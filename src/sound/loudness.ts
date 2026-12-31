/** Loudness after ITU-R BS.1770, at 48 kHz, in arithmetic that is the same everywhere. */
import { fromDb } from './maths.ts';
import { RATE } from './ring.ts';

type Sound = readonly [ArrayLike<number>, ArrayLike<number>];

function biquad(x: ArrayLike<number>, b0: number, b1: number, b2: number, a1: number, a2: number): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i]! + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** One side as the ear weighs it. */
export const weighted = (x: ArrayLike<number>) =>
  biquad(biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621);

/** The mean power of the loudest `seconds` (0.4 s is BS.1770's "momentary"); a shorter sound counts as if silence followed. */
export function loudestPower(sound: Sound, seconds = 0.4): number {
  const [l, r] = [weighted(sound[0]), weighted(sound[1])], w = Math.round(seconds * RATE);
  let sum = 0, best = 0;
  for (let i = 0; i < l.length; i++) {
    sum += l[i]! * l[i]! + r[i]! * r[i]!;
    if (i >= w) sum -= l[i - w]! * l[i - w]! + r[i - w]! * r[i - w]!;
    if (sum > best) best = sum;
  }
  return best / w;
}
/** What to multiply `sound` by so that its loudest 0.4 s are at `lufs`. */
export const gainTo = (sound: Sound, lufs: number) => fromDb(lufs + 0.691) / Math.sqrt(loudestPower(sound));
