import { TONES, z } from 'etoki';

const Id = z.string().regex(/^[a-z][a-z0-9-]*$/, 'use lower-case letters, digits and hyphens, starting with a letter');

const StageSchema = z
  .object({
    id: Id,
    label: z.string().min(1).optional(),
    /** Frames per second the stage handles. */
    rate: z.number().positive(),
    /** Milliseconds one frame spends in the stage. */
    latency: z.number().min(0),
    /** Whether the stage runs on the GPU. */
    gpu: z.boolean().default(false),
    /** What it is, by the name of an icon. */
    icon: z.string().min(1).optional(),
    /** Its colour by number, which the project's Style decides. */
    tone: z.number().int().min(1).max(TONES).optional(),
  })
  .strict();

const ConnectionSchema = z
  .object({
    /** Defaults to "from-to". */
    id: Id.optional(),
    from: Id,
    to: Id,
    /** Frames per second travelling along it. */
    rate: z.number().positive().optional(),
  })
  .strict();

export type Stage = z.infer<typeof StageSchema>;
export type Connection = z.infer<typeof ConnectionSchema>;

export const connectionId = (c: Connection): string => c.id ?? `${c.from}-${c.to}`;

const ScheduledModelSchema = z
  .object({
    /** The id of a GPU stage (an AI model). */
    model: Id,
    /** The first frame of the cycle the model gets (0 is the first). */
    offset: z.number().int().min(0).default(0),
    /** Frames from one of its frames to the next; defaults to the frame rate divided by the stage's rate. */
    period: z.number().int().positive().optional(),
  })
  .strict();

const ScheduleSchema = z
  .object({
    /** Length of one schedule cycle, in milliseconds. */
    cycle: z.number().positive().default(100),
    /** Frames per second arriving at the scheduler. */
    frameRate: z.number().positive().default(60),
    models: z.array(ScheduledModelSchema).default([]),
  })
  .strict();

export type ScheduledModel = z.infer<typeof ScheduledModelSchema>;
export type Schedule = z.infer<typeof ScheduleSchema>;

/** The Pipeline Model: stages, connections and the schedule the frame router follows. */
export const PipelineModel = z
  .object({
    stages: z.array(StageSchema).min(1, 'a pipeline needs at least one stage'),
    connections: z.array(ConnectionSchema).default([]),
    schedule: ScheduleSchema.optional(),
    /**
     * Seconds of video per second of the schedule's clock, for slow motion: 60 plays a
     * 16.7 ms frame slot in one second.
     */
    timeScale: z.number().positive().default(1),
  })
  .strict()
  .superRefine((model, ctx) => {
    const ids = new Set<string>();
    model.stages.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: 'custom', path: ['stages', i, 'id'], message: `stage id "${s.id}" is used twice` });
      ids.add(s.id);
    });
    const stageIds = new Set(model.stages.map((s) => s.id));
    let broken = false;
    model.connections.forEach((c, i) => {
      for (const end of ['from', 'to'] as const) {
        if (!stageIds.has(c[end])) {
          broken = true;
          ctx.addIssue({ code: 'custom', path: ['connections', i, end], message: `no stage "${c[end]}" (stages: ${[...stageIds].join(', ')})` });
        }
      }
      const id = connectionId(c);
      if (ids.has(id)) ctx.addIssue({ code: 'custom', path: ['connections', i], message: `connection id "${id}" is already used; give the connection its own "id"` });
      ids.add(id);
    });
    model.schedule?.models.forEach((m, i) => {
      const stage = model.stages.find((s) => s.id === m.model);
      if (stage === undefined) ctx.addIssue({ code: 'custom', path: ['schedule', 'models', i, 'model'], message: `no stage "${m.model}" (stages: ${[...stageIds].join(', ')})` });
      else if (!stage.gpu) ctx.addIssue({ code: 'custom', path: ['schedule', 'models', i, 'model'], message: `stage "${m.model}" does not run on the GPU; only GPU stages (gpu: true) are scheduled` });
    });
    if (!broken && topological(model).length < model.stages.length) {
      ctx.addIssue({ code: 'custom', path: ['connections'], message: 'the connections form a cycle; a pipeline must have a start and an end' });
    }
  });

export type Pipeline = z.infer<typeof PipelineModel>;

/** Stage ids in an order where every stage follows its predecessors (short if there is a cycle). */
function topological(model: Pick<Pipeline, 'stages' | 'connections'>): string[] {
  const incoming = new Map(model.stages.map((s) => [s.id, 0]));
  for (const c of model.connections) incoming.set(c.to, (incoming.get(c.to) ?? 0) + 1);
  const order: string[] = [];
  const ready = model.stages.filter((s) => incoming.get(s.id) === 0).map((s) => s.id);
  while (ready.length > 0) {
    const id = ready.shift()!;
    order.push(id);
    for (const c of model.connections) {
      if (c.from !== id) continue;
      incoming.set(c.to, incoming.get(c.to)! - 1);
      if (incoming.get(c.to) === 0) ready.push(c.to);
    }
  }
  return order;
}

/** The slowest path through the pipeline, and its total latency in milliseconds. */
export function endToEndLatency(model: Pipeline): { total: number; path: Stage[] } {
  const byId = new Map(model.stages.map((s) => [s.id, s]));
  const best = new Map<string, { total: number; path: Stage[] }>();
  for (const id of topological(model)) {
    const stage = byId.get(id)!;
    let before = { total: 0, path: [] as Stage[] };
    for (const c of model.connections) {
      const candidate = c.to === id ? best.get(c.from) : undefined;
      if (candidate !== undefined && candidate.total > before.total) before = candidate;
    }
    best.set(id, { total: before.total + stage.latency, path: [...before.path, stage] });
  }
  return [...best.values()].reduce((a, b) => (b.total > a.total ? b : a));
}
