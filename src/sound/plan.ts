/** When a Bed is heard and where Sound effects go: worked out from the timeline before any sound is made (ADR 0018). */
import type { Script } from '../script/schema.ts';
import type { Timeline } from '../timing/compile.ts';
import type { Mood, RevealSize } from './names.ts';

export interface Span {
  start: number;
  end: number;
}

export interface BedPlan {
  /** Where someone speaks, without the short gaps between words. */
  speech: Span[];
  /** Longer gaps, where the Bed comes up. */
  pauses: Span[];
  /** Where the Bed is silent before the end: under a Beat that wants none. */
  silences: Span[];
  /** What the Bed feels like, one after the other, each from the Beat `id` on. */
  moods: (Span & { id: string; mood: Mood; section?: string })[];
  /** Where the last Beat begins. A bar begins there too, for from there on a Presentation plays towards the ending. */
  last: number;
  /** The moments that the Bed leads up to, and the Beats they begin. */
  reveals: { at: number; id: string; size: RevealSize }[];
  /** Beats whose narration is so dense that the Bed thins out. */
  dense: Span[];
  lastWord: number;
  /** When the last chord lands. */
  cadence: number;
  fadeStart: number;
  /** From here on the Bed is silent. */
  silent: number;
  /** How long the explainer has to last, so that the ending is heard. */
  end: number;
}

/** Four decimals are enough for a sample at 48 kHz, and keep the plan readable. */
export const tidy = (seconds: number): number => Math.round(seconds * 1e4) / 1e4;

const WITHIN_SPEECH = 0.65;
const PAUSE = 1.2;
const DENSE = 0.72;
/** With less music before it than this, in seconds, nothing can lead up to a reveal. */
const LEADS = 4;
export const LAST_FADE = 1.5;

/** When the Bed begins: at once, or after a silence that the explainer starts with. Its first bar is played then. */
export const beginsAt = ({ silences }: Pick<BedPlan, 'silences'>): number => silences.find((s) => s.start <= 0)?.end ?? 0;

/** The gap between words that a Sound effect or the Bed can use; words closer than 0.65 s are one span. */
export function speechSpans(timeline: Timeline): Span[] {
  const spans: Span[] = [];
  for (const word of timeline.chapters.flatMap((c) => c.beats).flatMap((b) => b.words)) {
    const last = spans.at(-1);
    if (last !== undefined && word.start - last.end < WITHIN_SPEECH) last.end = Math.max(last.end, word.end);
    else spans.push({ start: word.start, end: word.end });
  }
  return spans;
}

/** What a Chapter without a hint feels like. */
function defaultMood(index: number, count: number): Mood {
  if (index === count - 1 && count > 1) return 'resolve';
  return index === 0 ? 'calm' : index % 2 === 1 ? 'curious' : 'bright';
}

/** `voiced`: without a voice the words are only read, so nothing makes room for them. `decaySeconds` is how long the last chord rings. The timeline is the one without that ending. */
export function planBed(script: Script, timeline: Timeline, decaySeconds: number, voiced: boolean): { plan: BedPlan; advice: string[] } {
  const advice: string[] = [];
  const speech = voiced ? speechSpans(timeline) : [];
  const lastWord = speech.at(-1)?.end ?? timeline.duration;
  const cadence = tidy(lastWord + 0.25);
  const silent = tidy(cadence + decaySeconds);
  const dense: Span[] = [];
  const silences: Span[] = [];
  const reveals: BedPlan['reveals'] = [];
  const moods: BedPlan['moods'] = [];
  timeline.chapters.forEach((chapter, c) => {
    const hints = script.chapters[c]!;
    let feels: Pick<BedPlan['moods'][number], 'mood' | 'section'> = { mood: hints.music?.mood ?? defaultMood(c, timeline.chapters.length), ...(hints.music?.section !== undefined ? { section: hints.music.section } : {}) };
    chapter.beats.forEach((beat, b) => {
      const { start, end } = beat;
      const { density = 'auto', mood, section, reveal } = hints.beats[b]!.music ?? {};
      if (mood !== undefined || section !== undefined) feels = { mood: mood ?? feels.mood, ...(section !== undefined ? { section } : {}) };
      const before = moods.at(-1);
      if (before !== undefined && before.mood === feels.mood && before.section === feels.section) before.end = end;
      else moods.push({ id: beat.id, start, end, ...feels });
      if (reveal !== undefined) reveals.push({ at: beat.words[0]?.start ?? start, id: beat.id, size: reveal });
      if (density === 'silent') silences.push({ start, end: Math.min(end, lastWord) });
      const seconds = Math.max(0.5, end - start);
      const level = (beat.words.length / seconds / 4.2) * 0.65 + (beat.cues.length / seconds / 2.5) * 0.35;
      if (density === 'sparse' || (density === 'auto' && Math.min(1, level) >= DENSE)) {
        // It thins out on the first word, not in the pause before it.
        const before = dense.at(-1);
        if (before?.end === start) before.end = end;
        else dense.push({ start: beat.words[0]?.start ?? start, end });
      }
    });
  });
  silences.sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const silence of silences.filter((s) => s.end > s.start)) {
    const last = merged.at(-1);
    if (last !== undefined && silence.start - last.end < 1) last.end = Math.max(last.end, silence.end);
    else merged.push({ ...silence });
  }
  const begins = beginsAt({ silences: merged });
  const ledUpTo = reveals.filter(({ id, at }) => {
    const enough = at - begins >= LEADS;
    if (!enough) advice.push(`beat "${id}": music.reveal does nothing here, for less than ${LEADS} s of music come before it; leave it out`);
    return enough;
  });
  const pauses = speech.slice(1).map((span, i) => ({ start: speech[i]!.end, end: span.start })).filter((gap) => gap.end - gap.start >= PAUSE);
  return {
    plan: { speech, pauses, silences: merged, moods, reveals: ledUpTo, last: timeline.chapters.at(-1)!.beats.at(-1)!.start, dense, lastWord, cadence, fadeStart: tidy(silent - LAST_FADE), silent, end: tidy(silent + 0.4) },
    advice,
  };
}

/** Hold the last Beat until `end`, so that everything made from the timeline lasts as long. */
export function holdUntil(timeline: Timeline, end: number): Timeline {
  if (end <= timeline.duration) return timeline;
  const chapters = [...timeline.chapters];
  const last = chapters.pop()!;
  const beats = [...last.beats];
  beats.push({ ...beats.pop()!, end });
  return { ...timeline, duration: end, chapters: [...chapters, { ...last, end, beats }] };
}
