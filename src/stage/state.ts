import { parseDuration } from '../script/schema.ts';

/** Where an element is in its appear/hide life cycle at one moment. */
export type Visibility = 'hidden' | 'showing' | 'visible' | 'hiding';

/** The state of one addressable element at one moment. Later tickets add emphasis, focus, progress. */
export interface ElementState {
  /** 0..1, from appear/hide. */
  opacity: number;
  visibility: Visibility;
}

/** A Cue already resolved to the canonical key of its target ("note" or "diagram.detector"). */
export interface ResolvedCue {
  key: string;
  action: string;
  args: string[];
  time: number;
}

/** The core Cue action vocabulary; Plugins add actions for their own Components. */
export const CORE_ACTIONS: readonly string[] = ['appear', 'hide', 'highlight', 'dim', 'pulse', 'flow', 'focus', 'reveal', 'play'];

/** Default length of a Cue's transition, in seconds. */
export const DEFAULT_TRANSITION = 0.4;

/** Ease in and out (cubic). */
export function ease(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** A Cue's transition length: its first duration argument (e.g. `{note appear 1s}`) or the default. */
export function transitionLength(args: readonly string[]): number {
  const arg = args.find((a) => /^\d+(\.\d+)?(ms|s)$/.test(a));
  return arg !== undefined ? parseDuration(arg) : DEFAULT_TRANSITION;
}

/**
 * Fold an element's Cues (sorted by time) into its state at `time`.
 * Deterministic: depends only on the Cues before `time`. A transition interrupted by a
 * later Cue continues from wherever it had got to.
 */
export function foldState(initiallyVisible: boolean, cues: readonly ResolvedCue[], time: number): ElementState {
  let opacity = initiallyVisible ? 1 : 0;
  let visibility: Visibility = initiallyVisible ? 'visible' : 'hidden';
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]!;
    if (cue.time > time) break;
    if (cue.action !== 'appear' && cue.action !== 'hide') continue;
    const target = cue.action === 'appear' ? 1 : 0;
    const next = cues.slice(i + 1).find((c) => c.action === 'appear' || c.action === 'hide');
    // Evaluate this transition up to now, or up to the next one if that has started.
    const until = next !== undefined && next.time <= time ? next.time : time;
    const length = transitionLength(cue.args);
    const progress = length <= 0 ? 1 : Math.min(1, (until - cue.time) / length);
    const from = opacity;
    opacity = from + (target - from) * ease(progress);
    visibility = progress >= 1 ? (target === 1 ? 'visible' : 'hidden') : target === 1 ? 'showing' : 'hiding';
  }
  return { opacity, visibility };
}
