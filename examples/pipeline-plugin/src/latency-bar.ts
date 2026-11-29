import { defineComponent, latencyBar as coreLatencyBar, z, type LatencyBarData } from 'etoki';
import { endToEndLatency, type Pipeline } from './model.ts';

const Params = z
  .object({
    /** Bar width as a fraction of the instance's area. */
    width: z.number().min(0.1).max(1).default(0.9),
    /** Written before the total. */
    title: z.string().min(1).default('End-to-end latency'),
  })
  .strict();

/** The slowest path of the Pipeline Model as the segments the core latency bar draws: stage names, latencies, GPU stages in the accent colour. */
const segmentsOf = new WeakMap<object, LatencyBarData>();
function asSegments(model: Pipeline): LatencyBarData {
  let result = segmentsOf.get(model);
  if (result === undefined) {
    const { path } = endToEndLatency(model);
    result = { segments: path.map((s) => ({ name: s.label ?? s.id, ms: s.latency, style: s.gpu ? ('accent' as const) : ('plain' as const) })) };
    segmentsOf.set(model, result);
  }
  return result;
}

/**
 * The end-to-end latency derived from the Model, drawn by the core latency bar: one
 * segment per stage on the slowest path. The `reveal` Cue grows the bar from empty.
 */
export const latencyBar = defineComponent<z.infer<typeof Params>>({
  type: 'latency-bar',
  params: Params,
  actions: coreLatencyBar.actions,
  elements: ({ model }) => coreLatencyBar.elements!({ params: { title: 'Total', width: 0.9 }, model: asSegments(model as Pipeline) }),
  draw(context) {
    return coreLatencyBar.draw({ ...context, model: asSegments(context.model as Pipeline) });
  },
});
