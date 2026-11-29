import { defineComponent, ease, transitionLength, z } from 'etoki';

export const MeterModel = z
  .object({
    label: z.string().min(1),
    value: z.number().min(0),
    max: z.number().positive().default(100),
  })
  .strict();

type Meter = z.infer<typeof MeterModel>;

const Params = z.object({ width: z.number().min(0.1).max(1).default(0.6) }).strict();

const HEIGHT = 80;

/** A bar filled to the Model's value; the `fill` Cue grows it from empty. */
export const meter = defineComponent<z.infer<typeof Params>>({
  type: 'meter',
  params: Params,
  actions: ['appear', 'hide'],
  elements: () => [{ id: 'level', actions: ['appear', 'hide', 'fill'] }],
  draw({ params, model, area, theme, cues, time }) {
    const m = model as Meter;
    const width = Math.round(area.width * params.width);
    const x = Math.round(area.x + (area.width - width) / 2);
    const y = Math.round(area.y + (area.height - HEIGHT) / 2);
    const fill = cues('level').filter((c) => c.action === 'fill').at(-1);
    const progress = fill === undefined ? 0 : ease(Math.min(1, (time - fill.time) / transitionLength(fill.args)));
    return {
      kind: 'group',
      children: [
        { kind: 'text', x, y: y - 24, lines: [m.label], fontSize: 48, fill: theme.ink },
        { kind: 'rect', x, y, width, height: HEIGHT, stroke: theme.ink, strokeWidth: 4, fill: theme.surface },
        { kind: 'rect', id: 'level', x, y, width: width * (m.value / m.max) * progress, height: HEIGHT, fill: theme.accent },
      ],
    };
  },
});
