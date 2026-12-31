/** What can play a Score: recorded instruments, analog voices, and a General MIDI bank. */
import { DRUMS } from './notation.ts';
import type { RECORDINGS } from './recordings.ts';

export type RecordingSet = keyof typeof RECORDINGS;

/** An instrument made of recordings, each played near its own pitch. */
export interface Sampled {
  sets: readonly RecordingSet[];
  /** How long a note takes to come in, and to go after it ends, in seconds. */
  attack: number;
  release: number;
  /** Notes longer than their recording go on: its middle is repeated. */
  loop?: boolean;
  /** Semitones between the notes that file names give and those that are heard (measured). Some collections count octaves from another number. */
  octave?: number;
  /** For which velocities a recording is, by its file name; every recording is for all of them without it. */
  layers?: readonly (readonly [name: RegExp, from: number, to: number])[];
  /** A drum kit: which recording each note plays, by a part of its file name. No note changes its pitch. */
  kit?: Readonly<Record<number, string>>;
  /** What it can play, as MIDI pitches. */
  range: readonly [number, number];
}

const piano = (first: number, second: number): Sampled['layers'] => [
  [/_pp_/, 0, first],
  [/_mf_/, first + 1, second],
  [/_f_/, second + 1, 127],
];
const SOFT_AND_LOUD: Sampled['layers'] = [
  [/_v1/, 0, 76],
  [/_v[23]/, 77, 127],
];

export const SAMPLED = {
  piano: { sets: ['piano'], attack: 0.004, release: 0.55, layers: piano(62, 98), range: [24, 107] },
  // The same piano, played shorter and a little harder.
  'jazz-piano': { sets: ['piano'], attack: 0.003, release: 0.48, layers: piano(56, 94), range: [24, 107] },
  cellos: { sets: ['cellos'], attack: 0.32, release: 1.15, loop: true, octave: 12, layers: SOFT_AND_LOUD, range: [36, 79] },
  strings: { sets: ['violins', 'cellos'], attack: 0.38, release: 1.15, loop: true, octave: 12, layers: SOFT_AND_LOUD, range: [36, 91] },
  flute: { sets: ['flute'], attack: 0.14, release: 0.55, loop: true, octave: 12, range: [60, 96] },
  // A player stops at F5. These recordings still sound like a distant horn up to Bb5, by ear.
  horn: { sets: ['horn'], attack: 0.2, release: 0.85, loop: true, octave: 12, layers: SOFT_AND_LOUD, range: [33, 82] },
  harp: { sets: ['harp'], attack: 0.005, release: 1.3, range: [28, 101] },
  vibraphone: { sets: ['vibraphone'], attack: 0.002, release: 0.75, octave: 12, layers: SOFT_AND_LOUD, range: [53, 96] },
  'double-bass': { sets: ['bass'], attack: 0.003, release: 0.35, octave: -12, range: [24, 67] },
  'jazz-drums': {
    sets: ['drums', 'xstick'],
    attack: 0.001,
    release: 0.35,
    kit: { [DRUMS.kick!]: 'kick', [DRUMS.xstick!]: 'Xstick', [DRUMS.snare!]: 'Xstick', [DRUMS['hh-closed']!]: 'hh_34', [DRUMS['hh-pedal']!]: 'hh_34', [DRUMS['hh-open']!]: 'hh_half', [DRUMS.ride!]: 'flatride', [DRUMS.crash!]: 'crash' },
    range: [0, 127],
  },
} satisfies Record<string, Sampled>;

export const ANALOG_VOICES = ['analog-bass', 'analog-arp', 'analog-pad', 'analog-bell'] as const;
export type AnalogVoice = (typeof ANALOG_VOICES)[number];
export const analogVoiceOf = (sound: string): AnalogVoice | undefined => ANALOG_VOICES.find((name) => name === sound);

/** Every sound an instrument of a Score can have, besides `midi`. */
export const INSTRUMENTS = [...Object.keys(SAMPLED), ...ANALOG_VOICES, 'midi-drums'];

export const sampled = (sound: string): Sampled | undefined => (SAMPLED as Record<string, Sampled>)[sound];
export const isKit = (sound: string): boolean => sound === 'midi-drums' || sampled(sound)?.kit !== undefined;
export const isMidi = (sound: string): boolean => sound === 'midi' || sound === 'midi-drums';

/** The recordings that a sound needs. */
export const setsOf = (sound: string): readonly RecordingSet[] => (isMidi(sound) ? ['midi'] : (sampled(sound)?.sets ?? []));

/** What an instrument can play, as MIDI pitches; undefined when anything goes. */
export function rangeOf(sound: string, program: number | undefined): readonly [number, number] | undefined {
  if (sound === 'midi') return GENERAL_MIDI.find(([from, to]) => program! >= from && program! <= to)?.[2];
  return sampled(sound)?.range;
}

/** Real instruments among the General MIDI programs that have a lowest note worth checking. */
const GENERAL_MIDI: readonly (readonly [from: number, to: number, range: readonly [number, number]])[] = [
  [8, 8, [60, 108]],
  [11, 11, [53, 96]],
  [24, 31, [40, 88]],
  [32, 35, [28, 67]],
  [40, 40, [55, 103]],
  [41, 41, [48, 91]],
  [42, 42, [36, 84]],
  [43, 43, [28, 67]],
  [73, 73, [60, 98]],
];
