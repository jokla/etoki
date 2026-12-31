/** How a Score writes keys, notes and chords. Pitches are MIDI numbers: 60 is C4, 69 is A4 at 440 Hz. */

const PITCH_CLASSES: Readonly<Record<string, number>> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

/** The sounds of a drum kit, by name, on the notes General MIDI gives them. */
export const DRUMS: Readonly<Record<string, number>> = {
  kick: 36, rim: 37, xstick: 37, snare: 38, clap: 39, 'hh-closed': 42, 'hh-pedal': 44, 'tom-lo': 45, 'hh-open': 46, 'tom-mid': 47, crash: 49, 'tom-hi': 50, ride: 51,
  tambourine: 54, cowbell: 56, 'bongo-hi': 60, 'bongo-lo': 61, 'conga-mute': 62, 'conga-hi': 63, 'conga-lo': 64, cabasa: 69, shaker: 70, claves: 75, 'woodblock-hi': 76, 'woodblock-lo': 77, triangle: 81,
};

export interface Key {
  /** 0 is C. */
  tonic: number;
  mode: 'major' | 'minor';
}

/** "D major", "A minor"; undefined for "none". */
export function parseKey(text: string): Key | undefined {
  if (text.trim() === 'none') return undefined;
  const [, tonic, mode] = /^([A-G][#b]?) (major|minor)$/.exec(text.trim()) ?? [];
  const pitchClass = tonic === undefined ? undefined : PITCH_CLASSES[tonic];
  if (pitchClass === undefined) throw new Error(`cannot read the key ${JSON.stringify(text)}; write for example "D major" or "F# minor", or "none" for percussion`);
  return { tonic: pitchClass, mode: mode as Key['mode'] };
}

/** The shortest way from one pitch class to another, from -5 to 6 semitones. */
export const semitonesTo = (from: number, to: number): number => ((((to - from + 5) % 12) + 12) % 12) - 5;

export interface WrittenNote {
  pitch: number;
  velocity?: number;
}

function parsePitch(text: string): number {
  const drum = DRUMS[text];
  if (drum !== undefined) return drum;
  const [, name, octave] = /^([A-G][#b]?)(-?\d)$/.exec(text) ?? [];
  const pitchClass = name === undefined ? undefined : PITCH_CLASSES[name];
  if (pitchClass === undefined) throw new Error(`cannot read the note ${JSON.stringify(text)}; write a name and an octave, such as "F#4", a drum (${Object.keys(DRUMS).join(', ')}), or "." for a rest`);
  const pitch = (Number(octave) + 1) * 12 + pitchClass;
  if (pitch < 0 || pitch > 127) throw new Error(`the note ${text} is out of reach; octaves go from -1 to 9`);
  return pitch;
}

/**
 * One token of a motif: "D4@50:2" is D4 at velocity 50 for two beats, ".:1" a rest, "D3+A3@44:1" two notes at once.
 * Without a velocity a note takes the one written after it, or that of the track.
 */
export function parseNotes(token: string): { notes: WrittenNote[]; beats: number } {
  const [, what, beats] = /^([^:]+)(?::(\d*\.?\d+))?$/.exec(token.trim()) ?? [];
  if (what === undefined || Number(beats ?? 1) <= 0) throw new Error(`cannot read ${JSON.stringify(token)}; write a note, its velocity and its beats, such as "D4@50:2", or ".:1" for a rest`);
  if (what === '.') return { notes: [], beats: Number(beats ?? 1) };
  let velocity: number | undefined;
  const notes = what.split('+').reverse().map((part): WrittenNote => {
    const [, pitch, given] = /^([^@]+)(?:@(\d+))?$/.exec(part) ?? [];
    if (pitch === undefined) throw new Error(`cannot read ${JSON.stringify(token)}; write a note, its velocity and its beats, such as "D4@50:2"`);
    if (given !== undefined) velocity = Number(given);
    if (velocity !== undefined && (velocity < 1 || velocity > 127)) throw new Error(`${JSON.stringify(token)}: a velocity is from 1 to 127`);
    return { pitch: parsePitch(pitch), ...(velocity !== undefined ? { velocity } : {}) };
  });
  return { notes: notes.reverse(), beats: Number(beats ?? 1) };
}

/** The notes of each kind of chord, in semitones above its root. */
const CHORDS: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7], m: [0, 3, 7], '5': [0, 7, 12], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], '9sus4': [0, 5, 7, 10, 14], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], '9': [0, 4, 7, 10, 14], '7b9': [0, 4, 7, 10, 13], '13': [0, 4, 7, 10, 14, 21], 'maj9#11': [0, 4, 7, 11, 14, 18],
  '6': [0, 4, 7, 9], '69': [0, 4, 7, 9, 14], m6: [0, 3, 7, 9], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8],
};

export interface Chord {
  root: number;
  bass: number;
  intervals: readonly number[];
}

/** "Am9", "D/F#": a root, a kind and, after a slash, the note in the bass. */
export function parseChord(text: string): Chord {
  const [, root, kind, bass] = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(text.trim()) ?? [];
  const intervals = CHORDS[kind ?? '-'];
  if (root === undefined || intervals === undefined) throw new Error(`cannot read the chord ${JSON.stringify(text)}; write a root and one of these: ${Object.keys(CHORDS).filter((k) => k !== '').join(', ')} (or nothing, for major), and "/F#" for another note in the bass`);
  return { root: PITCH_CLASSES[root]!, bass: PITCH_CLASSES[bass ?? root]!, intervals };
}

/** A chord's notes around an octave, low to high, none so close together down there that they rumble. */
export function voice({ root, intervals }: Chord, octave: number, voicing: 'close' | 'open' | 'drop2'): number[] {
  const base = (octave + 1) * 12 + root;
  const notes = intervals.map((interval) => base + interval);
  // Open: the second note goes up an octave. Drop 2: the second from the top goes down one.
  if (voicing === 'open' && notes.length >= 3) notes[1]! += 12;
  const sort = () => notes.sort((a, b) => a - b);
  sort();
  if (voicing === 'drop2' && notes.length >= 4) notes[notes.length - 2]! -= 12;
  sort();
  for (let i = 1; i < notes.length; i++) {
    const [low, gap] = [notes[i - 1]!, notes[i]! - notes[i - 1]!];
    if ((low < 48 && gap < 5) || (low < 52 && gap <= 2)) notes[i]! += 12;
  }
  return sort();
}

/** The chord's bass note, between G1 and A2: under everything else, and still heard on a laptop. */
export function bassNote({ bass }: Chord): number {
  const note = 36 + bass;
  return note > 45 ? note - 12 : note;
}
