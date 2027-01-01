/**
 * How a Bed comes home. Everybody knows when the last word is, so nothing has to stop short for the ending:
 * - the music settles a little before the part called `resolve` begins
 * - over the last bars it plays less and softer, and then goes into the closing chords
 * - over the closing chords it slows down, and the last one lands exactly where the plan has it
 */
import type { Control, Note } from './compose.ts';
import type { Score, ScoreInstrument } from './score.ts';

/** Beats in which the music settles before the last part, and before the closing chords. */
export const SETTLES = 6;
export const WINDS_DOWN = 8;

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

/** How much slower the last beat is than the others, and the beats before the closing chords in which that begins. */
const SLOWER = 0.3;
const EARLY = 4;

/** The ending is written in even beats, and then slowed down. */
export interface Slowing {
  /** When the last chord lands in even beats. */
  lands: number;
  /** When something in even beats is really played. */
  played(time: number): number;
}

/** `lead`: beats from the first closing chord to the last, which lands at `cadence`. */
export function slowing(cadence: number, lead: number, beat: number): Slowing {
  // In a very short explainer there is no room for it.
  const over = Math.min(lead + EARLY, Math.floor((cadence / beat - 2) * 0.6));
  if (over < 2) return { lands: cadence, played: (time) => time };
  const room = over * beat;
  const more = (SLOWER * room) / 2;
  const lands = cadence - more;
  const from = lands - room;
  return { lands, played: (time) => (time <= from ? time : time >= lands ? time + more : time + (SLOWER * (time - from) ** 2) / (2 * room)) };
}

export const slowed = (notes: readonly Note[], controls: readonly Control[], { played }: Slowing): { notes: Note[]; controls: Control[] } => ({
  notes: notes.map((n) => ({ ...n, start: played(n.start), end: played(n.end) })),
  controls: controls.map((c) => ({ ...c, time: played(c.time) })),
});
