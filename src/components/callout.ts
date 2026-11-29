import { z } from 'zod';
import { wrapText, type DisplayNode } from '../display/list.ts';
import { ACTION_PRESETS } from '../stage/state.ts';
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
  draw({ params, area, theme }) {
    const width = Math.round(area.width * params.width);
    const inner = width - 2 * PAD;
    const title = params.title !== undefined ? wrapText(params.title, inner, TITLE_FONT, 600) : [];
    const body = wrapText(params.text, inner, FONT);
    const titleHeight = title.length * TITLE_FONT * 1.25;
    const gap = title.length > 0 ? 24 : 0;
    const height = Math.round(2 * PAD + titleHeight + gap + body.length * FONT * 1.25 - FONT * 0.25);
    const x = Math.round(area.x + (area.width - width) / 2);
    const y = Math.round(area.y + (area.height - height) / 2);
    const children: DisplayNode[] = [{ kind: 'rect', x, y, width, height, radius: 24, fill: theme.surface, stroke: theme.ink, strokeWidth: 4 }];
    if (title.length > 0) {
      children.push({ kind: 'text', x: x + PAD, y: y + PAD + TITLE_FONT * 0.8, lines: title, fontSize: TITLE_FONT, fontWeight: 600, fill: theme.ink });
    }
    children.push({ kind: 'text', x: x + PAD, y: y + PAD + titleHeight + gap + FONT * 0.8, lines: body, fontSize: FONT, fill: theme.ink });
    return { kind: 'group', children };
  },
});
