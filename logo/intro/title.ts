import { ACTION_PRESETS, defineComponent, sinceAppeared, z, type DisplayNode } from 'etoki';

const Params = z
  .object({
    title: z.string().min(1).describe('What the explainer is about, in a few words'),
    line: z.string().min(1).optional().describe('One line under it: what it goes through'),
  })
  .strict();

const out = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/** Neither the blue of the letters nor the pink of the ball, so that the title is not read as part of the logo. */
const [TITLE, LINE] = ['#7a55bd', '#6b7280'];

/** What an explainer about Etoki is about, under the logo. It rises on the last note of the jingle. */
export const title = defineComponent<z.infer<typeof Params>>({
  type: 'title',
  params: Params,
  actions: ACTION_PRESETS.instance,
  cueLength: ({ action }) => (action === 'appear' ? 1 : undefined),
  draw(context) {
    const { area, params } = context;
    const since = sinceAppeared(context);
    const unit = Math.min(area.width / 1920, area.height / 400);
    const x = area.x + area.width / 2;
    const line = (text: string, y: number, fontSize: number, fontWeight: 400 | 600, fill: string, late: number): DisplayNode => {
      const there = out((since - late) / 0.45);
      return { kind: 'text', x, y: area.y + (y + (1 - there) * 30) * unit, lines: [text], fontSize: fontSize * unit, fontWeight, align: 'middle', fill, opacity: there };
    };
    return { kind: 'group', id: context.id, children: [line(params.title, 170, 168, 600, TITLE, 0), ...(params.line === undefined ? [] : [line(params.line, 300, 76, 400, LINE, 0.4)])] };
  },
});
