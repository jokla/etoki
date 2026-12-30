/** Things that ring when they are struck, as the sum of the ways they can vibrate. */
import { bell, chance } from '../styles/chance.ts';
import { cos, exp, fromDb, sin, TAU } from './maths.ts';

/** Samples per second of everything in here. */
export const RATE = 48000;

export type Sides = [left: Float64Array, right: Float64Array];
export const silence = (seconds: number): Sides => [new Float64Array(Math.round(seconds * RATE)), new Float64Array(Math.round(seconds * RATE))];

/** One way a thing vibrates. */
export interface Mode {
  hz: number;
  /** Seconds until it is 60 dB down. */
  t60: number;
  gain: number;
  /** How much louder it is on the right than on the left, −1 to 1: each part of a thing sends its sound its own way. */
  side: number;
  /** Where in its swing the blow finds it, and how much later that is heard on the right, in radians. */
  phase: number;
  lag: number;
}

/** Add to `out` what `modes` sound like when `force` acts on them, one value for every sample. */
export function ring(out: Sides, force: Float64Array, modes: readonly Mode[], gain = 1): void {
  const [left, right] = out, n = left.length;
  let first = 0;
  while (first < force.length && force[first] === 0) first++;
  for (const m of modes) {
    if (m.hz >= RATE / 2) continue;
    const keep = exp(-6.907755278982137 / (m.t60 * RATE)), w = (TAU * m.hz) / RATE, c = keep * cos(w), s = keep * sin(w);
    const l = gain * m.gain * (1 - m.side), r = gain * m.gain * (1 + m.side);
    const lc = l * cos(m.phase), ls = l * sin(m.phase), rc = r * cos(m.phase + m.lag), rs = r * sin(m.phase + m.lag);
    // Long after the last push nothing is left to hear.
    const end = Math.min(n, force.length + Math.ceil(m.t60 * 2 * RATE));
    let x = 0, y = 0;
    for (let i = first; i < end; i++) {
      const v = x * c - y * s + (i < force.length ? force[i]! : 0);
      y = x * s + y * c;
      x = v;
      left[i]! += x * lc + y * ls;
      right[i]! += x * rc + y * rs;
    }
  }
}

/** Take the deep out of `out`: a thing smaller than the waves of a pitch moves the air around it instead of sounding. */
export function small(out: Sides, hz: number): void {
  const w = (TAU * hz) / RATE, k = exp(-w);
  for (const x of out) {
    for (let pass = 0; pass < 2; pass++) {
      let before = 0, y = 0;
      for (let i = 0; i < x.length; i++) { const v = x[i]!; y = k * (y + v - before); before = v; x[i] = y; }
    }
  }
}

/** Round off what stands out above `from` (a part of the highest peak), as the membrane of a microphone does. */
export function rounded(out: Sides, from: number): void {
  let top = 0;
  for (const x of out) for (const v of x) top = Math.max(top, Math.abs(v));
  const knee = from * top, room = top - knee;
  for (const x of out) for (let i = 0; i < x.length; i++) {
    const over = Math.abs(x[i]!) - knee;
    if (over > 0) x[i] = Math.sign(x[i]!) * (knee + over / (1 + over / room));
  }
}

/** What a body is made of, in the numbers that measurements of real ones agree on. */
export interface Body {
  /** Its lowest and highest mode, and how many lie between, evenly in Hz as in a plate. */
  from: number;
  to: number;
  count: number;
  /** Seconds to 60 dB down at 1 kHz; higher modes die sooner, by this power of their frequency. */
  t60: number;
  damping: number;
  /** dB per octave above `knee` Hz. */
  tilt: number;
  knee: number;
}

/** 2^x, 10^x and the like for any base, through the exponential. `log` is that of the base. */
const power = (log: number, x: number) => exp(log * x);
/** The natural logarithm, by Newton's steps on exp(): only for setting things up. */
export function log(x: number): number {
  let y = 0;
  while (x > 2) { x /= 2; y += 0.6931471805599453; }
  while (x < 1) { x *= 2; y -= 0.6931471805599453; }
  let v = x - 1;
  for (let i = 0; i < 6; i++) v -= 1 - x * exp(-v);
  return y + v;
}

/** A body of its own for every `key`, all of the same make. */
export function body(key: string, { from, to, count, t60, damping, tilt, knee }: Body): Mode[] {
  const random = chance(key), apart = (to - from) / count;
  return Array.from({ length: count }, (_, i) => {
    const hz = from + apart * (i + random()), octaves = Math.max(0, log(hz / knee) / 0.6931471805599453);
    return {
      hz,
      t60: t60 * power(-damping, log(hz / 1000)) * exp(0.5 * bell(random)),
      gain: fromDb(tilt * octaves + 9 * bell(random)),
      side: 0.35 * bell(random),
      phase: TAU * random(),
      // Two ears, or microphones, hear low sounds alike and high ones each in its own way.
      lag: Math.min(1, hz / 3000) * 2 * bell(random),
    };
  });
}
