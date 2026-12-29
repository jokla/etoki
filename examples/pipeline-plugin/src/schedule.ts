import { defineComponent, timeline, z, type ElementDecl, type TimelineData } from 'etoki';
import type { Pipeline } from './model.ts';
import { simulateCycle } from './simulate.ts';

const Params = z
  .object({
    /** Heading over the lane labels; defaults to the cycle length, e.g. "100 ms cycle". */
    title: z.string().min(1).optional(),
  })
  .strict();
type Params = z.infer<typeof Params>;

const ms = (t: number) => `${Math.round(t * 10) / 10} ms`;

/** The simulated cycle as the plain timeline the core timeline Component draws. */
function asTimeline(model: Pipeline): TimelineData {
  const cycle = simulateCycle(model);
  const label = (id: string) => model.stages.find((s) => s.id === id)?.label ?? id;
  const scheduled = [...new Set((model.schedule?.models ?? []).map((m) => m.model))];
  const interval = cycle.frames.length > 1 ? cycle.frames[1]!.time : cycle.length;
  return {
    length: cycle.length,
    timeScale: model.timeScale,
    ticks: [...cycle.frames.map((f) => f.time), cycle.length],
    lanes: [
      {
        id: 'frames',
        label: 'Frames',
        blocks: cycle.frames.map((f) => ({
          id: `frame-${f.index}`,
          start: f.time,
          end: Math.min(cycle.length, f.time + interval),
          label: f.models.length === 0 ? `frame ${f.index} · idle` : `frame ${f.index}`,
          style: f.models.length === 0 ? ('idle' as const) : ('plain' as const),
        })),
      },
      ...scheduled.map((id) => ({
        id: `${id}-lane`,
        label: label(id),
        blocks: cycle.work
          .filter((w) => w.model === id)
          .flatMap((w) => {
            const block = { id: `${id}-${w.frame}`, start: w.start, end: Math.min(w.end, cycle.length), label: ms(w.end - w.start), style: 'busy' as const };
            // Work that runs past the cycle end carries on at the start of the next one.
            return w.end > cycle.length ? [block, { start: 0, end: w.end - cycle.length, style: 'busy' as const }] : [block];
          }),
      })),
      {
        id: 'gpu',
        label: 'GPU',
        blocks: [
          ...cycle.gpu.busy.map((s) => {
            const mid = (s.start + s.end) / 2;
            const halfLabel = cycle.length * 0.035;
            const hidesLabel = cycle.gpu.overlaps.some((o) => o.start < mid + halfLabel && o.end > mid - halfLabel);
            return { start: s.start, end: s.end, style: 'plain' as const, ...(hidesLabel ? {} : { label: 'busy' }) };
          }),
          ...cycle.gpu.overlaps.map((o, i) => ({ id: `overlap-${i}`, start: o.start, end: o.end, style: 'overlap' as const, label: 'overlap' })),
        ],
      },
    ],
  };
}

/** One derived timeline per loaded Model object: the Model does not change between frames. */
const timelines = new WeakMap<object, TimelineData>();
function timelineOf(model: Pipeline): TimelineData {
  let result = timelines.get(model);
  if (result === undefined) timelines.set(model, (result = asTimeline(model)));
  return result;
}

const titled = new WeakMap<object, { title?: string }>();
function paramsFor(params: Params, model: Pipeline) {
  let result = titled.get(params);
  if (result === undefined) titled.set(params, (result = { title: params.title ?? `${ms(model.schedule?.cycle ?? 100)} cycle` }));
  return result;
}

/**
 * One cycle of the Pipeline Model's schedule, simulated, drawn by the core timeline
 * Component: a lane of frame slots (idle ones dashed), a lane per scheduled AI model with
 * its work, and a GPU lane where overlapping work shows in the warning colour.
 */
export const schedule = defineComponent<Params>({
  type: 'schedule',
  params: Params,
  actions: timeline.actions,
  elements({ params, model }): ElementDecl[] {
    const pipeline = model as Pipeline;
    if (pipeline.schedule === undefined) throw new Error('the Model has no "schedule"; add one (cycle, frameRate, models) to draw pipeline/schedule');
    return timeline.elements!({ params: paramsFor(params, pipeline), model: timelineOf(pipeline) });
  },
  checkCue: timeline.checkCue,
  cueLength(cue) {
    const pipeline = cue.model as Pipeline;
    return timeline.cueLength!({ ...cue, params: paramsFor(cue.params, pipeline), model: timelineOf(pipeline) });
  },
  draw(context) {
    const pipeline = context.model as Pipeline;
    return timeline.draw({ ...context, params: paramsFor(context.params, pipeline), model: timelineOf(pipeline) });
  },
});
