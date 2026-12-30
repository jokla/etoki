/**
 * Fits the numbers of an effect's make to recordings: node tune.ts <switch|transition|success|pop|tick|error> <seed> <seconds> <folder of recordings>
 * Only to the recordings named here, none of which are in the listening test.
 */
import { SWITCH, switchSound } from '../../src/sound/switch.ts';
import { TRANSITION, transitionSound } from '../../src/sound/transition.ts';
import { strike } from '../../src/sound/bar.ts';
import { ERROR } from '../../src/sound/error.ts';
import { POP, popSound } from '../../src/sound/pop.ts';
import { TICK, tickSound } from '../../src/sound/tick.ts';
import { SUCCESS } from '../../src/sound/success.ts';
import { silence, type Sides } from '../../src/sound/ring.ts';
import { room } from '../../src/sound/room.ts';
import { distance, profile } from './family.ts';
import { RATE, readWav, type Stereo } from './wav.ts';

const [effect, seed = '1', seconds = '25', folder] = process.argv.slice(2);
const floats = (s: Sides) => s.map((x) => Float32Array.from(x)) as Stereo;
const cut = (name: string, from = 0, to = 9): Stereo => readWav(`${folder}/${name}.wav`).map((x) => x.subarray(Math.round(from * RATE), Math.round(to * RATE))) as Stereo;
type Numbers = Record<string, number>;
/** The first moments of a short sound, in ms. */
const EARLY = [-6, -2, 0, 1.5, 3, 5, 8, 12, 18, 26, 38];
interface Task { start: Numbers; free: Record<string, [number, number]>; cost: (make: any) => number }

const tasks: Record<string, () => Task> = {
  switch: () => {
    const real = [cut('Model_D_-_Switch_1', 0.05, 0.4), cut('Model_D_-_Switch_4', 1.3), cut('Model_D_-_Switch_7', 0.02, 0.4), cut('Model_D_-_Switch_7', 0.47)].map((s) => profile(s, 'click'));
    return {
      start: SWITCH as unknown as Numbers,
      free: { skin: [0.02, 1], skinT60: [0.004, 0.06], skinDamping: [-0.3, 0.8], skinTilt: [-5, 5], lines: [0.003, 0.2], linesT60: [0.08, 0.45], panel: [0.02, 1], panelT60: [0.05, 0.3], leaf: [0.005, 0.3], hardness: [2e10, 2e12], room: [0.02, 0.6] },
      cost: (make) => { let d = 0; for (const take of [0, 1]) { const p = profile(floats(switchSound(take, make)), 'click'); for (const r of real) d += distance(p, r); } return d / 8; },
    };
  },
  transition: () => {
    const real = ['Gentle_Swish', 'Classic_Swish_1', 'Classic_Swish_3', 'Swish_3'].map((n) => profile(cut(n), 'whoosh'));
    return {
      start: TRANSITION as unknown as Numbers,
      free: { seconds: [0.12, 0.6], peak: [0.3, 0.6], speed: [6, 30], width: [0.001, 0.012], spread: [0.2, 1.4], tone: [0.05, 0.95], narrow: [2, 14], reach: [0.8, 14], gusts: [0.05, 1.2], near: [0.25, 1.2], room: [0.03, 0.4] },
      cost: (make) => { let d = 0; for (const take of [0, 1]) { const p = profile(floats(transitionSound(take, make)), 'whoosh'); for (const r of real) d += distance(p, r); } return d / 8; },
    };
  },
  success: () => {
    // Bars that the effect does not use: F4, B5 and F6 (the files' names are an octave low).
    const real = ([['F3', 349.2], ['B4', 988.1], ['F5', 1395.2]] as const).map(([n, hz]) => [hz, profile(cut(`Marimba_hit_Outrigger_${n}_med_01`), 'note')] as const);
    return {
      start: SUCCESS as unknown as Numbers,
      free: { hardness: [2e9, 1e13], t60: [0.7, 1.6], tube: [0.1, 40], flat: [0.002, 0.06], tubeT60: [0.02, 0.5], second: [0.05, 3], third: [0.02, 3], twist: [0.005, 0.4], frame: [0.002, 0.3], room: [0.03, 0.4] },
      cost: (make) => { let d = 0; for (const [hz, r] of real) { const out = silence(1.7); strike(out, `tune ${hz}`, hz, 0.004, 1, 0, make); d += distance(profile(floats(room(out, make.room)), 'note'), r); } return d / real.length; },
    };
  },
  pop: () => {
    // Each at its own pitch, so that only the manner of the pop is compared.
    const real = ([['crisp-mouth-pop', 880], ['mouth-bubble-pop-2', 640], ['cc_pop_s', 880], ['short-pop', 860]] as const).map(([n, hz]) => [hz, profile(cut(n), 'click', EARLY)] as const);
    return {
      start: POP as unknown as Numbers,
      free: { opens: [0.0008, 0.015], t60: [0.04, 0.2], crack: [0.02, 0.6], pressure: [100, 4000], rush: [0.002, 0.6], snap: [0.002, 0.4], upper: [0.005, 0.4], room: [0.03, 0.25] },
      cost: (make) => { let d = 0; for (const [hz, r] of real) for (const take of [0, 1]) d += distance(profile(floats(popSound(take, { ...make, hz })), 'click', EARLY), r); return d / real.length / 2; },
    };
  },
  tick: () => {
    // What comes later in these recordings is the hall.
    const real = ([['wood_click_pp_rr1', 1380], ['wood_click_mp', 1380], ['wood_click3_vl2', 1413], ['claves_mp', 2350]] as const).map(([n, hz]) => [hz, profile(cut(n), 'click', EARLY)] as const);
    return {
      start: TICK as unknown as Numbers,
      free: { t60: [0.03, 0.12], upper: [0.02, 1.5], sooner: [0.2, 1.2], grain: [0.005, 0.6], grainT60: [0.01, 0.12], grainTilt: [-14, 0], hardness: [2e8, 5e11], room: [0.05, 0.3] },
      cost: (make) => { let d = 0; for (const [hz, r] of real) for (const take of [0, 1]) d += distance(profile(floats(tickSound(take, { ...make, hz })), 'click', EARLY), r); return d / real.length / 2; },
    };
  },
  error: () => {
    // Bars around the two it uses: F4, which the test has only as another stroke, and G3.
    const real = ([['F3_med', 349.2], ['G2_med', 195.5], ['G2_soft', 195.5]] as const).map(([n, hz]) => [hz, profile(cut(`Marimba_hit_Outrigger_${n}_01`), 'note')] as const);
    return {
      start: ERROR as unknown as Numbers,
      free: { hardness: [2e9, 1e13], t60: [0.7, 1.6], tube: [0.1, 40], flat: [0.002, 0.06], tubeT60: [0.02, 0.5], second: [0.02, 3], third: [0.01, 3], twist: [0.005, 0.4], frame: [0.002, 0.3], room: [0.03, 0.25] },
      cost: (make) => { let d = 0; for (const [hz, r] of real) { const out = silence(1.7); strike(out, `tune ${hz}`, hz, 0.004, 1, 0, make); d += distance(profile(floats(room(out, make.room)), 'note'), r); } return d / real.length; },
    };
  },
};
const { start, free, cost } = tasks[effect!]!();
let a = Number(seed) * 7919;
const random = () => { a = (a * 48271) % 2147483647; return a / 2147483647; }, bell = () => random() + random() + random() + random() - 2;
const keys = Object.keys(free);
let best = { ...start }, low = cost(best), step = 0.35, tries = 0;
const first = low, until = Date.now() + Number(seconds) * 1000;
while (Date.now() < until) {
  const next = { ...best };
  for (const k of keys) if (random() < 0.4) { const [lo, hi] = free[k]!; const v = lo > 0 ? next[k]! * Math.exp(step * bell()) : next[k]! + (hi - lo) * step * 0.4 * bell(); next[k] = Math.max(lo, Math.min(hi, v)); }
  const c = cost(next);
  tries++;
  if (c < low) { low = c; best = next; step = Math.min(0.6, step * 1.15); } else step = Math.max(0.03, step * 0.985);
}
console.log(JSON.stringify({ cost: Number(low.toFixed(2)), first: Number(first.toFixed(2)), tries, best: Object.fromEntries(keys.map((k) => [k, Number(best[k]!.toPrecision(3))])) }));
