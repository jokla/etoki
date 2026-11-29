import type { Pipeline } from './model.ts';

/** One frame slot of the cycle and the AI models it goes to (none: the slot is idle). */
export interface FrameSlot {
  index: number;
  /** Milliseconds from the start of the cycle. */
  time: number;
  models: string[];
}

/** One AI model working on one frame, in milliseconds from the start of the cycle. */
export interface Work {
  model: string;
  frame: number;
  start: number;
  /** May pass the cycle length: the work then runs into the next cycle. */
  end: number;
}

export interface Span {
  start: number;
  end: number;
}

/** What one schedule cycle does, in milliseconds from its start. */
export interface Cycle {
  /** Cycle length. */
  length: number;
  frames: FrameSlot[];
  /** In frame order, then schedule order. */
  work: Work[];
  gpu: {
    /** When the GPU is busy, merged and in time order, within one cycle (work that runs past its end wraps round). */
    busy: Span[];
    /** When two or more models run on the GPU at once. */
    overlaps: (Span & { models: string[] })[];
  };
}

const EPSILON = 1e-9;

/**
 * Simulate one cycle of the Pipeline Model's schedule, in steady state: frame `i` arrives
 * at `i / frameRate`, goes to every model whose offset and period pick it, and that model
 * then keeps the GPU busy for its latency. Work is not queued: if two models run at once,
 * that is reported as an overlap (a schedule mistake to show, not to fix). Pure.
 */
export function simulateCycle(model: Pipeline): Cycle {
  const schedule = model.schedule ?? { cycle: 100, frameRate: 60, models: [] };
  const interval = 1000 / schedule.frameRate;
  const count = Math.ceil(schedule.cycle / interval - EPSILON);
  const stages = new Map(model.stages.map((s) => [s.id, s]));
  const periods = schedule.models.map((m) => ({
    id: m.model,
    offset: m.offset,
    period: m.period ?? Math.max(1, Math.round(schedule.frameRate / (stages.get(m.model)?.rate ?? schedule.frameRate))),
    latency: stages.get(m.model)?.latency ?? 0,
  }));

  const frames: FrameSlot[] = [];
  const work: Work[] = [];
  for (let index = 0; index < count; index++) {
    const time = index * interval;
    const models = periods.filter((p) => index >= p.offset && (index - p.offset) % p.period === 0);
    frames.push({ index, time, models: models.map((m) => m.id) });
    for (const m of models) work.push({ model: m.id, frame: index, start: time, end: time + m.latency });
  }

  // Steady state: work running past the cycle end also occupies the start of the cycle.
  const pieces = work.flatMap((w) => {
    const inside = { model: w.model, start: w.start, end: Math.min(w.end, schedule.cycle) };
    return w.end > schedule.cycle + EPSILON ? [inside, { model: w.model, start: 0, end: w.end - schedule.cycle }] : [inside];
  });
  return { length: schedule.cycle, frames, work, gpu: { busy: merge(pieces), overlaps: overlaps(pieces) } };
}

function merge(pieces: readonly Span[]): Span[] {
  const sorted = [...pieces].filter((p) => p.end - p.start > EPSILON).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const p of sorted) {
    const last = out.at(-1);
    if (last !== undefined && p.start <= last.end + EPSILON) last.end = Math.max(last.end, p.end);
    else out.push({ start: p.start, end: p.end });
  }
  return out;
}

/** Sweep the pieces' edges and report every stretch where more than one is running. */
function overlaps(pieces: readonly (Span & { model: string })[]): (Span & { models: string[] })[] {
  const edges = [...new Set(pieces.flatMap((p) => [p.start, p.end]))].sort((a, b) => a - b);
  const out: (Span & { models: string[] })[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const start = edges[i]!;
    const end = edges[i + 1]!;
    if (end - start < EPSILON) continue;
    const running = pieces.filter((p) => p.start <= start + EPSILON && p.end >= end - EPSILON);
    if (running.length < 2) continue;
    const models = [...new Set(running.map((p) => p.model))];
    const last = out.at(-1);
    // One clash from its first moment to its last, whoever joins or leaves in between.
    if (last !== undefined && Math.abs(last.end - start) < EPSILON) {
      last.end = end;
      last.models = [...new Set([...last.models, ...models])];
    } else out.push({ start, end, models });
  }
  return out;
}
