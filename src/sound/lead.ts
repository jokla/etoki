/**
 * How a Bed leads up to a reveal, in three sizes, chosen by ear:
 * - small: the instruments leave one after the other, playing less and softer, until bass and drums are alone
 * - medium: everybody stops on one chord, which rings until the reveal
 * - big: the music grows over two bars, on a low note that repeats, or over what there is since the last turn
 * The chord is the one that asks for the first chord of what comes, so that the reveal is its answer.
 */
import type { Composition, Note } from './compose.ts';
import { isKit } from './instruments.ts';
import { DRUMS, parseChord } from './notation.ts';
import type { Stretch } from './bars.ts';
import type { Score, ScoreInstrument } from './score.ts';

const SMALL = { beats: 16, alone: 5 };
const MEDIUM = 4;
const BIG = 8;
/** A note that has longer left than this, in seconds, is held rather than struck. */
const HELD = 1;

type Role = ScoreInstrument['role'];

/** The notes of a chord that leans on what follows: its dominant, with the fourth in the place of the third. */
interface Lean {
  bass: number;
  /** All of them from `from` upwards, as often as they fit below `to`. */
  notes(from: number, to?: number): number[];
}

function leaningOn(score: Score, section: string): Lean | undefined {
  const chord = score.sections[section]!.chords?.[0];
  if (chord === undefined) return undefined;
  const root = (parseChord(chord).bass + 7) % 12;
  const low = 36 + root > 40 ? 24 + root : 36 + root;
  const classes = new Set([10, 2, 5, 7].map((step) => (root + step) % 12));
  return { bass: low, notes: (from, to = from + 11) => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((pitch) => classes.has(pitch % 12)) };
}

/** `composition` as played up to the reveals at the ends of `stretches`. Pitches are as the Score writes them. */
export function leadUp(score: Score, { notes, controls }: Composition, stretches: readonly Stretch[], chance: () => number): Composition {
  let [played, pedals] = [[...notes], [...controls]];
  for (const stretch of stretches) {
    if (stretch.leadsTo === undefined) continue;
    const lean = leaningOn(score, stretch.leadsTo.section);
    const { end, beat } = stretch;
    const room = Math.round((end - stretch.start) / beat);
    const before = (beats: number) => end - beats * beat;
    const mine = (note: { start: number }) => note.start >= stretch.start - 0.02 && note.start < end - 0.02;
    const own = played.filter(mine);
    const others = played.filter((n) => !mine(n));
    let { size } = stretch.leadsTo;
    // Without chords there is nothing to hold or to build on.
    if (lean === undefined) size = 'small';
    const lead = size === 'small' ? leave(score, own, { end, beat, room }, chance) : size === 'medium' ? hold(score, own, lean!, before, end) : since(stretch.start, build(score, own, lean!, before, end, beat));
    played = [...others.map((n) => (n.start < stretch.start && n.end > end ? { ...n, end } : n)), ...lead];
    if (size === 'small') continue;
    const from = Math.max(stretch.start, before(size === 'medium' ? MEDIUM : BIG));
    for (const { id, pedal } of score.instruments) {
      if (!pedal) continue;
      pedals = pedals.filter((c) => c.instrument !== id || c.control !== 64 || c.time < from - 0.05 || c.time > end - 0.05);
      pedals.push({ instrument: id, control: 64, value: 0, time: Math.max(0, from - 0.04) });
    }
  }
  return { notes: played, controls: pedals };
}

/** What is left of a build-up that would begin before its stretch does: nothing of it may sound with what came before. A held chord comes in later, and what is struck earlier is left out. */
const since = (start: number, notes: readonly Note[]): Note[] =>
  notes.flatMap((note) => (note.start >= start - 0.02 ? [note] : note.end - start > HELD ? [{ ...note, start }] : []));

/** What each role plays under a reveal is as loud as what it played before. */
function usual(own: readonly Note[], id: string, otherwise: number): number {
  const mine = own.filter((n) => n.instrument === id);
  return mine.length === 0 ? otherwise : mine.reduce((sum, n) => sum + n.velocity, 0) / mine.length;
}

const withRole = (score: Score, ...roles: Role[]) => score.instruments.filter((i) => roles.includes(i.role));
const stop = (own: readonly Note[], at: number, stays: (id: string) => boolean = () => false): Note[] => own.filter((n) => stays(n.instrument) || n.start < at - 0.03).map((n) => (stays(n.instrument) ? n : { ...n, end: Math.min(n.end, at - 0.02) }));

/** Those that stay when the others leave: bass and drums, or what comes closest. */
export function staying(score: Score): Set<string> {
  const drums = withRole(score, 'percussion');
  const rhythm = drums.length > 0 ? drums : withRole(score, 'arp', 'chords').slice(0, 1);
  return new Set([...withRole(score, 'bass'), ...rhythm].map((i) => i.id));
}

function leave(score: Score, own: readonly Note[], { end, beat, room }: { end: number; beat: number; room: number }, chance: () => number): Note[] {
  const stay = staying(score);
  const over = Math.min(SMALL.beats, room);
  const alone = Math.min(SMALL.alone, over / 3);
  const leaving = score.instruments.filter((i) => !stay.has(i.id));
  // The melody leaves first, and what holds the chords last.
  const order: Role[] = ['lead', 'arp', 'chords', 'pad'];
  const turns = [...leaving].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role)).map((i) => i.id);
  return own.flatMap((note): Note[] => {
    const left = (end - note.start) / beat;
    if (left > over) return [note];
    if (stay.has(note.instrument)) return [{ ...note, velocity: Math.round(note.velocity * (0.86 + 0.14 * (left / over))) }];
    // From 0, where it begins to leave, to 1, where it is gone.
    const gone = alone + ((over - alone) * 0.45 * (turns.length - 1 - turns.indexOf(note.instrument))) / Math.max(1, turns.length);
    const progress = (over - left) / (over - gone);
    if (progress >= 1) return [];
    const place = (((left * 2) % 2) + 2) % 2;
    const onBeat = Math.min(place, 2 - place) < 0.25;
    if (chance() < progress * (onBeat ? 0.55 : 1.3)) return [];
    return [{ ...note, velocity: Math.max(12, Math.round(note.velocity * (1 - 0.62 * progress))) }];
  });
}

/** Who plays the chords and the low notes: in a piano's left hand, both. */
function hands(score: Score): { chords: ScoreInstrument[]; bass: ScoreInstrument[] } {
  const [chords, bass, arp] = [withRole(score, 'chords'), withRole(score, 'bass'), withRole(score, 'arp').slice(0, 1)];
  return { chords: chords.length > 0 || withRole(score, 'pad').length > 0 ? chords : arp, bass: bass.length > 0 ? bass : arp };
}

/** In a jazz group the chords lie lower, in a hand's reach. */
const lowest = ({ swing }: Score) => (swing > 0 ? 51 : 57);

function hold(score: Score, own: readonly Note[], lean: Lean, before: (beats: number) => number, end: number): Note[] {
  const from = before(MEDIUM);
  const chord = lean.notes(lowest(score));
  const { chords, bass } = hands(score);
  const both = (i: ScoreInstrument) => chords.includes(i) && bass.includes(i);
  const note = (instrument: string, pitch: number, velocity: number, late: number): Note => ({ instrument, pitch, velocity: Math.round(velocity), start: from + late, end: end - 0.02 });
  return [
    ...stop(own, from),
    ...score.instruments.flatMap((instrument): Note[] => {
      const { id, role } = instrument;
      if (both(instrument)) return [lean.bass, ...chord].map((pitch, i) => note(id, pitch, usual(own, id, 55) + 3 - i, i * 0.02));
      if (role === 'bass') return [note(id, lean.bass, usual(own, id, 64), 0)];
      if (role === 'chords' && score.swing > 0) return chord.map((pitch, i) => note(id, pitch, usual(own, id, 55) + 3 - i, i * 0.014));
      if (role === 'pad') return (score.swing > 0 ? chord.slice(0, 3) : [...chord, chord[1]! + 12]).map((pitch) => note(id, pitch, usual(own, id, 46) + 10, 0));
      if (role === 'lead') return lean.notes(66, 78).filter((_, i) => i === 0 || i === 1 || i === 3).map((pitch, i) => note(id, pitch, 56 - 2 * i, 0.05 * i));
      return [];
    }),
  ];
}

function build(score: Score, own: readonly Note[], lean: Lean, before: (beats: number) => number, end: number, beat: number): Note[] {
  const from = before(BIG);
  const jazz = score.swing > 0;
  const { chords, bass } = hands(score);
  const arps = new Set(withRole(score, 'arp').filter((i) => !chords.includes(i) && !bass.includes(i)).map((i) => i.id));
  // In jazz the drums play on for the first half, so that the chords alone tell at first that something is coming.
  const time = new Set(jazz ? withRole(score, 'percussion').map((i) => i.id) : []);
  const half = before(BIG / 2);
  const out = stop(own, from, (id) => arps.has(id) || time.has(id)).flatMap((n): Note[] => (!time.has(n.instrument) || n.start < from ? [n] : n.start >= half - 0.03 ? [] : [{ ...n, end: Math.min(n.end, half - 0.02) }]));
  /** `left`: beats before the reveal. */
  const note = (instrument: string, pitch: number, velocity: number, left: number, beats: number) => out.push({ instrument, pitch, velocity: Math.round(velocity), start: before(left), end: Math.min(end - 0.02, before(left - beats)) });
  const grown = (left: number) => 1 - left / BIG;
  for (const { id } of bass) {
    // Jazz stays in quarters, as the walking before it; elsewhere it beats in eighths throughout.
    for (let left = BIG; left > 0; left -= jazz ? 1 : 0.5) note(id, lean.bass, 58 + 32 * grown(left), left, jazz ? 0.9 : 0.4);
  }
  const chord = lean.notes(lowest(score));
  const pads = withRole(score, 'pad');
  for (const { id } of pads) {
    for (const pitch of chord.slice(0, 3)) note(id, pitch, 50, BIG, BIG / 2);
    for (const pitch of jazz ? lean.notes(53).slice(0, 3) : lean.notes(65, 74)) note(id, pitch, jazz ? 58 : 66, BIG / 2, BIG / 2);
  }
  if (jazz || pads.length === 0) {
    // The same chord, one step higher each time, and sooner each time.
    const steps = lean.notes(lowest(score), 90);
    const strikes = [[8, 1.9], [6, 1.9], [4, 0.95], [3, 0.95], [2, 0.9], [1, 0.85]] as const;
    for (const { id, sound } of chords.slice(0, 1)) if (!isKit(sound)) strikes.forEach(([left, beats], i) => steps.slice(i, i + 4).forEach((pitch) => note(id, pitch, 48 + 28 * grown(left), left, beats)));
  }
  if (jazz) {
    // A run up to the melody's first note.
    for (const { id } of withRole(score, 'lead')) lean.notes(63, 90).slice(0, 8).forEach((pitch, i) => note(id, pitch, 46 + 3.5 * i, 4 - i / 2, 0.45));
  }
  for (const { id, sound } of withRole(score, 'percussion')) {
    if (!isKit(sound)) {
      for (let left = 4; left > 0; left -= left > 2 ? 1 : 0.5) note(id, lean.bass + 12, 40 + 40 * grown(left), left, 0.45);
    } else if (jazz || sound === 'jazz-drums') {
      // No roll and no swell: on brushes and a small ride they are only noise.
      for (let left = jazz ? BIG / 2 : BIG; left > 0; left -= 2) {
        note(id, DRUMS.ride!, 32 + 18 * grown(left), left, 1.8);
        note(id, DRUMS['hh-pedal']!, 36 + 10 * grown(left), left - 1, 0.4);
      }
      out.push({ instrument: id, pitch: DRUMS.kick!, velocity: 58, start: end, end: end + 0.4 }, { instrument: id, pitch: DRUMS.ride!, velocity: 60, start: end, end: end + 1.5 });
    } else {
      const step = 0.085;
      const count = Math.floor((6 * beat - 0.05) / step);
      for (let i = 0; i < count; i++) out.push({ instrument: id, pitch: DRUMS.crash!, velocity: Math.max(1, Math.round(8 + 38 * (i / count) ** 1.6)), start: before(6) + i * step, end: before(6) + i * step + 0.3 });
      out.push({ instrument: id, pitch: DRUMS.crash!, velocity: 54, start: end, end: end + 2 }, { instrument: id, pitch: DRUMS.kick!, velocity: 62, start: end, end: end + 0.3 });
    }
  }
  return out;
}
