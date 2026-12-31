/** What an instrument can play on a section's chords without its notes being written. */
import { bassNote, DRUMS, voice, type Chord } from './notation.ts';

/** A note of a bar: when it is struck and how long it lasts, in beats, and how much harder than the track's velocity. */
export type Hit = readonly [pitch: number, at: number, beats: number, accent: number];

export interface Bar {
  chord: Chord | undefined;
  octave: number;
  voicing: 'close' | 'open' | 'drop2';
  beats: number;
  /** The bar's number in its section, and in the whole Bed, both from 0. */
  inSection: number;
  inBed: number;
}

/** A pattern that repeats a list of notes in even steps. */
const run = (pool: readonly number[], step: number, length: number, beats: number, accent: (i: number) => number): Hit[] =>
  Array.from({ length: Math.round(beats / step) }, (_, i) => [pool[i % pool.length]!, i * step, length, accent(i)]);

type Play = (bar: Bar, notes: number[], bass: number) => Hit[];

const drums =
  (...hits: (readonly [drum: string, at: number, beats: number, accent: number])[]): Play =>
  () =>
    hits.map(([drum, ...rest]) => [DRUMS[drum]!, ...rest]);

/** The note a drum with a pitch, such as a timpani, plays on: the chord's bass, within its reach. */
const drumNote = (bass: number) => Math.max(38, Math.min(55, bass));

const PLAY = {
  'sustained-chords': ({ beats }, notes) => notes.map((p) => [p, 0, beats * 0.98, 0]),
  'piano-ballad': ({ beats }, notes, bass) => {
    const right = notes.map((n) => (n < 60 ? n + 12 : n));
    const low = Math.max(48, bass + 12);
    const hits: Hit[] = [
      [low - 12, 0, beats * 0.95, -4],
      [low - 5, 0.5, beats - 0.6, -8],
      [right[0]!, 1, 1.8, -4],
      [right[1]!, 1.5, 1.5, -6],
      [right[2]!, 2.5, 1.3, -2],
    ];
    if (beats >= 4) hits.push([right[0]! <= 72 ? right[0]! + 12 : right[0]!, 3, 0.9, -10]);
    return hits;
  },
  'broken-arp': ({ beats }, notes) => run([...notes, notes[0]! + 12], 0.5, 0.7, beats, (i) => (i % 2 === 0 ? 2 : -6)),
  'pulse-16th': ({ beats }, notes) => run([...notes, notes[1]!], 0.25, 0.22, beats, (i) => (i % 4 === 0 ? 6 : i % 2 === 0 ? -2 : -10)),
  'pulse-8th': ({ beats }, notes) => run(notes, 0.5, 0.42, beats, (i) => (i % 2 === 0 ? 3 : -5)),
  'spiccato-8th': ({ beats }, [first, second, third]) => run([first!, second!, first!, third!], 0.5, 0.24, beats, (i) => (i === 0 || i === 3 || i === 6 ? 6 : -6)),
  'sub-pulse': ({ beats }, _, bass) => [[bass, 0, beats * 0.48, 4], ...(beats >= 4 ? [[bass, 2, beats * 0.45, -2] as const] : [])],
  'root-fifth': ({ beats }, _, bass) => [[bass, 0, 1.8, 4], ...(beats >= 4 ? [[bass + 7, 2, 1.8, -2] as const] : [])],
  'walking-bass': ({ beats, chord }, _, bass) => run([0, chord!.intervals.includes(3) ? 3 : 4, 7, 5].map((n) => bass + n), 1, 0.9, beats, (i) => (i === 0 ? 4 : -2)),
  'comp-syncopated': ({ beats }, notes) => [
    ...notes.map((p): Hit => [p, 0, 1.2, 2]),
    ...notes.map((p): Hit => [p, 1.5, 0.8, -5]),
    ...(beats >= 4 ? notes.map((p): Hit => [p, 3, 0.7, -4]) : []),
  ],
  'harp-sweep': (_, notes) => [...notes, ...notes.map((n) => n + 12)].slice(0, 6).map((p, i) => [p, i * 0.16, 1.8, i - 4]),
  'downbeat-pulse': ({ beats, chord, inSection }, _, bass) => {
    const note = chord === undefined ? 45 : drumNote(bass);
    return [[note, 0, 1.2, 6], ...(beats >= 4 && inSection % 2 === 1 ? [[note + 7 <= 57 ? note + 7 : note - 5, 3, 0.8, -4] as const] : [])];
  },
  'ostinato-8th': ({ beats, chord }, _, bass) => {
    const note = chord === undefined ? 43 : drumNote(bass);
    return [0, 0.75, 1.5, 2, 3, 3.5].filter((at) => at < beats).map((at) => [at === 0 || at === 2 ? note : note + 7, at, 0.45, at === 0 ? 8 : -4]);
  },
  'marimba-ostinato': ({ beats, inBed }) => {
    const notes = [62, 67, 62, 69, 62, 67, 74, 67];
    return [0, 0.5, 1.5, 2, 2.5, 3, 3.5].filter((at) => at < beats).map((at, i) => [notes[(inBed + i) % notes.length]!, at, 0.38, i === 0 ? 4 : -6]);
  },
  'perc-groove': drums(['kick', 0, 0.4, 6], ['shaker', 0.5, 0.25, -12], ['rim', 1, 0.3, 0], ['shaker', 1.5, 0.25, -10], ['kick', 2.5, 0.4, 2], ['rim', 3, 0.3, 2], ['woodblock-hi', 3.5, 0.25, -6]),
  'perc-tense': drums(['kick', 0, 0.35, 8], ['claves', 0.75, 0.2, -2], ['tom-lo', 1.5, 0.35, 2], ['rim', 2, 0.3, 4], ['kick', 2.5, 0.35, 4], ['woodblock-lo', 3, 0.25, 0], ['woodblock-hi', 3.5, 0.25, -4]),
  'perc-sparse': drums(['kick', 0, 0.4, -2], ['woodblock-lo', 1.5, 0.25, -8], ['shaker', 2.5, 0.25, -14], ['rim', 3, 0.3, -6]),
} satisfies Record<string, Play>;

export type Pattern = keyof typeof PLAY;
export const PATTERNS = Object.keys(PLAY) as [Pattern, ...Pattern[]];

/** Those that a section without chords can have. */
export const WITHOUT_CHORDS: ReadonlySet<string> = new Set<Pattern>(['perc-groove', 'perc-tense', 'perc-sparse', 'marimba-ostinato', 'downbeat-pulse', 'ostinato-8th']);

export function playPattern(pattern: Pattern, bar: Bar): Hit[] {
  const notes = bar.chord === undefined ? [] : voice(bar.chord, bar.octave, bar.voicing);
  const play: Play = PLAY[pattern];
  return play(bar, notes, bar.chord === undefined ? 0 : bassNote(bar.chord)).filter(([, at]) => at < bar.beats);
}
