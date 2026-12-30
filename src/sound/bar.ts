/**
 * A bar of rosewood struck with yarn. Under it hangs a tube that takes up its note a little late and a little flat,
 * which is why a real one blooms after the blow instead of beeping.
 */
import { chance } from '../styles/chance.ts';
import { blows } from './contact.ts';
import { body, RATE, ring, silence, small, type Sides } from './ring.ts';
import { room } from './room.ts';

export interface BarMake {
  /** Hz of the two bars, and seconds between their blows. */
  notes: readonly [number, number]; apart: number;
  /** How hard the yarn is wound: harder is brighter. */
  hardness: number; speed: number;
  /** Seconds until a bar of 1000 Hz is 60 dB down; lower ones ring longer. */
  t60: number;
  /** The tube: its strength beside the bar, how flat it is, and how long it holds a note of 1000 Hz. */
  tube: number; flat: number; tubeT60: number;
  second: number; third: number; twist: number;
  /** The frame, the cord and the player's hand. */
  frame: number;
  room: number;
}

/** When the first bar of a phrase is struck, in seconds into the sound. */
export const STRIKES = 0.004;

/** One bar struck `at` seconds into `out`. */
export function strike(out: Sides, key: string, hz: number, at: number, firm: number, side: number, make: BarMake): void {
  const random = chance(key), some = (by: number) => 1 + by * (2 * random() - 1);
  // The yarn is on the bar for a few milliseconds.
  const blow = blows(at + 0.03, { at, gap: 0, speed: make.speed * firm * some(0.05), push: 0, stiffness: make.hardness * some(0.15), power: 2.5, loss: 0.35 });
  const t60 = (make.t60 * 1000) / hz, saw = 1 + 0.02 * (2 * random() - 1);
  const struck = silence(out[0].length / RATE);
  ring(struck, blow, [
    { hz, t60, gain: 1, side, phase: 4.71, lag: 0.05 },
    // A bar is cut to sound two octaves above itself; higher up it keeps what the saw left.
    { hz: hz * 3.98 * saw, t60: t60 * 0.17, gain: make.second, side: -side, phase: 4.4, lag: 0.5 },
    { hz: hz * 9.1 * saw, t60: t60 * 0.085, gain: make.third, side: side * 2, phase: 3.1, lag: 1.2 },
    { hz: hz * 2.17 * saw, t60: t60 * 0.2, gain: make.twist, side: side * 2, phase: 1, lag: 0.7 },
  ]);
  // The tube hears the bar and answers.
  const heard = Float64Array.from(struck[0], (v, i) => (v + struck[1]![i]!) * 0.5), tubeT60 = (make.tubeT60 * 1000) / hz;
  ring(struck, heard, [{ hz: hz * (1 - make.flat), t60: tubeT60, gain: (make.tube * 13.8) / (tubeT60 * RATE), side: side * 0.5, phase: 0, lag: 0.1 }]);
  for (let s = 0; s < 2; s++) for (let i = 0; i < out[s]!.length; i++) out[s]![i]! += struck[s]![i]!;
  ring(out, blow, body(`${key} frame`, { from: 110, to: 9500, count: 110, t60: 0.14, damping: 0.5, tilt: -3.5, knee: 500 }), make.frame);
}

/** Two bars, one after the other: `firm` is how firmly the second is struck beside the first. It is let ring, then ends over `fade` seconds. */
export function phrase(name: string, take: number, make: BarMake, { seconds, firm, fade }: { seconds: number; firm: number; fade: number }): Sides {
  const out = silence(seconds), random = chance(`${name} ${take}`);
  strike(out, `${name} ${take} 0`, make.notes[0], STRIKES, 1, -0.12, make);
  strike(out, `${name} ${take} 1`, make.notes[1], STRIKES + make.apart * (0.97 + 0.06 * random()), firm, 0.12, make);
  const n = out[0].length, end = Math.round(fade * RATE);
  for (const side of out) for (let i = 0; i < end; i++) { const w = i / end; side[n - 1 - i]! *= w * w * (3 - 2 * w); }
  small(out, 160);
  return room(out, make.room);
}
