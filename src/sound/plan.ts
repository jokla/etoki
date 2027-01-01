/** When a Bed is heard and where Sound effects go: worked out from the timeline before any sound is made (ADR 0018). */
import type { Script } from '../script/schema.ts';
import type { Timeline } from '../timing/compile.ts';
import type { Mood } from './names.ts';

export interface Span {
  start: number;
  end: number;
}

export interface BedPlan {
  /** Where someone speaks, without the short gaps between words. */
  speech: Span[];
  /** Longer gaps, where the Bed comes up. */
  pauses: Span[];
  /** Where the Bed is silent before the end: before a reveal, or under a Beat that wants none. */
  silences: Span[];
  chapters: (Span & { id: string; mood: Mood; section?: string })[];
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
const REVEAL_SILENCE = 1.5;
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
  timeline.chapters.forEach((chapter, c) => {
    const hints = script.chapters[c]!;
    if (hints.music?.revealSilence === true) {
      const word = chapter.beats.flatMap((b) => b.words)[0]?.start ?? chapter.start;
      if (word >= 2) silences.push({ start: tidy(word - REVEAL_SILENCE), end: word });
      else advice.push(`chapter "${chapter.id}": music.revealSilence does nothing here, for the first word comes less than 2 s into the explainer; leave it out`);
    }
    chapter.beats.forEach((beat, b) => {
      const { start, end } = beat;
      const density = hints.beats[b]!.music?.density ?? 'auto';
      if (density === 'silent') silences.push({ start, end: Math.min(end, lastWord) });
      const seconds = Math.max(0.5, end - start);
      const level = (beat.words.length / seconds / 4.2) * 0.65 + (beat.cues.length / seconds / 2.5) * 0.35;
      if (density === 'sparse' || (density === 'auto' && Math.min(1, level) >= DENSE)) dense.push({ start, end });
    });
  });
  silences.sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const silence of silences.filter((s) => s.end > s.start)) {
    const last = merged.at(-1);
    if (last !== undefined && silence.start - last.end < 1) last.end = Math.max(last.end, silence.end);
    else merged.push({ ...silence });
  }
  const chapters = timeline.chapters.map(({ id, start, end }, i) => {
    const { mood, section } = script.chapters[i]!.music ?? {};
    return { id, start, end, mood: mood ?? defaultMood(i, timeline.chapters.length), ...(section !== undefined ? { section } : {}) };
  });
  const pauses = speech.slice(1).map((span, i) => ({ start: speech[i]!.end, end: span.start })).filter((gap) => gap.end - gap.start >= PAUSE);
  return {
    plan: { speech, pauses, silences: merged, chapters, dense, lastWord, cadence, fadeStart: tidy(silent - LAST_FADE), silent, end: tidy(silent + 0.4) },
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
