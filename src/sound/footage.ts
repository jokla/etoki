/** Where the videos of an explainer play their own sound, for the Bed to make room. */
import { soundRuns } from '../frame/sound.ts';
import type { Project } from '../project/load.ts';
import type { BedPlan, Span } from './plan.ts';

/** Between two videos that play alone, a Bed that came back for less than this would only be a scrap of music. */
const WORTH_IT = 3;

export interface FootageSpans {
  /** Heard together with the Bed, which goes down. */
  footage: Span[];
  /** Heard without it. */
  alone: Span[];
}

export function footageSpans({ scene, components }: Pick<Project, 'scene' | 'components'>, { cadence }: Pick<BedPlan, 'cadence'>): FootageSpans {
  const spans: FootageSpans = { footage: [], alone: [] };
  for (const { time, duration, alone } of soundRuns(scene, components)) spans[alone === true ? 'alone' : 'footage'].push({ start: time, end: time + duration });
  const merged: Span[] = [];
  for (const span of spans.alone.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last !== undefined && span.start - last.end < WORTH_IT) last.end = Math.max(last.end, span.end);
    else merged.push(span);
  }
  // A Bed whose last chord would land meanwhile has nothing to come back for.
  for (const span of merged) if (span.end > cadence) span.end = Math.max(span.end, scene.timeline.duration);
  return { ...spans, alone: merged };
}
