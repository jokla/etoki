/** The small, soft room that all effects are heard in, so that they belong together. */
import { exp } from './maths.ts';
import { RATE, type Sides } from './ring.ts';

/** Walls and table: seconds after the sound itself, and how loud, on the left and on the right. */
const NEAR: [number, number, number][] = [[0.0031, 0.3, 0.16], [0.0047, 0.12, 0.27], [0.0079, 0.2, 0.14], [0.0098, 0.1, 0.19], [0.0137, 0.13, 0.08], [0.0166, 0.06, 0.12]];
/** Paths through the room in samples; they share no factor, so their echoes never fall together. */
const PATHS = [397, 479, 563, 659, 743, 863, 977, 1097];
/** Seconds to 60 dB down. */
const T60 = 0.32;

/** Add the room to `dry`: `amount` is how loud it is beside the sound itself. */
export function room(dry: Sides, amount: number): Sides {
  const n = dry[0].length, out: Sides = [Float64Array.from(dry[0]), Float64Array.from(dry[1])];
  // Every surface takes more of the high sounds.
  const soft = dry.map((x) => { const y = new Float64Array(n); let a = 0; for (let i = 0; i < n; i++) { a += 0.45 * (x[i]! - a); y[i] = a; } return y; });
  for (const [seconds, l, r] of NEAR) {
    const late = Math.round(seconds * RATE);
    for (let i = late; i < n; i++) { out[0]![i]! += amount * l * (soft[0]![i - late]! + 0.6 * soft[1]![i - late]!); out[1]![i]! += amount * r * (soft[1]![i - late]! + 0.6 * soft[0]![i - late]!); }
  }
  const lines = PATHS.map((length) => ({ x: new Float64Array(length), at: 0, keep: exp((-6.907755278982137 * length) / (T60 * RATE)), low: 0 }));
  const heard = new Float64Array(PATHS.length);
  let lowL = 0, lowR = 0;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    lines.forEach((line, k) => {
      line.low += 0.42 * (line.x[line.at]! - line.low);
      heard[k] = line.low * line.keep;
      sum += heard[k]!;
    });
    let l = 0, r = 0;
    lines.forEach((line, k) => {
      const v = heard[k]!;
      if (k & 1) r += k & 2 ? v : -v; else l += k & 2 ? -v : v;
      line.x[line.at] = v - (2 / PATHS.length) * sum + (k & 1 ? soft[1]![i]! : soft[0]![i]!) * 0.35;
      line.at = line.at + 1 === line.x.length ? 0 : line.at + 1;
    });
    // A small room has no deep sound of its own.
    lowL += 0.02 * (l - lowL); lowR += 0.02 * (r - lowR);
    out[0]![i]! += amount * (l - lowL); out[1]![i]! += amount * (r - lowR);
  }
  return out;
}
