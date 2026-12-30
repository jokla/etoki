/** Blows: what pushes on a thing when a small mass is thrown against it, bounces and comes to rest. */
import { cos, sin } from './maths.ts';
import { RATE } from './ring.ts';

/** A blow lasts some 0.1 ms, a few samples, so the masses move in steps this much finer. */
export const FINE = 8;

export interface Thrown {
  /** Seconds into the sound when it is let go, and how far it then is from what it hits, in metres. */
  at: number;
  gap: number;
  /** Its speed then (m/s), and what keeps pushing it (m/s²). */
  speed: number;
  push: number;
  /** How hard the surfaces are: they give way more, and longer, when this is small. The power is 1.5 for hard round things and more for felt and yarn. */
  stiffness: number;
  power: 1.5 | 2.5;
  /** How much of the speed the surfaces swallow. */
  loss: number;
}

/**
 * The push on what is hit, per sample, for `seconds`; the area under a blow is the speed it takes away. What goes on
 * pushing when all has come to rest makes no sound and is left out.
 */
export function blows(seconds: number, { at, gap, speed, push, stiffness, power, loss }: Thrown): Float64Array {
  const n = Math.round(seconds * RATE), fine = new Float64Array(n * FINE), dt = 1 / (RATE * FINE);
  let x = -gap, v = speed;
  for (let i = Math.round(at / dt); i < fine.length; i++) {
    let force = 0;
    if (x > 0) {
      const root = Math.sqrt(x), give = power === 1.5 ? x * root : x * x * root;
      force = Math.max(0, stiffness * give * (1 + loss * v));
      fine[i] = (force - push) * dt;
    }
    v += (push - force) * dt;
    x += v * dt;
  }
  return coarser(fine, n);
}

/** Every eighth of `fine`, without what a slower rate cannot hold. */
export function coarser(fine: Float64Array, n: number): Float64Array {
  const reach = 12 * FINE, taps = new Float64Array(2 * reach + 1);
  let sum = 0;
  for (let i = -reach; i <= reach; i++) {
    const t = (Math.PI * i * 0.9) / FINE;
    taps[i + reach] = (i === 0 ? 1 : sin(t) / t) * (0.5 + 0.5 * cos((Math.PI * i) / (reach + 1)));
    sum += taps[i + reach]!;
  }
  const out = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let v = 0;
    for (let i = Math.max(-reach, -k * FINE); i <= reach && k * FINE + i < fine.length; i++) v += fine[k * FINE + i]! * taps[i + reach]!;
    out[k] = (v / sum) * FINE;
  }
  return out;
}
