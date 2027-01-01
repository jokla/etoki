import { ACTION_PRESETS, defineComponent, sinceAppeared, z, type DisplayNode } from 'etoki';

const Params = z
  .object({
    title: z.string().min(1).describe('What the explainer is about, in a few words'),
    line: z.string().min(1).optional().describe('One line under it: what it goes through'),
  })
  .strict();

const out = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/** What an explainer about Etoki is about, under the logo. It rises on the last note of the jingle. */
export const title = defineComponent<z.infer<typeof Params>>({
  type: 'title',
  params: Params,
  actions: ACTION_PRESETS.instance,
  cueLength: ({ action }) => (action === 'appear' ? 1 : undefined),
  draw(context) {
    const { area, params, theme } = context;
    const since = sinceAppeared(context);
    const unit = Math.min(area.width / 1920, area.height / 300);
    const x = area.x + area.width / 2;
    const line = (text: string, y: number, fontSize: number, fontWeight: 400 | 600, late: number): DisplayNode => {
      const there = out((since - late) / 0.45);
      return { kind: 'text', x, y: area.y + (y + (1 - there) * 30) * unit, lines: [text], fontSize: fontSize * unit, fontWeight, align: 'middle', fill: theme.ink, opacity: there };
    };
    return { kind: 'group', id: context.id, children: [line(params.title, 130, 132, 600, 0), ...(params.line === undefined ? [] : [line(params.line, 232, 60, 400, 0.4)])] };
  },
});
