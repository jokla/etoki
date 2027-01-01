/** What each Sound effect sounds like: a recording that ships with Etoki, or one calculated here. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { butterworth, filter, fromDb, loudness, random, RATE, rise, samplesIn, scale, shiftPitch, silence, type Biquad, type Stereo } from './dsp.ts';
import { fadeOut } from '../render/mix.ts';
import type { SoundEffectName } from './names.ts';
import type { OwnFile } from './own.ts';
import { RecordingError } from './recording.ts';

export type EffectEngine = 'sfz' | 'modal';

interface Effect {
  /** Follows the key of the Bed, from the major key (its pitch class) that it is written in. */
  key?: number;
  /** Differs a little from one time to the next, for sounds that are heard often. */
  varies?: true;
  /** Calculated instead of played from a file. `transpose` in semitones. */
  calculated?: (transpose: number) => Stereo;
  /** Its only sound is calculated, so there is no file. */
  always?: true;
}

/** Loudness while it sounds, in LUFS, and the highest peak, in dBFS. */
const LOUDNESS = -21;
const HIGHEST = -4.5;

const [C, D] = [0, 2];

export const EFFECTS: Readonly<Record<SoundEffectName, Effect>> = {
  pop: { calculated: () => struck(POP) },
  switch: { varies: true, calculated: () => struck(SWITCH) },
  success: { key: C, calculated: (transpose) => notes([[523.25, 0, 0.5, 0.9], [659.26, 0.09, 0.5, 0.85], [783.99, 0.18, 0.6, 0.9], [1046.5, 0.27, 0.8, 0.8]], 1.15, transpose) },
  error: { key: D, always: true, calculated: (transpose) => notes([[329.63, 0, 0.14, 0.9], [246.94, 0.095, 0.23, 1]], 0.36, transpose) },
  tick: { varies: true, calculated: () => struck({ ...SWITCH, modes: SWITCH.modes.map(([f, gain, decay]) => [f * 1.5, gain, decay * 1.6]) }) },
  transition: {},
  shutter: {},
  latch: { calculated: () => struck(LATCH) },
  servo: {},
  typing: {},
  delete: {},
  ring: {},
};

/** Whether an engine has this Sound effect: some exist as recordings only. */
export const hasEffect = (engine: EffectEngine, name: SoundEffectName): boolean => engine === 'sfz' || EFFECTS[name].calculated !== undefined;

/** How one is played. A project's or a Plugin's is always played as it is. */
export const traitsOf = (name: string, files: ReadonlyMap<string, OwnFile>): Pick<Effect, 'key' | 'varies'> => (files.has(name) ? {} : EFFECTS[name as SoundEffectName]);

function effectFile(name: SoundEffectName): string {
  const found = ['./effects', '../../dist/effects'].map((path) => fileURLToPath(new URL(path, import.meta.url))).find(existsSync);
  if (found === undefined) throw new Error('Etoki has no Sound effects next to it; install it again, or build it with "npm run build"');
  return join(found, `${name}.wav`);
}

/** Sound effects as they are played, each made once. */
export class EffectSounds {
  readonly #engine: EffectEngine;
  readonly #decode: (bytes: Uint8Array) => Stereo;
  readonly #files: ReadonlyMap<string, OwnFile>;
  readonly #made = new Map<string, Stereo>();

  /** `files`: those of the project and its Plugins, by the name that a Cue gives them. */
  constructor(engine: EffectEngine, decode: (bytes: Uint8Array) => Stereo, files: ReadonlyMap<string, OwnFile> = new Map()) {
    this.#engine = engine;
    this.#decode = decode;
    this.#files = files;
  }

  /**
   * `semitones` higher, and for so many `seconds` if they are given. Must be one that the engine has, or one of `files`.
   * Throws RecordingError for a file that cannot be played.
   */
  get(name: string, semitones = 0, seconds?: number): Stereo {
    const whole = this.#whole(name, semitones);
    return seconds === undefined ? whole : cutTo(whole, samplesIn(seconds));
  }

  #whole(name: string, semitones: number): Stereo {
    const own = this.#files.get(name);
    if (own === undefined) return this.#etokis(name as SoundEffectName, semitones);
    let sound = this.#made.get(name);
    if (sound === undefined) this.#made.set(name, (sound = asLoudAsOthers(this.#decode(readFileSync(own.file)))));
    return sound;
  }

  #etokis(name: SoundEffectName, semitones: number): Stereo {
    const key = `${name} ${semitones}`;
    let sound = this.#made.get(key);
    if (sound === undefined) {
      const { calculated, always } = EFFECTS[name];
      if (always === true || this.#engine === 'modal') {
        const whole = Math.round(semitones);
        sound = settle(shiftPitch(calculated!(whole), semitones - whole));
      } else sound = shiftPitch(this.#decode(readFileSync(effectFile(name))), semitones);
      this.#made.set(key, (sound = raiseShort(sound)));
    }
    return sound;
  }
}

/** A sound shorter than this, in seconds, seems quieter than it measures, for the ear adds up what it hears for about as long. By so many dB at most it is raised. */
const SHORT = 0.25;
const RAISED = 6;

function raiseShort(sound: Stereo): Stereo {
  const seconds = lengthOf(sound);
  const gain = Math.min(RAISED, 10 * Math.log10(SHORT / Math.max(0.01, seconds)), HIGHEST - 20 * Math.log10(peakOf(sound)));
  return gain <= 0 ? sound : [sound[0].map((x) => x * fromDb(gain)), sound[1].map((x) => x * fromDb(gain))];
}

/** For how many seconds the Bed makes room for a sound: for as long as it is heard, and never so short that it would only flicker. */
export const heardFor = (sound: Stereo): number => Math.max(0.3, lengthOf(sound));

/** Seconds to where a sound stays 30 dB below its peak. */
function lengthOf(sound: Stereo): number {
  const quiet = peakOf(sound) * fromDb(-30);
  let last = 0;
  for (const side of sound) for (let i = side.length - 1; i > last; i--) if (Math.abs(side[i]!) > quiet) last = i;
  return last / RATE;
}

/** The first `count` samples of a sound, the last quarter of them (a second at most) dying away. */
export function cutTo(sound: Stereo, count: number): Stereo {
  if (sound[0].length <= count) return sound;
  const part: Stereo = [sound[0].slice(0, count), sound[1].slice(0, count)];
  fadeOut(part, Math.min(1, count / RATE / 4));
  return part;
}

const peakOf = (sound: Stereo): number => sound.reduce((most, side) => side.reduce((m, x) => Math.max(m, Math.abs(x)), most), 0);

/** Quieter than its peak by so much, a sound has not begun: 40 dB. */
const NOT_YET = 0.01;

/** Somebody's own sound: from where it begins, for its Cue is the moment it is heard, and otherwise only louder or quieter. */
function asLoudAsOthers(sound: Stereo): Stereo {
  const peak = peakOf(sound);
  if (peak < 1e-4) throw new RecordingError('there is nothing to hear in it');
  const begins = sound[0].findIndex((left, i) => Math.max(Math.abs(left), Math.abs(sound[1][i]!)) >= peak * NOT_YET);
  const from = Math.max(0, begins - samplesIn(EDGES.first));
  const clean = cleanEdges([sound[0].slice(from), sound[1].slice(from)]);
  // A few samples long, it is nothing but edges.
  if (peakOf(clean) < 1e-4) throw new RecordingError('there is nothing to hear in it');
  return level(clean);
}

/** What a short sound has to be like: nothing below 80 Hz, clean edges, and its loudness. */
function settle(sound: Stereo): Stereo {
  for (const side of sound) filter(side, butterworth('high', 2, 80));
  return level(cleanEdges(sound));
}

/** Seconds that a sound takes to come and to go, so that it does not click. */
const EDGES = { first: 0.002, last: 0.015 };

function cleanEdges(sound: Stereo): Stereo {
  const [first, last] = [samplesIn(EDGES.first), samplesIn(EDGES.last)];
  const count = sound[0].length;
  for (const side of sound) for (let i = 0; i < count; i++) side[i]! *= Math.min(rise(i / first), rise((count - 1 - i) / last));
  return sound;
}

function level(sound: Stereo): Stereo {
  const peak = peakOf(sound);
  scale(sound, Math.min(fromDb(LOUDNESS - loudnessWhileHeard(sound, peak)), fromDb(HIGHEST) / peak));
  return sound;
}

/**
 * Loudness of the parts above a twentieth of the peak, repeated for as long as measuring takes: these sounds are shorter than what
 * BS.1770 averages over. What both sides have in common says which parts those are, or the louder side where they cancel out.
 */
export function loudnessWhileHeard([left, right]: Stereo, peak: number): number {
  const above = (levelAt: (i: number) => number): number[] => {
    const found: number[] = [];
    for (let i = 0; i < left.length; i++) if (levelAt(i) > peak / 20) found.push(i);
    return found;
  };
  let heard = above((i) => Math.abs(left[i]! + right[i]!) / 2);
  if (heard.length === 0) heard = above((i) => Math.max(Math.abs(left[i]!), Math.abs(right[i]!)));
  if (heard.length === 0) return -70;
  const again = silence(RATE);
  for (let i = 0; i < RATE; i++) {
    again[0][i] = left[heard[i % heard.length]!]!;
    again[1][i] = right[heard[i % heard.length]!]!;
  }
  return loudness(again) ?? -70;
}

/** Soft notes, like a small electric piano: [hertz, start, seconds, level]. */
function notes(list: readonly (readonly [number, number, number, number])[], seconds: number, transpose: number): Stereo {
  const out = new Float32Array(samplesIn(seconds));
  for (const [hertz, start, length, level] of list) {
    const turn = 2 * Math.PI * hertz * 2 ** (transpose / 12);
    for (let i = 0, at = samplesIn(start); at + i < out.length && i < samplesIn(length); i++) {
      const t = i / RATE;
      const wave = 0.72 * Math.sin(turn * t) + 0.22 * Math.sin(2 * turn * t) * Math.exp(-14 * t) + 0.08 * Math.sin(3 * turn * t) * Math.exp(-22 * t);
      out[at + i]! += level * wave * Math.exp(-t / Math.max(0.07, length * 0.45)) * Math.min(1, t / 0.004) * rise((length - t) / 0.025);
    }
  }
  return [out, out.slice()];
}

/** Something small that is struck: a click, and the frequencies it rings at. Worked out from CC0 recordings. */
interface Struck {
  seconds: number;
  click: { hertz: number; decay: number; level: number };
  modes: readonly (readonly [hertz: number, level: number, decay: number])[];
}

function struck({ seconds, click, modes }: Struck): Stereo {
  const ringing = new Float64Array(samplesIn(seconds));
  const noise = new Float64Array(ringing.length);
  const next = random(1);
  for (let i = 0; i < ringing.length; i++) {
    const t = i / RATE;
    for (const [hertz, level, decay] of modes) ringing[i]! += level * Math.exp(-decay * t) * Math.sin(2 * Math.PI * hertz * t);
    noise[i] = (next() * 2 - 1) * Math.exp(-click.decay * t);
  }
  const w = (2 * Math.PI * click.hertz) / RATE;
  const alpha = Math.sin(w) / 2.8;
  const band: Biquad = [alpha / (1 + alpha), 0, -alpha / (1 + alpha), (-2 * Math.cos(w)) / (1 + alpha), (1 - alpha) / (1 + alpha)];
  filter(noise, [band]);
  const most = (sound: Float64Array) => sound.reduce((m, x) => Math.max(m, Math.abs(x)), 1e-9);
  const [a, b] = [most(ringing), most(noise)];
  const out = Float32Array.from(ringing, (x, i) => (x / a + (click.level * noise[i]!) / b) * 0.45);
  return [out, out.slice()];
}

const POP: Struck = {
  seconds: 0.262,
  click: { hertz: 2562, decay: 650, level: 0.18 },
  modes: [[2743, 100, 67], [1475, 95, 44], [4039, 83, 59], [1317, 81, 14], [1382, 64, 14], [2607, 58, 14], [1171, 37, 14], [1238, 34, 14], [1081, 33, 14], [5412, 28, 14], [980, 24, 14], [162, 23, 26], [3822, 19, 14], [5225, 19, 14], [320, 13, 26], [3217, 13, 14], [2436, 13, 14], [3600, 11, 14], [2265, 11, 14], [3393, 10, 14], [2135, 9, 14], [1936, 9, 14], [1859, 6, 14], [4710, 5, 14]],
};

const SWITCH: Struck = {
  seconds: 0.244,
  click: { hertz: 2335, decay: 950, level: 0.18 },
  modes: [[2830, 100, 14], [2402, 53, 15], [3600, 39, 20], [2622, 30, 14], [3968, 29, 14], [2266, 21, 14], [5514, 21, 90], [965, 19, 20], [3128, 18, 14], [806, 18, 14], [1168, 18, 20], [1943, 17, 14], [8972, 17, 90], [3011, 16, 14], [4370, 15, 14], [3762, 15, 20], [7042, 15, 90], [3292, 12, 14], [3448, 11, 16], [2044, 11, 14], [4599, 10, 14], [1786, 8, 14], [4862, 8, 14], [6081, 8, 90]],
};

const LATCH: Struck = {
  seconds: 0.168,
  click: { hertz: 4756, decay: 950, level: 0.18 },
  modes: [[5384, 100, 65], [7709, 60, 90], [5987, 44, 90], [4265, 38, 47], [7068, 32, 90], [4640, 25, 39], [2004, 25, 45], [6475, 24, 90], [9543, 23, 90], [1863, 21, 26], [1696, 21, 54], [5048, 20, 34], [2381, 20, 57], [3336, 20, 57], [10691, 20, 90], [3099, 19, 44], [2220, 19, 37], [3670, 18, 46], [9092, 18, 90], [8115, 17, 90], [2795, 16, 53], [4432, 15, 27], [3894, 15, 35], [867, 14, 60]],
};
