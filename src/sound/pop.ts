/**
 * `pop`: a hollow that is shut and under pressure opens, as when a finger leaves the neck of a small bottle or lips part.
 * The air in the neck is a plug that swings on the air in the hollow (Helmholtz). While the neck opens the plug can move
 * more freely, so the pitch climbs, and its first swings are so fast that they tear off into a jet, which costs them most
 * of their force: that is why it is a pop and not a ping.
 */
import { bell, chance } from '../styles/chance.ts';
import { coarser, FINE } from './contact.ts';
import { exp } from './maths.ts';
import { body, RATE, ring, silence, small, type Sides } from './ring.ts';
import { room } from './room.ts';

export interface PopMake {
  /** Where the pitch ends up, in Hz, and seconds until it is there (to 63 %). */
  hz: number; opens: number;
  /** Seconds until a small swing is 60 dB down. */
  t60: number;
  /** How far the neck has opened when the air breaks through, as a part of its area. */
  crack: number;
  /** The pressure that is let go, in pascals: more of it, more jet. */
  pressure: number;
  /** The rush of the jet, and the snap of the rim as it lets go. */
  rush: number; snap: number;
  /** The hollow's own higher notes. */
  upper: number;
  room: number;
}
export const POP: PopMake = { hz: 720, opens: 0.0024, t60: 0.062, crack: 0.02, pressure: 580, rush: 0.05, snap: 0.005, upper: 0.012, room: 0.14 };

const AIR = 1.2, SOUND = 343;
/** The neck: its length and radius when open, in metres. The hollow's size follows from the pitch. */
const NECK = 0.008, RADIUS = 0.006;
const BREAKS = 0.004;
/** When it is loudest, in seconds into the sound. */
export const popLands = ({ opens }: PopMake = POP) => BREAKS + Math.min(0.004, opens * 0.5);

export function popSound(take: number, make = POP): Sides {
  const random = chance(`pop ${take}`), some = (by: number) => exp(by * bell(random)), seconds = 0.32, n = Math.round(seconds * RATE);
  const area = Math.PI * RADIUS * RADIUS, plug = (open: number) => NECK + 1.7 * RADIUS * Math.sqrt(open);
  const w = 2 * Math.PI * make.hz * some(0.03), hollow = (SOUND * SOUND * area) / (w * w * plug(1)), opens = make.opens * some(0.15);
  const fine = new Float64Array(n * FINE), dt = 1 / (RATE * FINE), rushes = new Float64Array(n * FINE), damping = 13.8 / make.t60;
  const step = exp(-dt / opens);
  let shut = 1 - make.crack, flow = 0, pressure = make.pressure * some(0.1), gust = 0;
  for (let i = Math.round(BREAKS / dt); i < fine.length; i++) {
    shut *= step;
    const open = 1 - shut, a = area * open, speed = flow / a;
    const push = pressure - 0.5 * AIR * speed * Math.abs(speed), change = (a / (AIR * plug(open))) * push - damping * flow;
    flow += change * dt;
    pressure -= ((AIR * SOUND * SOUND) / hollow) * flow * dt;
    // What is heard from afar is how fast the flow changes.
    fine[i] = change * 0.02;
    gust += 0.3 * (2 * random() - 1 - gust);
    rushes[i] = gust * (speed / 30) * (speed / 30) * Math.abs(speed / 30);
  }
  const out = silence(seconds), swing = coarser(fine, n), rush = coarser(rushes, n);
  for (let i = 0; i < n; i++) { const v = swing[i]! + make.rush * rush[i]!; out[0]![i] = v; out[1]![i] = v; }
  // The hollow's higher notes hear the same air, and the rim snaps back once.
  const hz = make.hz;
  ring(out, swing, [[3.4, 1, 0.02], [5.2, 0.7, 0.014], [7.9, 0.45, 0.01]].map(([times, gain, t60], k) => ({ hz: hz * times! * some(0.05), t60: t60!, gain: gain! * some(0.3), side: k % 2 ? 0.2 : -0.2, phase: 6 * random(), lag: 0.5 * bell(random) })), make.upper);
  const rim = new Float64Array(n);
  rim[Math.round(BREAKS * RATE)] = 1;
  ring(out, rim, body('pop rim', { from: 900, to: 12000, count: 60, t60: 0.012, damping: 0.3, tilt: -4, knee: 3000 }).map((m) => ({ ...m, gain: m.gain * some(0.5) })), make.snap);
  small(out, 160);
  return room(out, make.room);
}
