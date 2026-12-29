import { z } from 'zod';
import { mixColour, type DisplayNode } from '../display/list.ts';
import { Id, parseDuration } from '../script/schema.ts';
import { ACTION_PRESETS, type CoreAction } from '../stage/state.ts';
import { kitOf } from '../styles/style.ts';
import { defineComponent, type ElementDecl } from './component.ts';

const BlockSchema = z
  .object({
    /** Makes the block addressable by Cues. */
    id: Id.optional(),
    /** Clock times in milliseconds; a block is clipped to the timeline's length. */
    start: z.number(),
    end: z.number(),
    label: z.string().min(1).optional(),
    /** `plain` (default), `busy` (accent), `idle` (dashed, empty) or `overlap` (warning colour). */
    style: z.enum(['plain', 'busy', 'idle', 'overlap']).default('plain'),
  })
  .strict();

const LaneSchema = z
  .object({
    id: Id,
    label: z.string().min(1).optional(),
    blocks: z.array(BlockSchema).default([]),
  })
  .strict();

/** What a timeline draws: lanes of blocks on one clock, in milliseconds. */
export const TimelineDataSchema = z
  .object({
    /** Length of the clock in milliseconds; the axis runs from 0 to it. */
    length: z.number().positive(),
    /** Seconds of video per second of the clock, for how long a `play` lasts by default. */
    timeScale: z.number().positive().default(1),
    /** Clock times marked on the axis; defaults to every tenth of the length. */
    ticks: z.array(z.number().min(0)).optional(),
    lanes: z.array(LaneSchema).min(1, 'a timeline needs at least one lane'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const ids = new Set<string>(['now']);
    const claim = (id: string, path: (string | number)[]) => {
      if (ids.has(id)) ctx.addIssue({ code: 'custom', path, message: `id "${id}" is used twice (or is "now", which the timeline keeps for its now line)` });
      ids.add(id);
    };
    data.lanes.forEach((lane, i) => {
      claim(lane.id, ['lanes', i, 'id']);
      lane.blocks.forEach((b, j) => {
        if (b.id !== undefined) claim(b.id, ['lanes', i, 'blocks', j, 'id']);
        if (b.end < b.start) ctx.addIssue({ code: 'custom', path: ['lanes', i, 'blocks', j, 'end'], message: `ends (${b.end}) before it starts (${b.start})` });
      });
    });
  });

export type TimelineData = z.infer<typeof TimelineDataSchema>;

const Params = z
  .object({
    /** Lane-label column heading, e.g. "100 ms cycle"; none by default. */
    title: z.string().min(1).optional(),
  })
  .strict();

export const TIMELINE_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'play'],
  lane: ACTION_PRESETS.part,
  block: ACTION_PRESETS.part,
  now: ACTION_PRESETS.shown,
} as const satisfies Record<string, readonly CoreAction[]>;

const parsedData = new WeakMap<object, TimelineData>();

/** The timeline an instance draws, from its Model. Throws with every problem. */
export function timelineData(model: unknown): TimelineData {
  if (typeof model === 'object' && model !== null) {
    const cached = parsedData.get(model);
    if (cached !== undefined) return cached;
  }
  const parsed = TimelineDataSchema.safeParse(model);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((i) => `Model${i.path.map((p) => `.${String(p)}`).join('')}: ${i.message}`).join('; '));
  }
  if (typeof model === 'object' && model !== null) parsedData.set(model, parsed.data);
  return parsed.data;
}

const RANGE = /^(\d+(?:\.\d+)?(?:ms|s))\.\.(\d+(?:\.\d+)?(?:ms|s))$/;

/** A `play` Cue's clock range in milliseconds, or undefined if it has none. */
function playRange(args: readonly string[]): { from: number; to: number } | undefined {
  for (const a of args) {
    const m = RANGE.exec(a);
    if (m !== null) return { from: parseDuration(m[1]!) * 1000, to: parseDuration(m[2]!) * 1000 };
  }
  return undefined;
}

/** A plain duration argument (`2s`), the `play`'s length in seconds of video. */
function playLength(args: readonly string[]): number | undefined {
  const a = args.find((x) => /^\d+(\.\d+)?(ms|s)$/.test(x));
  return a === undefined ? undefined : parseDuration(a);
}

/** Where the timeline's clock is at `time`, from its `play` Cues: the latest one wins. */
function clockAt(cues: readonly { action: string; args: readonly string[]; time: number }[], time: number, timeScale: number): number {
  const play = cues.filter((c) => c.action === 'play' && c.time <= time).at(-1);
  const range = play === undefined ? undefined : playRange(play.args);
  if (play === undefined || range === undefined) return 0;
  const length = playLength(play.args) ?? (Math.abs(range.to - range.from) / 1000) * timeScale;
  const progress = length <= 0 ? 1 : Math.min(1, Math.max(0, (time - play.time) / length));
  // A clock runs at a steady pace: no easing.
  return range.from + (range.to - range.from) * progress;
}

const MARGIN = 80;
const LABEL_FONT = 36;
const BLOCK_FONT = 28;
const TICK_FONT = 26;
const LANE_GAP = 24;
const AXIS = 70;
/** Space above the lanes: the title on top, the now line's time under it. */
const HEAD = 120;

const ms = (t: number) => `${Math.round(t * 10) / 10} ms`;

/**
 * A timeline: lanes over a clock with blocks of time on them, and a "now" line that a
 * `play <from>..<to>` Cue moves through a range of the clock (e.g. `{schedule play 0ms..16.7ms}`).
 * A play lasts its clock range times the Model's `timeScale`, or the duration given
 * after the range. Elements: each lane id, each block id and `now`.
 */
export const timeline = defineComponent<z.infer<typeof Params>>({
  type: 'timeline',
  params: Params,
  actions: TIMELINE_ACTIONS.instance,
  elements({ model }): ElementDecl[] {
    const data = timelineData(model);
    return [
      ...data.lanes.flatMap((lane) => [
        { id: lane.id, actions: TIMELINE_ACTIONS.lane },
        ...lane.blocks.flatMap((b) => (b.id === undefined ? [] : [{ id: b.id, actions: TIMELINE_ACTIONS.block }])),
      ]),
      { id: 'now', actions: TIMELINE_ACTIONS.now },
    ];
  },
  checkCue({ action, args }) {
    if (action === 'play' && playRange(args) === undefined) return `"play" needs a range of the timeline's clock, written as <from>..<to>, e.g. {schedule play 0ms..16.7ms}`;
    return undefined;
  },
  cueLength({ action, args, model }) {
    const range = action === 'play' ? playRange(args) : undefined;
    return range === undefined ? undefined : (playLength(args) ?? (Math.abs(range.to - range.from) / 1000) * timelineData(model).timeScale);
  },
  draw(context) {
    const { params, model, area, theme, state, cues, time } = context;
    const kit = kitOf(context);
    const up = Math.max(1, Math.min(area.width / 1920, area.height / 918));
    const headScale = Math.min(1, kit.look.headingSize);
    const bodyScale = Math.min(1, kit.look.size);
    const labelFont = (LABEL_FONT * up) / headScale;
    const blockFont = (BLOCK_FONT * up) / bodyScale;
    const tickFont = (TICK_FONT * up) / bodyScale;
    const nowFont = (TICK_FONT * up) / headScale;
    const margin = MARGIN * up;
    const laneGap = LANE_GAP * up;
    const axis = AXIS * up;
    const head = HEAD * up;
    const data = timelineData(model);
    const labelWidth = Math.max(...data.lanes.map((l) => kit.width(l.label ?? l.id, labelFont, 600)), params.title === undefined ? 0 : kit.width(params.title, labelFont, 600)) + 40 * up;
    const left = area.x + margin + labelWidth;
    const right = area.x + area.width - margin;
    const laneHeight = Math.min(110 * up, (area.height - 2 * margin - head - axis - laneGap * (data.lanes.length - 1)) / data.lanes.length);
    const height = head + data.lanes.length * laneHeight + (data.lanes.length - 1) * laneGap + axis;
    const top = area.y + (area.height - height) / 2 + head;
    const bottom = top + data.lanes.length * laneHeight + (data.lanes.length - 1) * laneGap;
    const x = (t: number) => left + (Math.min(data.length, Math.max(0, t)) / data.length) * (right - left);
    const muted = mixColour(theme.ink, theme.surface, 0.45);

    const children: DisplayNode[] = [];
    if (params.title !== undefined) children.push({ kind: 'text', x: area.x + margin, y: top - head + 44 * up, lines: [params.title], fontSize: labelFont, fontWeight: 600, fill: theme.ink, room: kit.width(params.title, labelFont, 600) });

    // Axis and ticks under the lanes, with faint guides up through them.
    const maxTickWidth = kit.width(ms(data.length), tickFont) + 20 * up;
    const maxSteps = Math.max(2, Math.min(10, Math.floor((right - left) / Math.max(maxTickWidth, 1))));
    const steps = ([10, 5, 4, 2] as const).find((n) => n <= maxSteps) ?? 2;
    const ticks = data.ticks ?? Array.from({ length: steps + 1 }, (_, i) => (i * data.length) / steps);
    children.push({ kind: 'line', points: [[left, bottom + 12 * up], [right, bottom + 12 * up]], stroke: theme.ink, strokeWidth: 2 * up });
    for (const t of ticks.filter((t) => t <= data.length + 1e-9)) {
      const tickText = ms(t);
      children.push(
        { kind: 'line', points: [[x(t), top], [x(t), bottom + 12 * up]], stroke: muted, strokeWidth: 1 * up, dash: [4 * up, 8 * up], opacity: 0.6 },
        { kind: 'line', points: [[x(t), bottom + 12 * up], [x(t), bottom + 24 * up]], stroke: theme.ink, strokeWidth: 2 * up },
        { kind: 'text', x: x(t), y: bottom + 24 * up + tickFont * kit.look.size, lines: [tickText], fontSize: tickFont, align: 'middle', fill: muted, room: kit.width(tickText, tickFont) },
      );
    }

    data.lanes.forEach((lane, i) => {
      const y = top + i * (laneHeight + laneGap);
      const s = state(lane.id);
      const laneLabel = lane.label ?? lane.id;
      const blocks: DisplayNode[] = [
        { kind: 'rect', x: left, y, width: right - left, height: laneHeight, fill: mixColour(theme.surface, theme.background, 0.5), stroke: mixColour(theme.ink, theme.accent, s.highlight), strokeWidth: (1 + 3 * Math.max(s.highlight, s.pulse)) * up, opacity: 0.8 },
        { kind: 'text', x: left - 24 * up, y: y + laneHeight / 2 + labelFont * kit.look.headingSize * 0.35, lines: [laneLabel], fontSize: labelFont, fontWeight: 600, align: 'end', fill: theme.ink, room: kit.width(laneLabel, labelFont, 600) },
      ];
      for (const b of lane.blocks) {
        const bx = x(b.start);
        const bw = x(b.end) - bx;
        const bs = b.id === undefined ? undefined : state(b.id);
        const emphasis = bs === undefined ? 0 : Math.max(bs.highlight, bs.pulse);
        const inset = 8 * up;
        const style = {
          plain: { fill: theme.surface, stroke: theme.ink, text: theme.ink, dash: undefined },
          busy: { fill: theme.accent, stroke: theme.ink, text: theme.surface, dash: undefined },
          idle: { fill: theme.background, stroke: muted, text: muted, dash: [10 * up, 8 * up] },
          overlap: { fill: theme.warning, stroke: theme.ink, text: theme.surface, dash: undefined },
        }[b.style];
        const parts: DisplayNode[] = [
          { kind: 'rect', x: bx, y: y + inset, width: bw, height: laneHeight - 2 * inset, radius: 6 * up, fill: style.fill, stroke: mixColour(style.stroke, theme.accent, emphasis), strokeWidth: (2 + 3 * emphasis) * up, ...(style.dash ? { dash: style.dash } : {}) },
        ];
        if (b.label !== undefined && kit.width(b.label, blockFont) + 16 * up <= bw) {
          parts.push({ kind: 'text', x: bx + bw / 2, y: y + laneHeight / 2 + blockFont * kit.look.size * 0.35, lines: [b.label], fontSize: blockFont, align: 'middle', fill: style.text, room: kit.width(b.label, blockFont) });
        }
        blocks.push({ kind: 'group', ...(b.id !== undefined ? { id: b.id } : {}), children: parts });
      }
      children.push({ kind: 'group', id: lane.id, children: blocks });
    });

    // The now line, on top, with its clock time above it.
    const now = clockAt(cues(), time, data.timeScale);
    const nx = x(now);
    const nowText = ms(now);
    children.push({
      kind: 'group',
      id: 'now',
      children: [
        { kind: 'line', points: [[nx, top - 16 * up], [nx, bottom + 12 * up]], stroke: theme.ink, strokeWidth: 4 * up },
        { kind: 'text', x: nx, y: top - 26 * up, lines: [nowText], fontSize: nowFont, fontWeight: 600, align: 'middle', fill: theme.ink, room: kit.width(nowText, nowFont, 600) },
      ],
    });
    return { kind: 'group', children };
  },
});
