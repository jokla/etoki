/**
 * How the voice speaks in each mood. Kokoro has no setting for feeling. But each of its voices is a file with one row of numbers
 * per length of text, and half of a row is how the voice sounds, the other half its melody and pace. Turning up that second half
 * lifts the melody and livens it, turning it down lowers and calms it, and the voice stays the same person.
 */
import type { Mood } from '../sound/names.ts';

/** `lift`: how much of the voice's own melody, where 1 is all of it. `pace`: against the speed that is asked for. */
export const VOICE_MOODS: Record<Mood, { lift: number; pace: number }> = {
  calm: { lift: 0.8, pace: 0.92 },
  curious: { lift: 1.15, pace: 1 },
  tense: { lift: 0.88, pace: 1.08 },
  bright: { lift: 1.25, pace: 1.03 },
  lively: { lift: 1.4, pace: 1.06 },
  resolve: { lift: 0.95, pace: 0.97 },
};

/** The numbers in a row, and where its melody begins. */
const ROW = 256;
const MELODY = 128;
/** In sounds of speech. The rows for less are far from all others, so that "Seven!" alone sounds like somebody else: this one stands in for them. */
const SHORTEST = 40;

/** A voice's file (32-bit floats) as it is used: for short lines too, and in a mood. */
export function voiceStyle(file: Uint8Array, mood?: Mood): Uint8Array {
  const rows = new Float32Array(file.slice().buffer);
  const lift = mood === undefined ? 1 : VOICE_MOODS[mood].lift;
  for (let row = 0; row < rows.length / ROW; row++) {
    if (row < SHORTEST) rows.copyWithin(row * ROW, SHORTEST * ROW, (SHORTEST + 1) * ROW);
  }
  for (let i = 0; i < rows.length; i++) if (i % ROW >= MELODY) rows[i]! *= lift;
  return new Uint8Array(rows.buffer);
}

/** The name under which a voice in a mood is asked for. */
export const styleName = (voice: string, mood?: Mood): string => (mood === undefined ? voice : `${voice}~${mood}`);
