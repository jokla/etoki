/**
 * `transition`: something light sweeps past, from one side to the other. The sound is what the air does behind each of
 * its many thin strands: eddies whose pitch follows the strand's speed (Strouhal's 0.2 · speed / width) and whose
 * strength grows with the power 2.5 of it. Every strand is heard by two ears, later and softer the further it is away.
 */
import { bell, chance } from '../styles/chance.ts';
import { cos, exp, sin } from './maths.ts';
import { RATE, silence, type Sides } from './ring.ts';
import { room } from './room.ts';

export interface TransitionMake {
  /** Seconds of the sweep, and the part of it before it is fastest. */
  seconds: number; peak: number;
  /** The tip's highest speed, in m/s. */
  speed: number;
  strands: number;
  /** The middle width of a strand in metres, and how much they differ (as a power of e). */
  width: number; spread: number;
  /** How much of the eddies' sound keeps to their pitch, and how narrowly. */
  tone: number; narrow: number;
  /** How far above that pitch the hiss of the wake reaches. */
  reach: number;
  /** How unevenly the air tears off. */
  gusts: number;
  /** Metres between the listener and the closest point of the sweep, and how far to the sides it goes. */
  near: number; wide: number;
  room: number;
}
export const TRANSITION: TransitionMake = { seconds: 0.36, peak: 0.5, speed: 17, strands: 28, width: 0.0053, spread: 0.39, tone: 0.95, narrow: 6, reach: 1.4, gusts: 0.5, near: 0.3, wide: 0.7, room: 0.3 };

const SOUND = 343, EARS = 0.09;
/** Pitches and places are worked out this often, in samples, and drawn as straight lines between. */
const STEP = 16;

/** A band around `hz`: a state-variable filter, which stays calm while its pitch moves (Zavalishin's form). */
function band() {
  let a = 0, b = 0;
  return (x: number, g: number, damping: number) => {
    const high = (x - (damping + g) * a - b) / (1 + g * (g + damping)), mid = a + g * high, low = b + g * mid;
    a = mid + g * high;
    b = low + g * mid;
    return damping * mid;
  };
}
const tuned = (hz: number) => { const w = (Math.PI * Math.min(hz, 20000)) / RATE; return sin(w) / cos(w); };

export function transitionSound(take: number, make = TRANSITION): Sides {
  const { seconds, peak } = make, total = seconds + 0.3, out = silence(total), n = out[0].length;
  const steps = Math.ceil((seconds * RATE) / STEP) + 1;
  // One swing: it gathers speed, passes, and slows down more gently. `turned` is how far it has come, 0 to 1.
  const pace = Float64Array.from({ length: steps }, (_, k) => {
    const t = (k * STEP) / RATE / seconds, u = t < peak ? t / peak : t < 1 ? 1 - (t - peak) / (1 - peak) : 0, s = sin((Math.PI / 2) * u);
    return s * s * s;
  });
  const turned = new Float64Array(steps);
  for (let k = 1; k < steps; k++) turned[k] = turned[k - 1]! + pace[k]!;
  const whole = turned[steps - 1]!;
  for (let s = 0; s < make.strands; s++) {
    const random = chance(`transition ${take} ${s}`);
    const along = 0.45 + 0.55 * Math.sqrt((s + random()) / make.strands), width = make.width * exp(make.spread * bell(random)), lag = 0.03 * bell(random), height = 0.12 * bell(random);
    const tone = band(), wake = band(), wakeHigh = band();
    const air = new Float64Array(n);
    let gust = 0, gustSlow = 0;
    const at = (k: number) => {
      const v = make.speed * along * pace[Math.min(steps - 1, k)]!;
      return { v, hz: Math.max(30, (0.2 * v) / width), strength: (v / 10) * (v / 10) * Math.sqrt(v / 10) };
    };
    let now = at(0), g = tuned(now.hz), gw = tuned(now.hz * 1.6), gh = tuned(now.hz * make.reach);
    for (let k = 0; k < steps - 1; k++) {
      const next = at(k + 1), h = tuned(next.hz), hw = tuned(next.hz * 1.6), hh = tuned(next.hz * make.reach);
      gust += 0.05 * (2 * random() - 1 - gust); gustSlow += 0.012 * (2 * random() - 1 - gustSlow);
      const uneven = exp(make.gusts * (6 * gust + 9 * gustSlow));
      for (let j = 0; j < STEP; j++) {
        const i = k * STEP + j, w = j / STEP, mix = (a: number, b: number) => a + (b - a) * w;
        if (i >= n) break;
        const x = 2 * random() - 1;
        air[i] = uneven * mix(now.strength, next.strength) * (make.tone * 1.8 * tone(x, mix(g, h), 1 / make.narrow) + (1 - make.tone) * (wake(x, mix(gw, hw), 1.6) + 0.55 * wakeHigh(x, mix(gh, hh), 1.9)));
      }
      now = next; g = h; gw = hw; gh = hh;
    }
    // Where it is, seen from each ear: it comes from the left and leaves to the right.
    for (let ear = 0; ear < 2; ear++) {
      const side = out[ear]!, place = (k: number) => {
        const turn = Math.max(0, Math.min(1, turned[Math.max(0, Math.min(steps - 1, k))]! / whole + lag)), angle = (turn - 0.5) * 2.2;
        const x = make.wide * along * sin(angle) - (ear ? EARS : -EARS), y = make.near + 0.35 * (1 - along * cos(angle));
        const far = Math.sqrt(x * x + y * y + height * height);
        // The head shades the far ear, high sounds above all; one number for the level is enough here.
        const shade = 1 + (0.45 * (ear ? x : -x)) / far;
        return [(far / SOUND) * RATE, (0.5 * shade) / far] as const;
      };
      let [late, loud] = place(0);
      for (let k = 0; k * STEP < n; k++) {
        const [late2, loud2] = place(k + 1);
        for (let j = 0; j < STEP && k * STEP + j < n; j++) {
          const w = j / STEP, p = k * STEP + j - (late + (late2 - late) * w), i = Math.floor(p), f = p - i;
          if (i < 1 || i + 2 >= n) continue;
          // Between samples along a cubic, so that moving does not dull the sound.
          const a = air[i - 1]!, b = air[i]!, c = air[i + 1]!, d = air[i + 2]!;
          side[k * STEP + j]! += (loud + (loud2 - loud) * w) * (b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))));
        }
        late = late2; loud = loud2;
      }
    }
  }
  return room(out, make.room);
}
/** When it is loudest, in seconds into the sound. */
export const transitionPasses = ({ seconds, peak }: TransitionMake = TRANSITION) => seconds * peak + 0.002;
