/**
 * Checks a Bed's notes without making a sound. The limits come from Scores that were approved by ear and from others that were
 * broken on purpose: they find the second kind and leave the first alone. What a rule says is for whoever wrote the Score.
 */
import type { Composition, Note } from './compose.ts';
import { isKit, rangeOf } from './instruments.ts';
import type { BedPlan, Span } from './plan.ts';
import type { Score, ScoreInstrument } from './score.ts';

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const noteName = (pitch: number): string => `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

export interface Findings {
  problems: string[];
  advice: string[];
}

export function lintBed(score: Score, { notes }: Composition, plan: BedPlan): Findings {
  const problems: string[] = [];
  const advice: string[] = [];
  const by = new Map(score.instruments.map((i): [string, { instrument: ScoreInstrument; notes: Note[] }] => [i.id, { instrument: i, notes: [] }]));
  for (const note of notes) by.get(note.instrument)!.notes.push(note);
  const pitched = notes.filter((n) => !isKit(by.get(n.instrument)!.instrument.sound));

  for (const { instrument, notes: own } of by.values()) {
    const { id, sound, program, role } = instrument;
    const where = `instrument "${id}"`;
    const range = rangeOf(sound, program);
    if (range !== undefined) {
      const out = own.filter((n) => n.pitch < range[0] || n.pitch > range[1]);
      if (out.length > 0) problems.push(`${where}: ${count(out.length, 'note')} it cannot play, such as ${noteName(out[0]!.pitch)}; its range is ${noteName(range[0])} to ${noteName(range[1])}`);
    }
    if (own.length < 24) continue;
    if (role !== 'pad' && new Set(own.map((n) => n.velocity)).size === 1) advice.push(`${where}: every one of its ${own.length} notes is equally loud, which sounds like a machine; give them different velocities`);
    if (isKit(sound) || role === 'percussion') continue;
    const { spread, leaps } = melody(own);
    if (spread < 0.12) advice.push(`${where}: it stays on nearly one note throughout; give it more of the chord`);
    if (spread > 0.9 && leaps > 0.45) advice.push(`${where}: it jumps between all twelve notes as if at random; keep to the key and move in smaller steps`);
    if (/piano/.test(sound) || (sound === 'midi' && program! <= 7)) {
      const wide = stretches(own);
      if (wide >= 4) advice.push(`${where}: ${wide} chords are wider than a hand reaches (14 semitones); spread them over two hands, or leave notes out`);
    }
  }

  const mud = muddyPairs(pitched);
  if (mud >= 4) advice.push(`${count(mud, 'pair')} of low notes sound together so close that they rumble; below C2 keep a fifth between them, below C3 a fourth, below E3 more than a whole tone`);
  const loud = overVoice(pitched, plan.speech);
  if (loud !== undefined) advice.push(`loud notes (velocity 95 or more) between E4 and A5 play during ${Math.round(loud * 100)}% of the speech and cover the voice; play them at 80 or less, or lower`);
  const clashes = semitoneClashes(pitched, 60 / score.bpm);
  if (clashes !== undefined) advice.push(`two instruments hold notes a semitone apart on ${Math.round(clashes * 100)}% of the strong beats; move one of them by an octave, or change it`);
  return { problems, advice };
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** How evenly a part uses the twelve pitch classes (0 to 1), and how many of its steps are leaps. */
function melody(notes: readonly Note[]): { spread: number; leaps: number } {
  const used = new Array<number>(12).fill(0);
  for (const { pitch } of notes) used[pitch % 12]!++;
  const entropy = used.filter((n) => n > 0).reduce((sum, n) => sum - (n / notes.length) * Math.log2(n / notes.length), 0);
  const leaps = notes.slice(1).filter((n, i) => Math.abs(n.pitch - notes[i]!.pitch) >= 6).length;
  return { spread: entropy / Math.log2(12), leaps: leaps / (notes.length - 1) };
}

function stretches(notes: readonly Note[]): number {
  let wide = 0;
  for (let i = 0; i < notes.length; ) {
    const chord = notes.slice(i).filter((n) => n.start - notes[i]!.start < 0.04).map((n) => n.pitch);
    if (chord.length >= 3) {
      for (const hand of [chord.filter((p) => p < 60), chord.filter((p) => p >= 60)]) if (hand.length >= 2 && Math.max(...hand) - Math.min(...hand) > 14) wide++;
    }
    i += chord.length;
  }
  return wide;
}

function muddyPairs(pitched: readonly Note[]): number {
  const low = pitched.filter((n) => n.pitch < 55);
  let pairs = 0;
  low.forEach((a, i) => {
    for (const b of low.slice(i + 1)) {
      if (b.start >= a.end) break;
      if (Math.min(a.end, b.end) - b.start < 0.3) continue;
      const [lower, apart] = [Math.min(a.pitch, b.pitch), Math.abs(a.pitch - b.pitch)];
      if (apart > 0 && ((lower < 36 && apart < 7) || (lower < 48 && apart < 5) || (lower < 52 && apart <= 2))) pairs++;
    }
  });
  return pairs;
}

/** The share of the first half minute of speech that loud notes in the voice's range cover, if it is too much. */
function overVoice(pitched: readonly Note[], speech: readonly Span[]): number | undefined {
  const early = speech.filter((s) => s.start < 30);
  const spoken = early.reduce((sum, s) => sum + Math.min(30, s.end) - s.start, 0);
  const loud = pitched.filter((n) => n.velocity >= 95 && n.pitch >= 64 && n.pitch <= 81 && early.some((s) => n.start >= s.start && n.start <= Math.min(30, s.end)));
  const share = loud.reduce((sum, n) => sum + Math.min(1, n.end - n.start), 0) / Math.max(1, spoken);
  return loud.length >= 15 && share >= 0.3 ? Math.min(1, share) : undefined;
}

/** The share of strong beats in the first 35 s on which two instruments hold notes a semitone apart, if it is too much. Within one instrument's chord that is colour, as in a major seventh. */
function semitoneClashes(pitched: readonly Note[], beat: number): number | undefined {
  let [chords, clashes] = [0, 0];
  const last = Math.min(35, pitched.at(-1)?.end ?? 0);
  for (let at = 0.04; at < last; at += 2 * beat) {
    const heard = pitched.filter((n) => n.start <= at && n.end >= at + 0.14);
    if (heard.length < 2) continue;
    chords++;
    if (heard.some((a) => heard.some((b) => b.pitch === a.pitch + 1 && b.instrument !== a.instrument))) clashes++;
  }
  return clashes >= 4 && clashes / chords >= 0.3 ? clashes / chords : undefined;
}
