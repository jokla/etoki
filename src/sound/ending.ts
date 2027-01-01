/**
 * How a Bed comes home. Everybody knows when the last word is, so nothing has to stop short for the ending:
 * - the music settles a little before the part called `resolve` begins
 * - over the last bars it plays less and softer, and then goes into the closing chords
 * - the tempo is steady until the closing chords; over those it slows down, and the last one lands exactly where the plan has it
 */
import type { Control, Note } from './compose.ts';
import type { Score, ScoreInstrument } from './score.ts';

/** Beats in which the music settles before the last part, and before the closing chords. */
export const SETTLES = 6;
export const WINDS_DOWN = 6;

type Role = ScoreInstrument['role'];
/** How much softer each role is at the end of it, and how many of its notes between the beats are left out by then. */
const LESS: Record<Role, { soft: number; out: number }> = {
  percussion: { soft: 0.45, out: 0.7 },
  lead: { soft: 0.4, out: 0.5 },
  chords: { soft: 0.28, out: 0.45 },
  arp: { soft: 0.25, out: 0.2 },
  bass: { soft: 0.18, out: 0.5 },
  pad: { soft: 0.1, out: 0 },
};

/** The notes, fewer and softer towards `at`, in the `beats` before it. `share`: how much of it, from 0 to 1. */
export function windDown(score: Score, notes: readonly Note[], { at, beats, beat, share }: { at: number; beats: number; beat: number; share: number }, chance: () => number): Note[] {
  const roles = new Map(score.instruments.map(({ id, role }) => [id, role]));
  return notes.flatMap((note): Note[] => {
    const left = (at - note.start) / beat;
    if (left > beats || left < 0.02) return [note];
    const gone = (1 - left / beats) * share;
    const { soft, out } = LESS[roles.get(note.instrument)!];
    const place = ((left % 1) + 1) % 1;
    const between = Math.min(place, 1 - place) > 0.2;
    if (between && chance() < gone * out) return [];
    return [{ ...note, velocity: Math.max(12, Math.round(note.velocity * (1 - soft * gone))) }];
  });
}

/** The bars from the last turn of the story to the last chord. */
export interface Ending {
  /** Beats in bars, before the closing chords. */
  beats: number;
  /** Seconds of one beat, until it slows down. */
  beat: number;
  slowing: Slowing;
}

/** The closing chords are written in even beats, and then slowed down. */
export interface Slowing {
  /** When the last chord lands in even beats. */
  lands: number;
  /** When something in even beats is really played. */
  played(time: number): number;
}

/** Beats that slow down: the closing chords, and no fewer than these. */
const SLOWS = 4;
/** How much longer those take in all. Within these limits it sounds meant, and it makes up for what does not fit into bars. */
const SLOWER = { least: 0.04, best: 0.12, most: 0.2 };
/** What a last bar of so many beats costs, against being as much off the tempo. One that is cut short anywhere else than in the middle sounds like a mistake right before the end. */
const CUT = { half: 0.006, limping: 0.08 };

/** From `from` to the last chord at `cadence`, with `lead` beats of closing chords: whole bars at nearly the Score's tempo, and only then slower. */
export function endingFrom(from: number, cadence: number, { lead, beat, perBar }: { lead: number; beat: number; perBar: number }): Ending {
  const exact = (cadence - from) / beat;
  // In a very short explainer the closing chords begin before it does.
  if (exact < lead) return { beats: 0, beat, slowing: { lands: cadence, played: (time) => time } };
  let best = { beats: 0, pace: 1, slow: 0, over: 1, cost: Infinity };
  for (let beats = Math.max(0, Math.floor(exact - lead) - perBar); beats <= Math.ceil(exact - lead) + 1; beats++) {
    const over = Math.min(Math.max(lead, SLOWS), beats + lead);
    const slow = Math.min(SLOWER.most, Math.max(SLOWER.least, (exact - beats - lead) / over));
    const pace = exact / (beats + lead + slow * over);
    const rest = beats % perBar;
    const cost = Math.abs(pace - 1) + Math.abs(slow - SLOWER.best) / 10 + (rest === 0 ? 0 : rest * 2 === perBar ? CUT.half : CUT.limping);
    if (cost < best.cost) best = { beats, pace, slow, over, cost };
  }
  const { beats, slow } = best;
  const pace = best.pace * beat;
  const room = best.over * pace;
  const lands = cadence - slow * room;
  const begins = lands - room;
  return { beats, beat: pace, slowing: { lands, played: (time) => (time <= begins ? time : time >= lands ? time + slow * room : time + (slow * (time - begins) ** 2) / room) } };
}

export const slowed = (notes: readonly Note[], controls: readonly Control[], { played }: Slowing): { notes: Note[]; controls: Control[] } => ({
  notes: notes.map((n) => ({ ...n, start: played(n.start), end: played(n.end) })),
  controls: controls.map((c) => ({ ...c, time: played(c.time) })),
});
