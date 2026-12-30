/**
 * `tick`: a small block of wood, slit so that it is hollow, tapped with the tip of a stick. The block sounds one note for
 * a few hundredths of a second; its many higher ways to vibrate give the tap its grain and are gone at once.
 */
import { bell, chance } from '../styles/chance.ts';
import { blows } from './contact.ts';
import { exp } from './maths.ts';
import { body, ring, silence, small, type Mode, type Sides } from './ring.ts';
import { room } from './room.ts';

/** When the stick lands, in seconds into the sound. */
export const TICK_LANDS = 0.004;

export interface TickMake {
  /** The block's note, in Hz, and seconds until it is 60 dB down. */
  hz: number; t60: number;
  /** The next notes of the block beside the first, and how much sooner they are gone. */
  upper: number; sooner: number;
  /** The grain of the wood: how strong, how long at 1 kHz, and its dB per octave above 3 kHz. */
  grain: number; grainT60: number; grainTilt: number;
  /** The tip of the stick: harder is brighter. */
  hardness: number;
  room: number;
}
export const TICK: TickMake = { hz: 1560, t60: 0.08, upper: 0.074, sooner: 1, grain: 0.021, grainT60: 0.07, grainTilt: -4, hardness: 2e11, room: 0.2 };

export function tickSound(take: number, make = TICK): Sides {
  const out = silence(0.3), random = chance(`tick ${take}`), some = (by: number) => exp(by * bell(random));
  // The tip never meets the same spot twice, and what the block answers depends on where it is met.
  const blow = blows(TICK_LANDS + 0.02, { at: TICK_LANDS, gap: 0, speed: 0.6 * some(0.08), push: 0, stiffness: make.hardness * some(0.2), power: 1.5, loss: 0.4 });
  const hz = make.hz * some(0.012);
  const note = (times: number, gain: number, t60: number, side: number): Mode => ({ hz: hz * times, t60, gain: gain * some(0.2), side, phase: 4.71 + 0.3 * bell(random), lag: 0.35 * times * bell(random) });
  ring(out, blow, [
    note(1, 1, make.t60, 0.1), note(1.045, 0.35, make.t60 * 0.8, -0.2),
    note(2.03, make.upper, make.t60 * make.sooner, 0.25), note(2.86, make.upper * 0.7, make.t60 * make.sooner * 0.8, -0.3), note(4.1, make.upper * 0.5, make.t60 * make.sooner * 0.6, 0.2),
  ]);
  ring(out, blow, body('tick grain', { from: 1900, to: 14000, count: 80, t60: make.grainT60, damping: 0.5, tilt: make.grainTilt, knee: 3000 }).map((m) => ({ ...m, gain: m.gain * some(0.5), phase: m.phase + bell(random) })), make.grain);
  small(out, 200);
  return room(out, make.room);
}
