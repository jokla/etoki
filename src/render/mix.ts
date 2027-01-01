/** Mixing sound as plain samples, so the result does not depend on a browser's audio engine. */
import { filter, fromDb, peaking, RATE, rise, setLoudness, type Stereo } from '../sound/dsp.ts';
import { beginsAt, type BedPlan, type Span } from '../sound/plan.ts';

/** Zero crossings of the filter on each side of a sample: enough that nothing audible folds over. */
const REACH = 16;

/** `length` samples of `input` at another rate, by band-limited (windowed sinc) interpolation. */
export function resample(input: Float32Array, fromRate: number, toRate: number, length: number): Float32Array {
  const out = new Float32Array(length);
  if (fromRate === toRate) {
    out.set(input.subarray(0, length));
    return out;
  }
  const divisor = gcd(fromRate, toRate);
  const step = fromRate / divisor;
  const phases = toRate / divisor;
  // Going down in rate, what the new rate cannot hold is filtered out.
  const cutoff = Math.min(1, toRate / fromRate);
  const half = Math.ceil(REACH / cutoff);
  // The filter only depends on where between two input samples an output sample falls, which repeats.
  const filters = Array.from({ length: phases }, (_, phase) => {
    const taps = new Float32Array(2 * half);
    let sum = 0;
    for (let t = 0; t < taps.length; t++) {
      const x = (t - half + 1 - phase / phases) * cutoff;
      const window = Math.abs(x) < REACH ? 0.5 + 0.5 * Math.cos((Math.PI * x) / REACH) : 0;
      taps[t] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * window;
      sum += taps[t]!;
    }
    return taps.map((v) => v / sum);
  });
  for (let n = 0; n < length; n++) {
    const taps = filters[(n * step) % phases]!;
    const first = Math.floor((n * step) / phases) - half + 1;
    let value = 0;
    for (let t = Math.max(0, -first); t < taps.length && first + t < input.length; t++) value += taps[t]! * input[first + t]!;
    out[n] = value;
  }
  return out;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Add `sound` to `track` from sample `at` on, never beyond full scale. */
export function addTo(track: Float32Array, sound: Float32Array, at: number, gain = 1): void {
  for (let i = Math.max(0, -at); i < sound.length && at + i < track.length; i++) track[at + i] = Math.max(-1, Math.min(1, track[at + i]! + sound[i]! * gain));
}

/** Fade the first or last `length` samples, so that a cut does not click. */
export function fade(sound: Float32Array, length: number, edges: { start: boolean; end: boolean }): void {
  const n = Math.min(length, Math.floor(sound.length / 2));
  for (let i = 0; i < n; i++) {
    if (edges.start) sound[i]! *= i / n;
    if (edges.end) sound[sound.length - 1 - i]! *= i / n;
  }
}

/** How loud the voice is, in LUFS, and what the Bed does around it: the ear's own choices, made before this code (spec, "The mix"). */
export const VOICE_LOUDNESS = -16;
export const PAUSE_LIFT = 2;
/** Down before the voice comes back, up after it stops, and up after its very last word, in seconds. */
export const DUCK = { down: 0.35, up: 1.2, last: 0.8 };
/** Under the voice, the Bed gives way where consonants are. */
export const GIVE_WAY = { frequency: 2200, q: 0.9, gain: -3.5 };
/** Under Footage that plays its own sound, in dB. */
export const UNDER_FOOTAGE = -6;
/** Under a Sound effect, in dB, and the seconds that the Bed takes to go down just before it and to come back after it: what is heard must not have to fight the music. */
export const UNDER_EFFECT = { gain: -9, down: 0.12, up: 0.9 };
/** Seconds in which the Bed is gone before Footage that plays alone, and back after it. */
export const ALONE = { gone: 1, back: 1.5 };

/** How much of a pause it is at `time`, from 0 (someone speaks) to 1. */
export function pauseAt({ pauses, lastWord }: Pick<BedPlan, 'pauses' | 'lastWord'>, time: number): number {
  if (time >= lastWord) return rise((time - lastWord) / DUCK.last);
  const pause = pauses.find((p) => time >= p.start && time < p.end);
  if (pause === undefined) return 0;
  return Math.min(rise((time - pause.start) / DUCK.up), 1 - rise((time - (pause.end - DUCK.down)) / DUCK.down));
}

/** What is left of the Bed at `time` for its silences and its end: a second to die away, back just before the first word, and nothing after the plan's end or before it begins. */
export function fadeAt({ silences, fadeStart, silent }: Pick<BedPlan, 'silences' | 'fadeStart' | 'silent'>, time: number): number {
  let gain = 1 - rise((time - fadeStart) / (silent - fadeStart));
  const from = beginsAt({ silences });
  // Nothing of it is heard before its first note, which is struck as the silence ends.
  if (time < from - 0.02) return 0;
  for (const { start, end } of silences) {
    if (end <= from) continue;
    const gone = 1 - rise((time - (start - 0.4)) / 1);
    const back = rise((time - (end - 0.15)) / 0.3);
    gain *= time < end - 0.15 ? gone : Math.max(back, end - start < 0.75 ? gone : 0);
  }
  return gain;
}

/**
 * Set a Bed under the voice, in place: its loudness, up in pauses, softer where the voice needs room, silent where the plan
 * wants it. Without a voice (`voiced`) nothing needs room, and it is up throughout. `footage` is where videos play their own sound, `alone` where they do so without the Bed, and `effects` where Sound effects are heard.
 */
export function layBed(bed: Stereo, plan: BedPlan, loudness: number, { voiced, bloom = 0, footage = [], alone = [], effects = [] }: { voiced: boolean; bloom?: number; footage?: readonly Span[]; alone?: readonly Span[]; effects?: readonly Span[] }): void {
  // The ending may be louder, and a silence that opens the explainer says nothing, so both are left out of the measure.
  const begins = beginsAt(plan);
  setLoudness(bed, loudness, Math.round(begins * RATE), Math.min(bed[0].length, Math.round(Math.max(begins + 4, plan.cadence - 3) * RATE)));
  const under = bed.map((side) => filter(side.slice(), [peaking(GIVE_WAY.frequency, GIVE_WAY.q, GIVE_WAY.gain)]));
  const [lift, more, less] = [PAUSE_LIFT, fromDb(bloom) - 1, 1 - fromDb(UNDER_FOOTAGE)];
  const from = plan.cadence - 0.2;
  for (let i = 0; i < bed[0].length; i++) {
    const time = i / RATE;
    const pause = voiced ? pauseAt(plan, time) : 1;
    let gain = fadeAt(plan, time) * fromDb(lift * pause);
    if (more > 0) gain *= 1 + more * rise((time - from) / 0.5);
    for (const { start, end } of footage) if (time > start - 0.3 && time < end + 0.5) gain *= 1 - less * Math.min(rise((time - start + 0.3) / 0.3), 1 - rise((time - end) / 0.5));
    // Two of them at once are one reason to go down, not two.
    let dip = 0;
    for (const { start, end } of effects) if (time > start - UNDER_EFFECT.down && time < end + UNDER_EFFECT.up) dip = Math.max(dip, Math.min(rise((time - start + UNDER_EFFECT.down) / UNDER_EFFECT.down), 1 - rise((time - end) / UNDER_EFFECT.up)));
    if (dip > 0) gain *= fromDb(UNDER_EFFECT.gain * dip);
    for (const { start, end } of alone) if (time > start - ALONE.gone && time < end + ALONE.back) gain *= time < end ? 1 - rise((time - start + ALONE.gone) / ALONE.gone) : rise((time - end) / ALONE.back);
    bed.forEach((side, s) => (side[i] = (under[s]![i]! * (1 - pause) + side[i]! * pause) * gain));
  }
}

/** The voice, on both sides, at its loudness. */
export function layVoice(speech: Float32Array): Stereo {
  const voice: Stereo = [speech, speech.slice()];
  setLoudness(voice, VOICE_LOUDNESS);
  return voice;
}

/** Fade a sound to nothing at its end: one that is cut out of a longer one, or cut off. */
export function fadeOut(sound: Stereo, seconds: number): void {
  const count = Math.min(sound[0].length, Math.round(seconds * RATE));
  for (const side of sound) for (let i = 0; i < count; i++) side[side.length - 1 - i]! *= rise(i / count);
}
