/**
 * `switch`: a toggle is pushed over its dead point; its spring throws it against the stop, where it bounces, and a
 * metal contact closes. What is heard is the housing and the panel ringing from those blows.
 */
import { bell, chance } from '../styles/chance.ts';
import { blows } from './contact.ts';
import { exp, fromDb } from './maths.ts';
import { body, RATE, ring, rounded, silence, small, type Mode, type Sides } from './ring.ts';
import { room } from './room.ts';

/** When the toggle lands, in seconds into the sound: the finger is heard a little before. */
export const SWITCH_LANDS = 0.026;

export interface SwitchMake {
  /** Hard plastic held by a finger: many modes that die at once. In numbers that recordings of switches have in common (spike/sound-effects). */
  skin: number; skinT60: number; skinDamping: number; skinTilt: number;
  /** The few parts that are free to ring on: spring, plate, screws. */
  lines: number; linesT60: number;
  /** The panel it sits in, which gives the blow its weight. */
  panel: number; panelT60: number;
  /** The metal contact. */
  leaf: number;
  hardness: number;
  room: number;
}
export const SWITCH: SwitchMake = { skin: 0.24, skinT60: 0.0125, skinDamping: -0.05, skinTilt: -0.8, lines: 0.026, linesT60: 0.16, panel: 0.38, panelT60: 0.15, leaf: 0.05, hardness: 6e10, room: 0.1 };

/** When the toggle's edges land, in ms after the first, and how hard. */
const EDGES = [[0, 0.62], [0.42, 0.7], [1.05, 0.6], [1.9, 0.48], [3.1, 0.3]] as const;
const PANEL = [[236, -4], [337, 0], [452, -7], [688, -11]] as const;

export function switchSound(take: number, make = SWITCH): Sides {
  const out = silence(0.42), random = chance(`switch ${take}`), some = (v: number, by: number) => v * exp(by * bell(random));
  const push = some(480, 0.12), gap = 0.0011;
  // From the dead point to the stop, falling freely.
  const flight = Math.sqrt((2 * gap) / push), free = SWITCH_LANDS - flight;
  const lever = blows(0.09, { at: free, gap, speed: 0, push, stiffness: some(make.hardness, 0.2), power: 1.5, loss: 2.2 });
  const leaf = blows(0.09, { at: SWITCH_LANDS + 0.0008, gap: 0.00025, speed: 0.35, push: 160, stiffness: 4e11, power: 1.5, loss: 3.5 });
  // The finger slides on the toggle: grains, more of them the faster it goes, and the contact opens as the toggle leaves.
  const finger = new Float64Array(lever.length), start = 0.004;
  for (let i = Math.round(start * RATE); i < free * RATE; i++) {
    const along = (i / RATE - start) / (free - start);
    if (random() < 0.02 + 0.1 * along) finger[i] = 0.02 * along * random() * random() * (random() < 0.5 ? -1 : 1);
  }
  finger[Math.round(free * RATE)] = 0.035;
  /** The same body, struck at another spot: its pitches stay, how strongly each answers does not. */
  const elsewhere = (modes: Mode[], by: number) => modes.map((m) => ({ ...m, gain: m.gain * exp(by * bell(random)), phase: m.phase + 6 * by * bell(random) }));
  const skin = elsewhere(body('switch skin', { from: 350, to: 17500, count: 170, t60: make.skinT60, damping: make.skinDamping, tilt: make.skinTilt, knee: 3000 }), 0.25);
  const lines = elsewhere(body('switch lines', { from: 900, to: 9500, count: 16, t60: make.linesT60, damping: 0.45, tilt: -2, knee: 2500 }), 0.25);
  const panel: Mode[] = PANEL.map(([hz, db], i) => ({ hz, t60: (make.panelT60 * 337) / hz, gain: fromDb(db), side: i % 2 ? 0.08 : -0.08, phase: 4.71, lag: 0.1 }));
  // A toggle is some millimetres wide and lands on one edge after another, so the blow is a short roll, not a single tick.
  for (const [ms, strength] of EDGES) {
    const late = Math.round((some(ms, 0.3) * RATE) / 1000), blow = new Float64Array(lever.length + late);
    blow.set(lever, late);
    ring(out, blow, elsewhere(skin, 0.6), make.skin * strength);
    ring(out, blow, elsewhere(lines, 0.3), make.lines * strength);
    ring(out, blow, panel, make.panel * strength);
  }
  ring(out, finger, skin, make.skin);
  ring(out, leaf, body('switch contact', { from: 2600, to: 13000, count: 24, t60: 0.06, damping: 0.6, tilt: -2, knee: 4000 }), make.leaf);
  small(out, 170);
  rounded(out, 0.4);
  return room(out, make.room);
}
