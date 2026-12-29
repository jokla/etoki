import { z } from 'zod';
import { type DisplayNode } from '../display/list.ts';
import { ACTION_PRESETS } from '../stage/state.ts';
import { kitOf } from '../styles/style.ts';
import { defineComponent } from './component.ts';

const Params = z
  .object({
    /** Body text, wrapped to fit. */
    text: z.string().min(1),
    /** Optional heading above the text. */
    title: z.string().min(1).optional(),
    /** Card width as a fraction of the stage width. */
    width: z.number().min(0.1).max(1).default(0.5),
  })
  .strict();

const FONT = 48;
const TITLE_FONT = 56;
const PAD = 48;

/** A text card, centred in its area. */
export const callout = defineComponent<z.infer<typeof Params>>({
  type: 'callout',
  params: Params,
  actions: ACTION_PRESETS.shown,
  draw(context) {
    const { params, area, theme } = context;
    const kit = kitOf(context);
    const up = Math.max(1, Math.min(area.width / 1920, area.height / 918));
    const font = FONT * up;
    const titleFont = TITLE_FONT * up;
    const pad = PAD * up;
    const width = Math.round(area.width * params.width);
    const inner = width - 2 * pad;
    const title = params.title !== undefined ? kit.wrap(params.title, inner, titleFont, 600) : [];
    const body = kit.wrap(params.text, inner, font);
    const titleHeight = title.length * titleFont * 1.25;
    const gap = title.length > 0 ? 24 * up : 0;
    const height = Math.round(2 * pad + titleHeight + gap + body.length * font * 1.25 - font * 0.25);
    const x = Math.round(area.x + (area.width - width) / 2);
    const y = Math.round(area.y + (area.height - height) / 2);
    const children: DisplayNode[] = [{ kind: 'rect', x, y, width, height, radius: 24 * up, fill: theme.surface, stroke: theme.ink, strokeWidth: 4 * up }];
    if (title.length > 0) {
      children.push({
        kind: 'text',
        x: x + pad,
        y: y + pad + titleFont * 0.8,
        lines: title,
        fontSize: titleFont,
        fontWeight: 600,
        fill: theme.ink,
        ...(kit.styled ? { room: Math.max(...title.map((l) => kit.width(l, titleFont, 600))) } : {}),
      });
    }
    children.push({
      kind: 'text',
      x: x + pad,
      y: y + pad + titleHeight + gap + font * 0.8,
      lines: body,
      fontSize: font,
      fill: theme.ink,
      ...(kit.styled ? { room: Math.max(...body.map((l) => kit.width(l, font))) } : {}),
    });
    return { kind: 'group', children };
  },
});
