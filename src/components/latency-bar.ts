import { z } from 'zod';
import { type DisplayNode } from '../display/list.ts';
import { ACTION_PRESETS, ease, transitionLength, type CoreAction } from '../stage/state.ts';
import { kitOf, type Kit } from '../styles/style.ts';
import { defineComponent, type ElementDecl } from './component.ts';

const SegmentSchema = z
  .object({
    /** What the time is spent on, written on or next to its segment. */
    name: z.string().min(1),
    /** Milliseconds. */
    ms: z.number().min(0),
    /** `accent` fills the segment with the accent colour (e.g. work on a GPU). */
    style: z.enum(['plain', 'accent']).default('plain'),
  })
  .strict();

/** What a latency bar measures: consecutive segments, given in `params` or as the Model the instance draws. */
export const LatencyBarDataSchema = z
  .object({
    segments: z.array(SegmentSchema).min(1, 'a latency bar needs at least one segment'),
  })
  .strict();

export type LatencyBarData = z.infer<typeof LatencyBarDataSchema>;

const Params = z
  .object({
    /** Written before the total, e.g. "End-to-end latency: 23 ms". */
    title: z.string().min(1).default('Total'),
    /** Bar width as a fraction of the area's width. */
    width: z.number().min(0.1).max(1).default(0.9),
    /** The segments, when the instance draws no Model. */
    segments: z.array(z.unknown()).optional(),
  })
  .strict();

type LatencyBarParams = z.infer<typeof Params>;

export const LATENCY_BAR_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'reveal'],
  bar: [...ACTION_PRESETS.shown, 'reveal'],
} as const satisfies Record<string, readonly CoreAction[]>;

/** The segments an instance draws: its Model if it has one, else its params. Throws with every problem. */
export function latencyBarData(params: Pick<LatencyBarParams, 'segments'>, model: unknown): LatencyBarData {
  const source = model !== undefined ? model : { segments: params.segments };
  const parsed = LatencyBarDataSchema.safeParse(source);
  if (!parsed.success) {
    const where = model !== undefined ? 'Model' : 'params';
    throw new Error(parsed.error.issues.map((i) => `${where}${i.path.map((p) => `.${String(p)}`).join('')}: ${i.message}`).join('; '));
  }
  return parsed.data;
}

const HEIGHT = 96;
const TITLE_FONT = 48;
const NAME_FONT = 28;
const MS_FONT = 25;
const INSIDE_PAD = 24;
/** Space above the bar for the title. */
const HEAD = 76;
/** Distance between rows of leader labels under the bar. */
const ROW = 44;
const LABEL_GAP = 24;
/** How far a leader label reaches back past its leader line. */
const LEADER_INSET = 16;

const ms = (t: number) => `${Math.round(t * 10) / 10} ms`;

interface Placed {
  x: number;
  width: number;
  /** Inside the segment, or the row of leader labels under the bar. */
  label: { inside: true } | { inside: false; row: number; centre: number };
}

/**
 * Where each segment and its label go, at full width. A label that fits goes inside its
 * segment (name over milliseconds); one that does not goes under the bar on a leader line,
 * in the first row where it neither touches another label nor crosses another leader.
 */
function place(data: LatencyBarData, full: number, kit: Kit, up: number, nameFont: number, leaderFont: number, msFont: number): Placed[] {
  const total = data.segments.reduce((sum, s) => sum + s.ms, 0);
  const insidePad = INSIDE_PAD * up;
  const labelGap = LABEL_GAP * up;
  const leaderInset = LEADER_INSET * up;
  const placed: Placed[] = [];
  const leaders: { row: number; from: number; to: number; at: number }[] = [];
  let at = 0;
  for (const s of data.segments) {
    const width = total === 0 ? full / data.segments.length : (s.ms / total) * full;
    const fits = Math.max(kit.width(s.name, nameFont, 600), kit.width(ms(s.ms), msFont)) + insidePad <= width;
    if (fits) {
      placed.push({ x: at, width, label: { inside: true } });
    } else {
      const at0 = at + width / 2;
      const w = kit.width(`${s.name} · ${ms(s.ms)}`, leaderFont);
      // The label starts at its leader and runs towards the middle of the bar, so labels of
      // neighbouring narrow segments step down in rows instead of covering each other's leaders.
      const towards = at0 < full / 2 ? 1 : -1;
      const centre = Math.min(full - w / 2, Math.max(w / 2, at0 + towards * (w / 2 - leaderInset)));
      const from = centre - w / 2 - labelGap / 2;
      const to = centre + w / 2 + labelGap / 2;
      const sideBySide = (row: number) => leaders.some((l) => l.row === row && l.from < to && from < l.to);
      const crossing = (row: number) =>
        leaders.some(
          (l) =>
            (l.row < row && l.from <= at0 && at0 <= l.to) || // this leader would cross a label above it
            (l.row > row && from <= l.at && l.at <= to), // this label would sit on a leader going lower
        );
      // Every label fits in one of as many rows as there are segments; if no row avoids
      // every leader, labels still never touch each other.
      const rows = Array.from({ length: data.segments.length }, (_, r) => r);
      const row = rows.find((r) => !sideBySide(r) && !crossing(r)) ?? rows.find((r) => !sideBySide(r)) ?? rows.length;
      leaders.push({ row, from, to, at: at0 });
      placed.push({ x: at, width, label: { inside: false, row, centre } });
    }
    at += width;
  }
  return placed;
}

/**
 * A latency bar: a measured span made of named segments laid end to end, with its total.
 * Every segment is labelled with its name and milliseconds, inside it when they fit, else
 * under the bar on a leader line. `reveal` grows the bar from empty; it is empty until then.
 * Element: `bar` (the segments and their labels).
 */
export const latencyBar = defineComponent<LatencyBarParams>({
  type: 'latency-bar',
  params: Params,
  actions: LATENCY_BAR_ACTIONS.instance,
  elements({ params, model }): ElementDecl[] {
    latencyBarData(params, model);
    return [{ id: 'bar', actions: LATENCY_BAR_ACTIONS.bar }];
  },
  effect: ({ action }) => (action === 'reveal' ? 'tick' : undefined),
  draw(context) {
    const { params, model, area, theme, cues, time } = context;
    const kit = kitOf(context);
    const up = Math.max(1, Math.min(area.width / 1920, area.height / 918));
    const headScale = Math.min(1, kit.look.headingSize);
    const bodyScale = Math.min(1, kit.look.size);
    const titleFont = (TITLE_FONT * up) / headScale;
    const nameFont = (NAME_FONT * up) / headScale;
    const leaderFont = (NAME_FONT * up) / bodyScale;
    const msFont = (MS_FONT * up) / bodyScale;
    const barHeight = HEIGHT * up;
    const head = HEAD * up;
    const rowStep = ROW * up;
    const data = latencyBarData(params, model);
    const total = data.segments.reduce((sum, s) => sum + s.ms, 0);
    const full = Math.round(area.width * params.width);
    const placed = place(data, full, kit, up, nameFont, leaderFont, msFont);
    const rows = placed.reduce((n, p) => (p.label.inside ? n : Math.max(n, p.label.row + 1)), 0);
    const height = head + barHeight + (rows > 0 ? rows * rowStep + 16 * up : 0);
    const x = Math.round(area.x + (area.width - full) / 2);
    const y = Math.round(area.y + (area.height - height) / 2 + head);

    const reveal = [...cues(), ...cues('bar')]
      .filter((c) => c.action === 'reveal')
      .sort((a, b) => a.time - b.time)
      .at(-1);
    const progress = reveal === undefined ? 0 : ease(Math.min(1, Math.max(0, (time - reveal.time) / transitionLength(reveal.args))));
    const shown = full * progress;

    // The first rect gives the bar a box even while it is empty.
    const bar: DisplayNode[] = [{ kind: 'rect', x, y, width: shown, height: barHeight, fill: 'none', stroke: theme.ink, strokeWidth: 3 * up }];
    data.segments.forEach((s, i) => {
      const p = placed[i]!;
      const sx = x + p.x * progress;
      const w = p.width * progress;
      const fill = s.style === 'accent' ? theme.accent : theme.surface;
      const ink = s.style === 'accent' ? theme.surface : theme.ink;
      if (w > 0) bar.push({ kind: 'rect', role: 'latency-segment', x: sx, y, width: w, height: barHeight, fill, stroke: theme.ink, strokeWidth: 3 * up });
      // A segment is labelled once the bar has grown past it.
      if (shown + 1e-6 < p.x + p.width) return;
      if (p.label.inside) {
        const cx = x + p.x + p.width / 2;
        const msText = ms(s.ms);
        bar.push(
          { kind: 'text', x: cx, y: y + barHeight / 2 - 4 * up, lines: [s.name], fontSize: nameFont, fontWeight: 600, align: 'middle', fill: ink, room: kit.width(s.name, nameFont, 600) },
          { kind: 'text', x: cx, y: y + barHeight / 2 + msFont * kit.look.size + 2 * up, lines: [msText], fontSize: msFont, align: 'middle', fill: ink, room: kit.width(msText, msFont) },
        );
      } else {
        const at = x + p.x + p.width / 2;
        const baseline = y + barHeight + rowStep * (p.label.row + 1);
        const label = `${s.name} · ${ms(s.ms)}`;
        bar.push(
          { kind: 'line', role: 'leader', points: [[at, y + barHeight], [at, baseline - leaderFont * kit.look.size]], stroke: theme.ink, strokeWidth: 2 * up },
          { kind: 'text', x: x + p.label.centre, y: baseline, lines: [label], fontSize: leaderFont, align: 'middle', fill: theme.ink, room: kit.width(label, leaderFont) },
        );
      }
    });

    const titleText = `${params.title}: ${ms(total)}`;
    return {
      kind: 'group',
      children: [
        { kind: 'text', x, y: y - 28 * up, lines: [titleText], fontSize: titleFont, fontWeight: 600, fill: theme.ink, room: kit.width(titleText, titleFont, 600) },
        { kind: 'rect', x, y, width: full, height: barHeight, fill: 'none', stroke: theme.ink, strokeWidth: 2 * up, dash: [10 * up, 8 * up], opacity: 0.4 },
        { kind: 'group', id: 'bar', children: bar },
      ],
    };
  },
});
