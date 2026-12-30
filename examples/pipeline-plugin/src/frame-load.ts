import { chart, closest, defineComponent, TONES, z, type ChartData } from 'etoki';
import type { Pipeline } from './model.ts';
import { simulateCycle } from './simulate.ts';

const Id = z.string().regex(/^[a-z][a-z0-9-]*$/, 'use lower-case letters, digits and hyphens, starting with a letter');

const Params = z
  .object({
    title: z.string().min(1).default('GPU work per frame'),
    /**
     * The schedules to compare, by name: for each, the first frame that every scheduled AI model starts on, such as
     * `{ together: { detector: 0, tracker: 0 }, staggered: { detector: 0, tracker: 1 } }`. They are the chart's
     * Versions, the first one shown at the start. By default, the Model's own schedule alone.
     */
    schedules: z.record(Id, z.record(Id, z.number().int().min(0))).optional(),
    /** The colour of the bars by number, 1 to 5, which the Style decides. */
    tone: z.number().int().min(1).max(TONES).default(1),
  })
  .strict();
type Params = z.infer<typeof Params>;

/** The most bars the core chart takes. Its own message would speak of items, which the author has not written. */
const MOST = 12;

const rounded = (value: number, decimals: number) => Number(value.toFixed(decimals));

/** Milliseconds of GPU work that each frame of the cycle causes, whenever that work is done. */
function loadOf(model: Pipeline): number[] {
  const { frames, work } = simulateCycle(model);
  // Adding up decimals is a little off, and the chart writes as many digits as a value has.
  return frames.map(({ index }) => rounded(work.filter((w) => w.frame === index).reduce((sum, w) => sum + w.end - w.start, 0), 3));
}

/** The Model with its AI models starting on other frames. */
function startingOn(model: Pipeline, starts: Readonly<Record<string, number>>): Pipeline {
  const schedule = model.schedule!;
  return { ...model, schedule: { ...schedule, models: schedule.models.map((m) => ({ ...m, offset: starts[m.model]! })) } };
}

/** What does not fit the Model in the schedules to compare, written for the author. */
function problemIn(schedules: NonNullable<Params['schedules']>, model: Pipeline): string | undefined {
  const names = Object.keys(schedules);
  if (names.length === 0) return 'params.schedules: name at least one schedule, or leave "schedules" out to draw the one in the Model';
  const scheduled = model.schedule!.models.map((m) => m.model);
  const twice = scheduled.find((id, i) => scheduled.indexOf(id) !== i);
  if (twice !== undefined) return `params.schedules: "${twice}" is scheduled twice in the Model, so one starting frame cannot say when it runs; leave "schedules" out`;
  const last = simulateCycle(model).frames.length - 1;
  for (const [name, starts] of Object.entries(schedules)) {
    const where = `params.schedules.${name}`;
    for (const [id, frame] of Object.entries(starts)) {
      if (!scheduled.includes(id)) {
        const near = closest(id, scheduled);
        return `${where}: "${id}" is not scheduled in the Model${near === undefined ? '' : `; did you mean "${near}"?`} (scheduled: ${scheduled.join(', ')})`;
      }
      if (frame > last) return `${where}: "${id}" starts on frame ${frame}, but the cycle has only frames 0 to ${last}`;
    }
    const missing = scheduled.find((id) => starts[id] === undefined);
    if (missing !== undefined) return `${where}: say which frame "${missing}" starts on, e.g. ${missing}: 0`;
  }
  return undefined;
}

/** The work of each frame as the data of the core chart: a bar for each, and the time until the next frame as the limit. */
function asChart({ title, schedules, tone }: Params, model: Pipeline): ChartData {
  if (model.schedule === undefined) throw new Error('the Model has no "schedule"; add one (cycle, frameRate, models) to draw pipeline/frame-load');
  const problem = schedules === undefined ? undefined : problemIn(schedules, model);
  if (problem !== undefined) throw new Error(problem);
  const versions = Object.entries(schedules ?? {}).map(([name, starts]) => ({ name, load: loadOf(startingOn(model, starts)) }));
  const own = loadOf(model);
  if (own.length > MOST) throw new Error(`the cycle has ${own.length} frames, too many to read as bars (at most ${MOST}); give the Model a shorter "cycle"`);
  return {
    layout: 'bars',
    title,
    suffix: ' ms',
    items: own.map((load, i) => ({
      id: `frame-${i}`,
      label: `Frame ${i}`,
      value: versions.length > 0 ? Object.fromEntries(versions.map(({ name, load }) => [name, load[i]!])) : load,
      tone,
    })),
    limits: [{ id: 'frame-budget', label: 'Frame budget', value: rounded(1000 / model.schedule.frameRate, 1) }],
  };
}

const NONE = {};
/** One chart for the params and the Model of an instance: neither changes between frames. */
const charts = new WeakMap<object, WeakMap<object, ChartData>>();
/** The same input, for the core chart: what it draws is computed here, and everything else is its own. */
function forChart<I extends { params: Params; model: unknown }>(input: I): Omit<I, 'params' | 'model'> & { params: object; model: ChartData } {
  const pipeline = input.model as Pipeline;
  let byParams = charts.get(pipeline);
  if (byParams === undefined) charts.set(pipeline, (byParams = new WeakMap()));
  let data = byParams.get(input.params);
  if (data === undefined) byParams.set(input.params, (data = asChart(input.params, pipeline)));
  return { ...input, params: NONE, model: data };
}

/**
 * The GPU work each frame causes, simulated from the Pipeline Model and drawn by the core chart against
 * the time until the next frame. `show` moves it from one of its `schedules` to another.
 */
export const frameLoad = defineComponent<Params>({
  type: 'frame-load',
  params: Params,
  actions: chart.actions,
  elements: (input) => chart.elements!(forChart(input)),
  checkCue: (cue) => chart.checkCue!(forChart(cue)),
  cueLength: (cue) => chart.cueLength!(forChart(cue)),
  check: (input) => chart.check!({ ...forChart(input), at: (time) => forChart(input.at(time)) }),
  draw: (context) => chart.draw(forChart(context)),
});
