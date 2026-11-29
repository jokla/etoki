import { defineComponent, ease, textWidth, transitionLength, z, type DisplayNode } from 'etoki';
import { endToEndLatency, type Pipeline } from './model.ts';

const Params = z
  .object({
    width: z.number().min(0.1).max(1).default(0.8),
    /** Where in the stage the bar sits: `bottom` leaves the rest of the stage to a diagram. */
    align: z.enum(['centre', 'bottom']).default('centre'),
  })
  .strict();

const HEIGHT = 96;

/**
 * The end-to-end latency derived from the Model, drawn as one segment per stage on the
 * slowest path. The `reveal` Cue grows the bar from empty.
 */
export const latencyBar = defineComponent<z.infer<typeof Params>>({
  type: 'latency-bar',
  params: Params,
  actions: ['appear', 'hide', 'dim', 'focus', 'reveal'],
  elements: () => [{ id: 'bar', actions: ['appear', 'hide', 'reveal'] }],
  draw({ params, model, area, theme, cues, time }) {
    const { total, path } = endToEndLatency(model as Pipeline);
    const full = Math.round(area.width * params.width);
    const x = Math.round(area.x + (area.width - full) / 2);
    const y = Math.round(params.align === 'bottom' ? area.y + area.height - HEIGHT - 48 : area.y + (area.height - HEIGHT) / 2);
    const reveal = [...cues(), ...cues('bar')]
      .filter((c) => c.action === 'reveal')
      .sort((a, b) => a.time - b.time)
      .at(-1);
    const progress = reveal === undefined ? 0 : ease(Math.min(1, Math.max(0, (time - reveal.time) / transitionLength(reveal.args))));
    const width = full * progress;

    // The filled rect gives the bar a box even while it is empty.
    const segments: DisplayNode[] = [{ kind: 'rect', x, y, width, height: HEIGHT, stroke: theme.ink, strokeWidth: 3 }];
    let at = 0;
    for (const stage of path) {
      const w = total === 0 ? 0 : (stage.latency / total) * width;
      if (w > 0) {
        segments.push({ kind: 'rect', x: x + at, y, width: w, height: HEIGHT, fill: stage.gpu ? theme.accent : theme.surface, stroke: theme.ink, strokeWidth: 3 });
        if (w > textWidth(stage.id, 28) + 24) segments.push({ kind: 'text', x: x + at + w / 2, y: y + HEIGHT / 2 + 10, lines: [stage.id], fontSize: 28, align: 'middle', fill: stage.gpu ? theme.surface : theme.ink });
      }
      at += w;
    }
    return {
      kind: 'group',
      children: [
        { kind: 'text', x, y: y - 28, lines: [`End-to-end latency: ${Math.round(total * 10) / 10} ms`], fontSize: 48, fontWeight: 600, fill: theme.ink },
        { kind: 'rect', x, y, width: full, height: HEIGHT, stroke: theme.ink, strokeWidth: 2, dash: [10, 8], opacity: 0.4 },
        { kind: 'group', id: 'bar', children: segments },
      ],
    };
  },
});
