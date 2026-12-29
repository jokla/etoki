/** `flow/line`: a flow drawn as it runs. The Model says what happens, the Script's Cues move the clock, and this draws the moment. */
import { ACTION_PRESETS, contrast, defineComponent, kitOf, mixColour, sinceAppeared, toneOf, z, type DisplayNode, type DrawContext, type ElementDecl, type Kit } from 'etoki';
import { checkFlow, checkPlay } from './check.ts';
import { nowAt, playsOf, type Now } from './clock.ts';
import { layoutOf, type Layout, type Place, type Point } from './layout.ts';
import { queueId, type Flow, type Sends } from './model.ts';
import { gliding, Motion, progress, seat, slotChanges } from './motion.ts';
import { simulate, stepAt, type Moment, type Run, type Token } from './simulate.ts';

const Params = z
  .object({
    throughput: z.number().positive().optional().describe('Also show at each end how many get through in a unit of the clock, on average over this many units before'),
  })
  .strict();
type Params = z.infer<typeof Params>;
export type LineParams = Params;

const LINE_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'play'],
  part: ACTION_PRESETS.part,
  item: ['highlight', 'dim', 'pulse', 'focus'],
  clock: ACTION_PRESETS.shown,
} as const;

const DEFAULT_ICONS = { source: 'package', station: 'gear', end: 'check', lost: 'cross' };

/** What a frame is drawn from that does not change from frame to frame. */
export interface Drawn {
  run: Run;
  layout: Layout;
  motion: Motion;
  /** The items in the order of their numbers, each with its copies. */
  items: Token[][];
  slots: Map<string, { at: number; to: number }[][]>;
}

const runs = new WeakMap<object, Run>();
function runOf(flow: Flow): Run {
  let run = runs.get(flow);
  if (run === undefined) runs.set(flow, (run = simulate(flow)));
  return run;
}

const drawings = new WeakMap<Run, WeakMap<Kit, Map<string, Drawn>>>();
export function drawnFor({ model, area, ...context }: Pick<DrawContext<Params>, 'model' | 'area' | 'theme' | 'style'>): Drawn {
  const [run, kit, key] = [runOf(model as Flow), kitOf(context), [area.x, area.y, area.width, area.height].join(' ')];
  let byKit = drawings.get(run);
  if (byKit === undefined) drawings.set(run, (byKit = new WeakMap()));
  let byArea = byKit.get(kit);
  if (byArea === undefined) byKit.set(kit, (byArea = new Map()));
  let drawn = byArea.get(key);
  if (drawn === undefined) {
    const layout = layoutOf(run, kit, area);
    const items: Token[][] = Array.from({ length: run.items }, () => []);
    for (const token of run.tokens) items[token.item - 1]!.push(token);
    const slots = new Map(run.flow.stations.map(({ id }) => [id, layout.places.get(id)!.slots.map((_, k) => slotChanges(run, id, k))]));
    byArea.set(key, (drawn = { run, layout, motion: new Motion(run, layout), items, slots }));
  }
  return drawn;
}

const modelOf = (model: unknown): Flow => {
  if (typeof model !== 'object' || model === null || !('ways' in model)) throw new Error('flow/line draws a Model of the type flow/flow; name one with "model"');
  return model as Flow;
};

/** The colour that reads best on another. */
const lettersOn = ({ look }: Kit, ground: string) => ['#ffffff', look.ink, look.paper].reduce((best, c) => (contrast(c, ground) > contrast(best, ground) ? c : best));

const cross = ([x, y]: Point, r: number, colour: string, width: number, opacity: number): DisplayNode => ({ kind: 'path', d: `M${-r} ${-r}L${r} ${r}M${r} ${-r}L${-r} ${r}`, at: { x, y, scale: 1 }, stroke: colour, strokeWidth: width, opacity });

/** The part of a circle that a hand has passed, from the top. */
function arc(r: number, share: number): string {
  const [angle, half] = [2 * Math.PI * Math.min(share, 0.9999), share > 0.5 ? 1 : 0];
  const f = (v: number) => (Math.abs(v) < 0.005 ? '0' : v.toFixed(2));
  return `M0 ${f(-r)}A${f(r)} ${f(r)} 0 ${half} 1 ${f(r * Math.sin(angle))} ${f(-r * Math.cos(angle))}`;
}

export const line = defineComponent<Params>({
  type: 'line',
  params: Params,
  actions: LINE_ACTIONS.instance,
  elements({ model }): ElementDecl[] {
    const flow = modelOf(model);
    return [
      ...[...flow.sources, ...flow.stations, ...flow.ends].map(({ id }) => ({ id, actions: LINE_ACTIONS.part })),
      ...flow.stations.map(({ id }) => ({ id: queueId(id), actions: LINE_ACTIONS.part })),
      ...flow.ways.map(({ id }) => ({ id, actions: LINE_ACTIONS.part })),
      ...(flow.clock.unit !== undefined ? [{ id: 'clock', actions: LINE_ACTIONS.clock }] : []),
      ...Array.from({ length: runOf(flow).items }, (_, i) => ({ id: `item-${i + 1}`, actions: LINE_ACTIONS.item })),
    ];
  },
  icons({ model }) {
    const flow = modelOf(model);
    return [...new Set([...flow.sources.map((p) => p.icon ?? DEFAULT_ICONS.source), ...flow.stations.map((p) => p.icon ?? DEFAULT_ICONS.station), ...flow.ends.map((p) => p.icon ?? endIcon(flow, p.id))])];
  },
  checkCue: ({ action, args, model }) => (action === 'play' ? checkPlay(modelOf(model), args) : undefined),
  cueLength({ action, args, model, time, earlier }) {
    if (action !== 'play') return undefined;
    return playsOf(modelOf(model), [...earlier, { action, args: [...args], time }]).at(-1)?.length;
  },
  check: checkFlow,
  draw(context) {
    const flow = modelOf(context.model);
    const kit = kitOf(context);
    const drawn = drawnFor(context);
    const now = nowAt(flow, playsOf(flow, context.cues()), context.time);
    const { clock } = now;
    const moment = drawn.run.at(clock);
    const { layout, run } = drawn;
    const { look } = kit;
    const children: DisplayNode[] = [];

    // Closed ways lie under open ones where they share a stretch.
    const ways = flow.ways.map((way) => ({ ...way, open: openness(drawn, way.from, way.to, now) })).sort((a, b) => a.open - b.open);
    for (const { id, from, to, open } of ways) {
      const { stops, over } = layout.ways.get(id)!;
      const { highlight, pulse } = context.state(id);
      const tones: [number, number] = [toneIn(flow, from), toneIn(flow, to)];
      const link: DisplayNode = { kind: 'link', stops, ...(over !== undefined ? { over } : {}), tones, highlight: Math.max(highlight, pulse), strokeWidth: 6 * layout.u, opacity: 0.3 + 0.7 * open };
      children.push({ kind: 'group', id, children: [link] });
    }
    for (const { id } of flow.stations) children.push(drawQueue(context, kit, drawn, layout.places.get(id)!, moment));
    for (const { id, icon, tone } of flow.sources) children.push(drawEmblem(context, kit, drawn, layout.places.get(id)!, icon ?? DEFAULT_ICONS.source, tone ?? 1, run.held[id]!.length > 0 ? { figure: moment.waiting[id]!, word: 'waiting' } : undefined));
    for (const { id, icon, tone } of flow.ends) {
      const over = context.params.throughput;
      const through = over === undefined ? undefined : arrivals(run, id, clock - over, clock) / Math.min(over, Math.max(1, clock));
      children.push(drawEmblem(context, kit, drawn, layout.places.get(id)!, icon ?? endIcon(flow, id), tone ?? 1, { figure: moment.done[id]!, ...(through !== undefined ? { below: `${through.toFixed(1)} per ${flow.clock.unit ?? 'unit'}` } : {}) }));
    }
    for (const { id, icon, tone } of flow.stations) children.push(drawStation(context, kit, drawn, layout.places.get(id)!, icon ?? DEFAULT_ICONS.station, tone ?? 1, now));
    children.push(...drawItems(context, kit, drawn, now));
    if (flow.clock.unit !== undefined) {
      const { unit, length } = flow.clock;
      const text = `${unit[0]!.toUpperCase()}${unit.slice(1)} ${length >= 10 ? Math.floor(clock + 1e-6) : (Math.floor(clock * 10 + 1e-6) / 10).toFixed(1)}`;
      children.push({ kind: 'group', id: 'clock', children: [{ kind: 'text', x: layout.clock[0], y: layout.clock[1], lines: [text], fontSize: layout.fonts.word * 1.15, fontWeight: 600, fill: kit.quiet, room: kit.width(text, layout.fonts.word * 1.15, 600) }] });
    }
    return { kind: 'group', children };
  },
});

const toneIn = (flow: Flow, id: string) => [...flow.sources, ...flow.stations, ...flow.ends].find((p) => p.id === id)?.tone ?? 1;
const endIcon = (flow: Flow, id: string) => (flow.ways.every((w) => w.to !== id || w.kind === 'lost') ? DEFAULT_ICONS.lost : DEFAULT_ICONS.end);

/** 0..1: whether items go this way now. A way with a share of 0 is closed. */
function openness({ run, motion }: Drawn, from: string, to: string, now: Now): number {
  const changes = run.sends[from];
  if (changes === undefined) return 1;
  const open = (sends: Sends) => (typeof sends === 'object' && run.flow.ways.some((w) => w.from === from && w.to === to && w.kind === 'out') ? Number((sends[to] ?? 0) > 0) : 1);
  return gliding(changes.map(({ at, to: sends }) => ({ at, to: open(sends) })), now, motion.glide);
}

/** How many reached an end after one moment and before another. */
const arrivals = (run: Run, end: string, after: number, before: number) => run.tokens.filter((t) => t.steps.some((s) => s.place === 'end' && s.id === end && s.from >= after && s.from < before)).length;

/** A figure whose last digit stays where it is, with the word after it. */
function figureAndWord({ fonts, u }: Layout, kit: Kit, [x, y]: Point, figure: number, word: string): DisplayNode[] {
  return [
    { kind: 'text', role: 'figure', x, y, lines: [String(figure)], fontSize: fonts.figure, fontWeight: 600, align: 'end', fill: kit.look.ink, room: kit.width(String(figure), fonts.figure, 600) },
    { kind: 'text', x: x + 10 * u, y, lines: [word], fontSize: fonts.word, fill: kit.quiet, room: kit.width(word, fonts.word) },
  ];
}

function drawQueue(context: DrawContext<Params>, kit: Kit, { layout, motion }: Drawn, place: Place, moment: Moment): DisplayNode {
  const { u, pitch, radius, fonts } = layout;
  const zone = place.zone!;
  const id = queueId(place.id);
  const { highlight, pulse } = context.state(id);
  const { look } = kit;
  const waiting = moment.waiting[place.id]!;
  const hidden = motion.hidden(place.id, waiting);
  const strip = { x: zone.left, y: zone.belt - pitch / 2 - 4 * u, width: zone.right - zone.left + 6 * u, height: pitch + 8 * u };
  const children: DisplayNode[] = [
    // Unseen: the queue is as large as it will ever get, so the camera takes in all of it, and stands still while it grows.
    { kind: 'rect', x: strip.x, y: zone.belt - (zone.high - 0.5) * pitch, width: strip.width, height: zone.high * pitch, fill: 'none', plain: true },
    { kind: 'rect', ...strip, radius: 10 * u, fill: mixColour(look.paper, look.ink, 0.08), highlight: Math.max(highlight, pulse) },
    ...Array.from({ length: zone.seats }, (_, i): DisplayNode => {
      const [cx, cy] = seat(zone, pitch, i);
      return { kind: 'ellipse', role: 'seat', cx, cy, rx: radius * 0.86, ry: radius * 0.86, fill: look.paper, stroke: mixColour(look.paper, look.ink, 0.35), strokeWidth: 2 * u };
    }),
    ...figureAndWord(layout, kit, place.count, waiting, 'waiting'),
  ];
  if (hidden > 0) {
    // Opposite to where the row would go on.
    const [last] = seat(zone, pitch, zone.places);
    const left = last > (zone.left + zone.right) / 2;
    children.push({ kind: 'text', role: 'not-drawn', x: left ? zone.right - zone.columns * pitch + 4 * u : zone.right - 4 * u, y: seat(zone, pitch, zone.places)[1] + pitch * 0.2, lines: [`+${hidden}`], fontSize: fonts.word * 1.1, fontWeight: 600, align: left ? 'start' : 'end', fill: look.ink, room: kit.width(`+${hidden}`, fonts.word * 1.1, 600) });
  }
  return { kind: 'group', id, children };
}

function drawEmblem(context: DrawContext<Params>, kit: Kit, { layout }: Drawn, { id, emblem, label, count }: Place, icon: string, tone: number, counted?: { figure: number; word?: string; below?: string }): DisplayNode {
  const { fonts } = layout;
  const { highlight, pulse } = context.state(id);
  const children: DisplayNode[] = [
    { kind: 'emblem', ...emblem, icon, tone, highlight: Math.max(highlight, pulse), since: sinceAppeared(context, id) },
    labelText(kit, layout, label),
  ];
  if (counted?.word !== undefined) children.push(...figureAndWord(layout, kit, count, counted.figure, counted.word));
  else if (counted !== undefined) children.push({ kind: 'text', role: 'figure', x: count[0], y: count[1], lines: [String(counted.figure)], fontSize: fonts.done, fontWeight: 600, align: 'middle', fill: kit.look.ink, room: kit.width(String(counted.figure), fonts.done, 600) });
  if (counted?.below !== undefined) children.push({ kind: 'text', role: 'throughput', x: count[0], y: count[1] + fonts.word * 1.35, lines: [counted.below], fontSize: fonts.word, align: 'middle', fill: kit.quiet, room: kit.width(counted.below, fonts.word) });
  return { kind: 'group', id, children };
}

const labelText = (kit: Kit, { fonts }: Layout, { x, y, lines }: Place['label']): DisplayNode => ({ kind: 'text', x, y, lines, fontSize: fonts.label, lineHeight: fonts.label * kit.look.headingSize * 1.12, fontWeight: 600, align: 'middle', fill: kit.look.ink, room: Math.max(...lines.map((l) => kit.width(l, fonts.label, 600))) });

function drawStation(context: DrawContext<Params>, kit: Kit, { layout, run, motion, slots }: Drawn, place: Place, icon: string, tone: number, now: Now): DisplayNode {
  const { clock } = now;
  const { u, fonts } = layout;
  const { look } = kit;
  const { highlight, pulse } = context.state(place.id);
  const lit = Math.max(highlight, pulse);
  const halted = gliding([{ at: -Infinity, to: 0 }, ...run.halts[place.id]!.flatMap(([from, to]) => [{ at: from, to: 1 }, ...(Number.isFinite(to) ? [{ at: to, to: 0 }] : [])])], now, motion.glide);
  const card = place.card!;
  const r = 25 * u;
  const children: DisplayNode[] = [
    { kind: 'rect', ...card, radius: 18 * u, tone, highlight: lit },
    ...place.slots.flatMap(([cx, cy], k): DisplayNode[] => {
      const there = gliding(slots.get(place.id)![k]!, now, motion.glide);
      return there <= 0 ? [] : [{ kind: 'ellipse', role: 'worker', cx, cy, rx: r, ry: r, fill: look.paper, stroke: mixColour(look.paper, look.ink, 0.35), strokeWidth: 2 * u, opacity: there }];
    }),
    ...run.tokens.flatMap((token): DisplayNode[] => {
      const step = stepAt(token, clock);
      if (step?.place !== 'work' || step.id !== place.id) return [];
      const [x, y] = place.slots[step.worker!]!;
      const share = progress(run, step, clock);
      return share < 0.005 ? [] : [{ kind: 'path', role: 'progress', d: arc(r, share), at: { x, y, scale: 1 }, stroke: halted > 0.5 ? look.warning : look.ink, strokeWidth: 5 * u }];
    }),
    { kind: 'emblem', ...place.emblem, icon, tone, highlight: lit, since: sinceAppeared(context, place.id) },
    labelText(kit, layout, place.label),
  ];
  if (halted > 0) {
    // The sign that stops cars says it without its colour.
    const { cx, cy, size } = place.emblem;
    const a = Math.max(size * 0.5, kit.width('Halted', fonts.word, 600) * 0.5 + 11 * u);
    const y = cy - Math.max(0, a - size * 0.47);
    const c = a * Math.tan(Math.PI / 8);
    const letters = lettersOn(kit, look.warning);
    children.push({
      kind: 'group',
      role: 'halted',
      opacity: halted,
      children: [
        { kind: 'rect', ...card, radius: 18 * u, fill: 'none', stroke: look.warning, strokeWidth: 6 * u, plain: true },
        { kind: 'path', d: `M${-c} ${-a}L${c} ${-a}L${a} ${-c}L${a} ${c}L${c} ${a}L${-c} ${a}L${-a} ${c}L${-a} ${-c}Z`, at: { x: cx, y, scale: 1 }, fill: look.warning, stroke: look.paper, strokeWidth: 4 * u },
        { kind: 'text', x: cx, y: y + fonts.word * kit.look.headingSize * 0.35, lines: ['Halted'], fontSize: fonts.word, fontWeight: 600, align: 'middle', fill: letters, room: kit.width('Halted', fonts.word, 600) },
      ],
    });
  }
  return { kind: 'group', id: place.id, children };
}

/** Every item that has set off, by number, with those that are pointed at on top. One that reached its end is only seen while it is pointed at. */
function drawItems(context: DrawContext<Params>, kit: Kit, { layout, motion, items, run }: Drawn, now: Now): DisplayNode[] {
  const { look } = kit;
  const { area } = context;
  const { u, radius } = layout;
  const sourceTone = new Map(run.flow.sources.map((s) => [s.id, toneOf(look, s.tone ?? 1)]));
  const font = (26 * u) / Math.min(1, look.headingSize);
  const nodes: { node: DisplayNode; lit: number }[] = [];
  items.forEach((copies, i) => {
    const id = `item-${i + 1}`;
    const spots = copies.flatMap((token) => motion.spot(token, now) ?? []);
    if (spots.length === 0) return;
    const { highlight, pulse } = context.state(id);
    const base = sourceTone.get(copies[0]!.source)!;
    const number = String(i + 1);
    const large = Math.max(radius * 1.3, kit.width(number, font, 600) / 2 + 7 * u);
    const r = (radius + (large - radius) * highlight) * (1 + 0.35 * pulse);
    const children = spots.flatMap(({ at: [x, y], opacity, failed }): DisplayNode[] => {
      const seen = Math.max(opacity, highlight);
      const colour = mixColour(base, look.warning, failed);
      const mark = lettersOn(kit, look.warning);
      const parts: DisplayNode[] = [{ kind: 'ellipse', role: 'item', cx: x, cy: y, rx: r, ry: r, fill: colour, stroke: mixColour(look.paper, look.ink, highlight), strokeWidth: (2 + 2 * highlight) * u }];
      if (highlight > 0) parts.push({ kind: 'text', x, y: y + font * look.headingSize * 0.35, lines: [number], fontSize: font, fontWeight: 600, align: 'middle', fill: lettersOn(kit, colour), room: kit.width(number, font, 600), opacity: highlight });
      if (failed > 0 && highlight < 1) parts.push(cross([x, y], r * 0.42, mark, Math.max(3 * u, r * 0.24), failed * (1 - highlight)));
      if (failed > 0 && highlight > 0) {
        // Beside the number, not over it.
        const b = 13 * u;
        const [bx, by] = [Math.max(x + r * 0.86, x + kit.width(number, font, 600) / 2 + b * 0.7), y - r - 2 * u];
        parts.push({ kind: 'group', opacity: failed * highlight, children: [{ kind: 'ellipse', role: 'failed', cx: bx, cy: by, rx: b, ry: b, fill: look.warning, stroke: mark, strokeWidth: 2 * u }, cross([bx, by], b * 0.42, mark, 3.4 * u, 1)] });
      }
      return seen >= 1 ? parts : [{ kind: 'group', opacity: seen, children: parts }];
    });
    // Unseen: the camera that follows an item also takes in what is around it.
    const around = spots.map(({ at: [x, y] }): DisplayNode => {
      const [left, top] = [Math.max(area.x, x - 280 * u), Math.max(area.y, y - 130 * u)];
      return { kind: 'rect', x: left, y: top, width: Math.min(area.x + area.width, x + 280 * u) - left, height: Math.min(area.y + area.height, y + 130 * u) - top, fill: 'none', plain: true };
    });
    nodes.push({ lit: Math.max(highlight, pulse), node: { kind: 'group', id, children: [...around, ...children] } });
  });
  return nodes.sort((a, b) => a.lit - b.lit).map(({ node }) => node);
}
