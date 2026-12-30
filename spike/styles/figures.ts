/**
 * Spike: the Components that use materials. They work out sizes and places; the material draws.
 * Nothing is ever placed by hand, and the layout always grows until it fills its area.
 */
import dagre from '@dagrejs/dagre';
import { z } from 'zod';
import { defineComponent, type Component, type DrawContext } from '../../src/components/component.ts';
import { graph as coreGraph, graphData } from '../../src/components/graph.ts';
import type { Box, DisplayNode, Line, Rect } from '../../src/display/list.ts';
import { ACTION_PRESETS } from '../../src/stage/state.ts';
import { MATERIALS, type Look, type Material } from './materials.ts';
import { contrast, lengthOf, lit, n, readable, smooth, type P } from './maths.ts';

/** What is being drawn with, and how wide its letters are (measured once per font, not guessed). */
export const current: { look: Look; widths: Record<400 | 600, Record<string, number>> } = { look: undefined as never, widths: { 400: {}, 600: {} } };
const material = (): Material => MATERIALS[current.look.material]!;

/** Text and shapes the display list has no word for travel as a line with a number, and are written in afterwards. */
let written: string[] = [];
export const startFrame = () => { written = []; };
export const raw = (svg: string, box: Box): Line => ({ kind: 'line', role: `raw:${written.push(svg) - 1}`, points: [[box.x, box.y], [box.x + box.width, box.y + box.height]] });
export const writeRaw = (svg: string) => svg.replace(/<polyline points="[^"]*"[^>]*? data-etoki-role="raw:(\d+)"[^>]*\/>/g, (_, i) => written[i]!);

const size = (weight: number = 400) => (weight === 600 ? current.look.font.headingSize : undefined) ?? current.look.font.size ?? 1;
const width = (text: string, px: number, weight: 400 | 600) => { let w = 0; for (const c of text) w += current.widths[weight][c] ?? 0.6; return w * px * size(weight); };
const cased = (text: string) => (current.look.caps ? text.toUpperCase() : text);
function wrap(text: string, max: number, px: number, weight: 400 | 600): string[] {
  const lines: string[] = []; let line = '';
  for (const word of text.split(/\s+/)) { const next = line === '' ? word : `${line} ${word}`; if (line !== '' && width(next, px, weight) > max) { lines.push(line); line = word; } else line = next; }
  // No single short word left alone on the last line: pull one down to it.
  lines.push(line); const [last, prev] = [lines.at(-1)!, lines.at(-2)?.split(' ')];
  if (prev !== undefined && prev.length > 2 && !last.includes(' ') && width(`${prev.at(-1)} ${last}`, px, weight) <= max) { lines[lines.length - 1] = `${prev.pop()} ${last}`; lines[lines.length - 2] = prev.join(' '); }
  return lines;
}
const text = (x: number, y: number, lines: string[], px: number, weight: 400 | 600, fill: string, align: 'start' | 'middle' | 'end' = 'middle', halo?: string): DisplayNode[] => {
  const node = { kind: 'text', x, y, lines, fontSize: px * size(weight), lineHeight: px * 1.14, fontWeight: weight, align, fill } as const;
  // As map makers do: a rim of paper round the letters, so a line may pass behind them.
  return halo === undefined ? [node] : [{ ...node, stroke: halo, strokeWidth: px * 0.3 }, node];
};
const muted = () => readable(lit(current.look.ink, contrast(current.look.ink, '#ffffff') > 4 ? 0.16 : -0.14), current.look.paper, 4.6);

/** Seconds since a target last appeared; long ago if it was always there. */
function since(context: DrawContext<any>, id: string): number {
  const own = context.cues(id).filter((c) => c.action === 'appear').at(-1); const all = context.cues().filter((c) => c.action === 'appear').at(-1);
  const cue = own ?? all; return cue === undefined ? 99 : context.time - cue.time;
}

/** Seconds since anything of it first appeared. */
const sinceFirst = (context: DrawContext<any>) => { const first = context.cues().find((c) => c.action === 'appear'); return first === undefined ? 99 : context.time - first.time; };

interface Node { id: string; label: string; note?: string; icon?: string; tone: number }
interface Edge { id: string; from: string; to: string; label?: string }
interface Placed { grow: Map<string, number>; x: Map<string, number>; y: Map<string, number>; s: number; routes: Map<string, { slot: number; tone: number }[]>; slots: number; at: Map<string, number[]> }

const EMBLEM = 190, LABEL = 52, NOTE = 34;
/** Room a node takes at scale 1. */
const room = (node: Node) => ({ w: Math.max(EMBLEM * 1.12, width(cased(node.label), LABEL, 600), node.note === undefined ? 0 : width(node.note, NOTE, 400)), h: EMBLEM * 1.08 + LABEL * 1.25 + (node.note === undefined ? 0 : NOTE * 1.25) });

/**
 * Ranks and order from dagre; the size is the largest at which everything fits, and whatever room is
 * then left over goes between the nodes. So a drawing fills its area in both directions.
 */
function place(nodes: Node[], edges: Edge[], area: Box, direction: 'right' | 'down'): Placed {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 100 }); g.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes) g.setNode(node.id, { width: 100, height: 100 });
  for (const e of edges) g.setEdge(e.from, e.to, {}, e.id);
  dagre.layout(g);
  void direction;
  const rx = [...new Set(nodes.map((d) => Math.round(g.node(d.id).x)))].sort((a, b) => a - b);
  const column = (id: string) => rx.indexOf(Math.round(g.node(id).x));
  const wide = rx.map((_, c) => Math.max(...nodes.filter((d) => column(d.id) === c).map((d) => room(d).w)));
  const tall = Math.max(...nodes.map((d) => room(d).h)); const most = Math.max(...rx.map((_, c) => nodes.filter((d) => column(d.id) === c).length));
  const labelled = edges.some((e) => e.label !== undefined); const minGap = labelled ? 150 : 84;
  const [W, H] = [area.width - 230, area.height - 80];
  const s = Math.min(1.5, W / (wide.reduce((a, b) => a + b, 0) + minGap * (rx.length - 1)), H / (tall * most + 26 * (most - 1)));
  const gapX = rx.length > 1 ? Math.min((W - s * wide.reduce((a, b) => a + b, 0)) / (rx.length - 1), 330) : 0;
  const total = s * wide.reduce((a, b) => a + b, 0) + gapX * (rx.length - 1);
  const x = new Map<string, number>(), y = new Map<string, number>(); let left = area.x + (area.width - total) / 2;
  wide.forEach((w, c) => { for (const d of nodes.filter((q) => column(q.id) === c)) x.set(d.id, left + (s * w) / 2); left += s * w + gapX; });
  const ys = nodes.map((d) => g.node(d.id).y as number); const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const spread = most < 2 && lo === hi ? 0 : Math.min(H - tall * s, tall * s * Math.max(1, most - 1) * 1.45); const centre = area.y + area.height / 2;
  // The emblem sits above its label, so its centre is above the node's.
  for (const d of nodes) y.set(d.id, centre + (hi === lo ? 0 : ((g.node(d.id).y - lo) / (hi - lo) - 0.5) * spread) - (tall * s) / 2 + EMBLEM * 0.54 * s);

  // What stands alone in its column is where everything passes: it is drawn larger, as far as its gaps allow.
  const grow = new Map(nodes.map((d) => [d.id, most > 1 && nodes.filter((q) => column(q.id) === column(d.id)).length === 1 ? Math.min(1.42, 1 + (gapX * 0.45) / (s * EMBLEM)) : 1]));

  // Transit: cover every connection with as few ways through as possible; each is one line in one colour.
  const left2 = new Set(edges.map((e) => e.id)); const ways: Edge[][] = [];
  while (left2.size > 0) {
    const start = edges.find((e) => left2.has(e.id))!; const way = [start]; left2.delete(start.id);
    for (let next; (next = edges.filter((e) => e.from === way.at(-1)!.to && !way.includes(e)).sort((a, b) => Number(left2.has(b.id)) - Number(left2.has(a.id)))[0]); ) { way.push(next); left2.delete(next.id); }
    for (let next; (next = edges.filter((e) => e.to === way[0]!.from && !way.includes(e)).sort((a, b) => Number(left2.has(b.id)) - Number(left2.has(a.id)))[0]); ) { way.unshift(next); left2.delete(next.id); }
    ways.push(way);
  }
  const height = (way: Edge[]) => way.reduce((q, e) => q + y.get(e.from)! + y.get(e.to)!, 0) / way.length; ways.sort((a, b) => height(a) - height(b));
  const routes = new Map<string, { slot: number; tone: number }[]>(); const at = new Map<string, number[]>(); const used = new Set<number>();
  ways.forEach((way, slot) => {
    // A line takes the colour of the stop only it calls at.
    const only = way.flatMap((e) => [e.from, e.to]).find((id) => ways.filter((o) => o.some((e) => e.from === id || e.to === id)).length === 1);
    let tone = nodes.find((d) => d.id === only)?.tone ?? slot + 1; while (used.has(tone) && used.size < 5) tone = (tone % 5) + 1; used.add(tone);
    for (const e of way) { routes.set(e.id, [...(routes.get(e.id) ?? []), { slot, tone }]); for (const id of [e.from, e.to]) at.set(id, [...new Set([...(at.get(id) ?? []), slot])]); }
  });
  return { grow, x, y, s, routes, slots: ways.length, at };
}
const cache = new WeakMap<object, Map<string, Placed>>();

function drawGraph(context: DrawContext<any>, nodes: Node[], edges: Edge[], direction: 'right' | 'down', key: object): DisplayNode {
  const { area, state, id } = context; const m = material(), look = current.look;
  let known = cache.get(key); if (known === undefined) cache.set(key, (known = new Map()));
  const name = `${look.title}${area.y}${area.width}${area.height}`; let at = known.get(name); if (at === undefined) known.set(name, (at = place(nodes, edges, area, direction)));
  const { s } = at; const leaving = (q: string) => edges.filter((e) => e.from === q).length, arriving = (q: string) => edges.filter((e) => e.to === q).length; const E = EMBLEM * s; const byId = new Map(nodes.map((d) => [d.id, d])); const out: DisplayNode[] = [];
  const foot = (m.foot ?? 0) * E; const small = Math.max(3.4, 6 * s);
  const offset = (nodeId: string) => { const lines = at.at.get(nodeId) ?? [0]; return m.slots ? ((Math.min(...lines) + Math.max(...lines)) / 2 - (at.slots - 1) / 2) * 26 : 0; };
  for (const e of edges) {
    const st = state(e.id); const [x0, y0, x1, y1] = [at.x.get(e.from)!, at.y.get(e.from)!, at.x.get(e.to)!, at.y.get(e.to)!];
    const gap = (q: string) => (m.slots ? 0 : m.reach * E * at.grow.get(q)! + (foot > 0 ? 4 : 10)); const back = x1 <= x0;
    const from: P = back ? [x0, y0 + foot] : [x0 + gap(e.from), y0 + foot]; const to: P = back ? [x1, y1 + foot] : [x1 - gap(e.to), y1 + foot];
    const bounds = { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) + 1 };
    // Lines are drawn at one speed, however long they are.
    const p = st.opacity === 0 ? 0 : smooth(since(context, e.id) / Math.max(0.35, lengthOf([from, to]) / 900));
    const children: DisplayNode[] = [raw(st.opacity === 0 ? '' : m.link(look, { from, to, tones: [byId.get(e.from)!.tone, byId.get(e.to)!.tone], p, hi: Math.max(st.highlight, st.pulse), ...(st.flow !== undefined ? { flow: st.flow } : {}), key: `${id}.${e.id}`, w: small, routes: at.routes.get(e.id) ?? [], slots: at.slots }), bounds)];
    if (e.label !== undefined) {
      // Beside its line and never on it: on the outer side of the fan its line belongs to.
      const px = Math.max(23, 28 * s), rise = Math.sign(Math.round(to[1] - from[1])), out2 = leaving(e.from) >= arriving(e.to);
      const thick = m.slots ? 34 : small, bundle = m.slots ? ((at.slots - 1) * 26) / 2 : 0; const [mx, my] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      const fan = leaving(e.from) > 1 ? 0.7 : arriving(e.to) > 1 ? 0.3 : 0.5;
      if (rise === 0) children.push(...text(from[0] + (to[0] - from[0]) * fan, my - (m.slots ? 13 : small) - 10 - ((at.routes.get(e.id)?.length ?? 1) > 1 ? bundle : 0), [e.label], px, 400, muted(), 'middle'));
      else children.push(...text(mx + (out2 ? -1 : 1) * (thick + 16), my + ((rise < 0) === out2 ? -8 : px * 1.1), [e.label], px, 400, muted(), out2 ? 'end' : 'start'));
    }
    out.push({ kind: 'group', id: e.id, children });
  }
  nodes.forEach((d, i) => {
    const E = EMBLEM * s * at.grow.get(d.id)!; const st = state(d.id); const [cx, cy] = [at.x.get(d.id)!, at.y.get(d.id)! + offset(d.id) - foot * (at.grow.get(d.id)! - 1)]; const t = since(context, d.id); const lines = m.slots ? at.at.get(d.id) ?? [] : []; const span = lines.length > 0 ? Math.max(...lines) - Math.min(...lines) + 1 : 1;
    const emblem = { cx, cy, s: E, ...(d.icon !== undefined ? { icon: d.icon } : {}), tone: d.tone, hi: Math.max(st.highlight, st.pulse), t, key: `${id}.${d.id}`, i, lines: span };
    const halo = m.bare ? undefined : look.paper; const extra = m.slots ? ((span - 1) * 26) / 2 - E * 0.1 : 0; const base = cy + E * 0.55 + extra + LABEL * s * 0.86 + 0.05 * E;
    out.push({ kind: 'group', id: d.id, children: [
      { kind: 'rect', x: cx - E * 0.45, y: cy - E * 0.45, width: E * 0.9, height: E * 0.6, fill: 'none' } satisfies Rect,
      raw(st.opacity === 0 ? '' : m.emblem(look, emblem), { x: cx - E / 2, y: cy - E / 2, width: E, height: E }),
      ...text(cx, base, [cased(d.label)], LABEL * s, 600, look.ink, 'middle', halo),
      ...(d.note === undefined ? [] : text(cx, base + NOTE * s * 1.22, [d.note], NOTE * s, 400, muted(), 'middle', halo)),
    ] });
  });
  return { kind: 'group', children: out };
}

const GraphParams = z.object({ direction: z.enum(['right', 'down']).default('right'), nodes: z.array(z.any()).optional(), connections: z.array(z.any()).optional(), lanes: z.array(z.any()).optional() });
/** The core graph, drawn with materials. Takes the same data, plus `icon` and `tone`; without them it hands out tones itself. */
export const graph: Component<any> = {
  ...coreGraph, params: GraphParams as never,
  elements: ({ params, model }) => coreGraph.elements!({ params: plain(params) as never, model }),
  draw(context) {
    const extra = new Map(((context.params.nodes ?? []) as Node[]).map((d) => [d.id, d])); const data = graphData(plain(context.params) as never, context.model);
    const nodes = data.nodes.map((d, i) => { const e = extra.get(d.id); return { id: d.id, label: d.label ?? d.id, ...(d.note !== undefined ? { note: d.note } : {}), ...(e?.icon !== undefined || guess(d.id) !== undefined ? { icon: e?.icon ?? guess(d.id)! } : {}), tone: e?.tone ?? (i % 5) + 1 }; });
    return drawGraph(context, nodes as Node[], data.connections.map((c) => ({ id: c.id ?? `${c.from}-${c.to}`, from: c.from, to: c.to, ...(c.label !== undefined ? { label: c.label as string } : {}) })), context.params.direction ?? 'right', context.model as object ?? context.params);
  },
};
const plain = (params: any) => ({ ...params, ...(params.nodes !== undefined ? { nodes: params.nodes.map(({ icon: _i, tone: _t, ...d }: any) => d) } : {}) });
/** For Models written before icons existed: a node whose id is the name of an icon gets it. */
const GUESS: Record<string, string> = { camera: 'camera', router: 'router', detector: 'target', tracker: 'eye', anonymizer: 'shield', compositor: 'layers', display: 'screen' };
const guess = (id: string) => GUESS[id];

// ---------------------------------------------------------------- Infographics
const Item = z.object({ id: z.string(), label: z.string(), text: z.string().optional(), value: z.string().optional(), icon: z.string().optional(), tone: z.number().optional(), side: z.enum(['left', 'right']).optional() });
const Params = z.object({ layout: z.enum(['steps', 'cards', 'figures', 'compare', 'list']), title: z.string().optional(), left: z.string().optional(), right: z.string().optional(), items: z.array(Item).min(1).max(12) }).strict();
type Info = z.infer<typeof Params>;
export const infographic = defineComponent<Info>({
  type: 'infographic', params: Params, actions: ACTION_PRESETS.instance,
  elements: ({ params }) => params.items.map((i) => ({ id: i.id, actions: ACTION_PRESETS.part })),
  draw(context) {
    const { params, area, state, id } = context; const m = material(), look = current.look; const out: DisplayNode[] = []; const M = 80;
    let top = area.y + 60;
    if (params.title !== undefined) { const px = 92; out.push(...text(area.x + M, top + px * 0.74, [cased(params.title)], px * (look.caps ? 0.8 : 1), 600, look.ink, 'start')); const under = m.underline?.(look, area.x + M, top + px * 0.98, width(cased(params.title), px, 600) * 1.05, sinceFirst(context), `${id}title`); if (under !== undefined) out.push(raw(under, { x: area.x + M, y: top + px, width: 10, height: 4 })); top += px * 0.74 + 56; }
    const inside: Box = { x: area.x + M, y: top, width: area.width - 2 * M, height: area.y + area.height - 44 - top };
    const items = params.items.map((item, i) => ({ ...item, tone: item.tone ?? (i % 5) + 1 }));
    const drawItem = (item: (typeof items)[number], i: number, cell: Box, shape: 'stack' | 'beside' | 'figure', panel: boolean, before: DisplayNode[] = []) => {
      const st = state(item.id); const t = since(context, item.id); const hi = Math.max(st.highlight, st.pulse); const key = `${id}.${item.id}`; const children: DisplayNode[] = [...before];
      if (panel) children.push(raw(st.opacity === 0 ? '' : m.slab(look, { x: cell.x, y: cell.y, w: cell.width, h: cell.height, r: 26, tone: item.tone, hi, t, key: `${key}s`, big: true }), cell));
      const ink = look.ink; const quiet = panel ? ink : muted(); const pad = panel ? 40 : 0;
      const emblem = (cx: number, cy: number, s: number) => children.push(raw(st.opacity === 0 ? '' : m.emblem(look, { cx, cy, s, ...(item.icon !== undefined ? { icon: item.icon } : {}), tone: item.tone, hi: panel ? 0 : hi, t: t - (panel ? 0.12 : 0), key, i, ...(m.slots && params.layout === 'steps' ? { lines: 1 } : {}) } as never), { x: cx - s / 2, y: cy - s / 2, width: s, height: s }));
      const roomy = cell.width > 700; const [px, small] = shape === 'beside' ? (roomy ? [56, 38] : [52, 35]) : [60, 38];
      if (shape === 'beside') {
        const s = Math.min(cell.height * (panel ? 0.72 : 0.9), cell.width * (roomy ? 0.36 : 0.33), 290); const x = cell.x + pad + s + 34; const room = cell.x + cell.width - pad - x;
        const label = wrap(cased(item.label), room, px, 600); const body = item.text === undefined ? [] : wrap(item.text, room, small, 400); const h = label.length * px * 1.14 + body.length * small * 1.14 + 8; const y = cell.y + (cell.height - h) / 2;
        if (item.icon !== undefined) emblem(cell.x + pad + s / 2, cell.y + cell.height / 2, s);
        children.push(...text(x, y + px * 0.8, label, px, 600, ink, 'start'), ...text(x, y + label.length * px * 1.14 + 8 + small * 0.8, body, small, 400, quiet, 'start'));
      } else if (shape === 'figure') {
        const value = item.value ?? ''; const room = cell.width - 2 * pad; const big = Math.min(230, (room / Math.max(width(value, 1, 600), 0.01)) * 0.98, cell.height * 0.42);         const label = wrap(cased(item.label), room, px, 600); const body = item.text === undefined ? [] : wrap(item.text, room, small, 400); const x = cell.x + pad;
        const common = Math.min(big, ...items.map((o) => ((room / Math.max(width(o.value ?? '', 1, 600), 0.01)) * 0.98)));
        const s = Math.min(cell.width * 0.66, 360, cell.height - 2 * Math.max(pad, 10) - 40 - common * 0.76 - 34 - px * 1.14 - 2 * small * 1.14); const h = s + 40 + common * 0.76 + 34 + label.length * px * 1.14 + Math.max(...items.map((o) => (o.text === undefined ? 0 : wrap(o.text, room, small, 400).length))) * small * 1.14; let y = cell.y + Math.max(pad, (cell.height - h) / 2);
        if (item.icon !== undefined) emblem(x + s / 2, y + s / 2, s); y += s + 40 + common * 0.74;
        const strong = panel && m.tonedFigures !== true ? ink : toneText(look, item.tone);
        if (m.offset) children.push(...text(x - common * 0.04 + 9, y + 9, [value], common, 600, look.tones[(item.tone - 1) % 5]!, 'start'));
        children.push(...text(x - common * 0.04, y, [value], common, 600, m.offset ? look.ink : strong, 'start')); y += 34 + px * 0.7;
        children.push(...text(x, y, label, px, 600, ink, 'start'), ...text(x, y + (label.length - 1) * px * 1.14 + small * 1.24, body, small, 400, quiet, 'start'));
      } else {
        const room = cell.width - 2 * Math.max(pad, 14); const label = wrap(cased(item.label), room, px, 600); const body = item.text === undefined ? [] : wrap(item.text, room, small, 400); const lines = Math.max(...items.map((o) => (o.text === undefined ? 0 : wrap(o.text, room, small, 400).length)));
        const words = label.length * px * 1.14 + lines * small * 1.14 + 40; const s = Math.min(panel ? room * 0.9 : (cell.width + 24 - 96) / (2 * Math.max(0.45, m.reach) + 0.02), cell.height - words - pad * 2, 400); const y = cell.y + (cell.height - words - s) / 2; const cx = cell.x + cell.width / 2;
        if (item.icon !== undefined) emblem(cx, y + s / 2, s);
        children.push(...text(cx, y + s + 40 + px * 0.76, label, px, 600, ink), ...text(cx, y + s + 40 + label.length * px * 1.14 + small * 0.86, body, small, 400, quiet));
        return { group: { kind: 'group', id: item.id, children } as DisplayNode, cx, cy: y + s / 2, s };
      }
      return { group: { kind: 'group', id: item.id, children } as DisplayNode, cx: 0, cy: 0, s: 0 };
    };

    if (params.layout === 'steps' || params.layout === 'figures') {
      const gap = params.layout === 'steps' && m.panels === 'none' ? 24 : 44; const w = (inside.width - gap * (items.length - 1)) / items.length; const panel = m.panels !== 'none';
      const drawnItems = items.map((item, i) => ({ item, ...drawItem(item, i, { x: inside.x + i * (w + gap), y: inside.y, width: w, height: inside.height }, params.layout === 'steps' ? 'stack' : 'figure', panel) }));
      if (params.layout === 'steps' && !panel) drawnItems.forEach((d, i) => { if (i === 0) return; const a = drawnItems[i - 1]!; const st = state(d.item.id); if (st.opacity === 0) return; const reach = m.slots ? 0 : m.reach * d.s + 10; const foot = (m.foot ?? 0) * d.s; const from: P = [a.cx + reach, a.cy + foot], to: P = [d.cx - reach, d.cy + foot]; out.push({ kind: 'group', opacity: st.opacity, children: [raw(m.link(look, { from, to, tones: [a.item.tone, d.item.tone], p: smooth(since(context, d.item.id) / 0.4), hi: 0, key: `${id}.${i}`, w: 7, routes: [{ slot: 0, tone: 1 }], slots: 1 }), { x: from[0], y: from[1], width: Math.max(1, to[0] - from[0]), height: 1 })] }); });
      out.push(...drawnItems.map((d) => d.group));
    } else if (params.layout === 'cards' || params.layout === 'list') {
      // Rows of two or three, the shorter row first: an uneven grid leads the eye, a leftover card looks like a mistake.
      const rows: number[] = params.layout === 'list' ? items.map(() => 1) : []; if (params.layout !== 'list') for (let left = items.length; left > 0; ) { const take = left <= 3 ? left : left === 4 ? 2 : 3; rows.unshift(take); left -= take; }
      const gap = 36; const h = (inside.height - gap * (rows.length - 1)) / rows.length; let i = 0; const panel = m.panels !== 'none';
      rows.forEach((count, r) => { const w = (inside.width - gap * (count - 1)) / count; for (let c = 0; c < count; c++, i++) out.push(drawItem(items[i]!, i, { x: inside.x + c * (w + gap), y: inside.y + r * (h + gap), width: w, height: h }, 'beside', panel).group); });
    } else {
      const gap = 60; const w = (inside.width - gap) / 2;
      (['left', 'right'] as const).forEach((side, k) => {
        const list = items.filter((i) => (i.side ?? 'left') === side); const tone = list[0]?.tone ?? k + 1; const x = inside.x + k * (w + gap); const y0 = inside.y - 10; const H = area.y + area.height - y0 - 40; const panel = m.panels !== 'none'; const ink = look.ink; const pad = panel ? 64 : 0;
        if (panel) out.push(raw(m.slab(look, { x, y: y0, w, h: H, r: 34, tone, hi: 0, t: since(context, '') , key: `${id}${side}`, big: true }), { x, y: y0, width: w, height: H }));
        else if (k === 1) out.push(raw(`<path d="M${n(x - gap / 2)} ${n(y0 + 10)}V${n(y0 + H)}" stroke="${look.ink}" stroke-width="2" stroke-dasharray="2 12" stroke-linecap="round" opacity=".5"/>`, { x: x - gap / 2, y: y0, width: 1, height: H }));
        out.push(...text(x + pad, y0 + (panel ? 100 : 66), [cased(params[side] ?? side)], look.caps ? 58 : 72, 600, ink, 'start'));
        const start = y0 + (panel ? 136 : 110); const h = (y0 + H - start - (panel ? 36 : 0)) / list.length;
        list.forEach((item, i) => out.push(drawItem(item, i, { x: x + pad, y: start + i * h, width: w - 2 * pad, height: h }, 'beside', false).group));
      });
    }
    return { kind: 'group', children: out };
  },
});
const toneText = (look: Look, tone: number) => readable(look.tones[(tone - 1) % 5]!, look.paper, 3.2);

// ---------------------------------------------------------------- Everything else
/** Components that know nothing of materials: their boxes become slabs, their text takes the look's type. */
export function dressed<Q>(component: Component<Q>): Component<Q> {
  return { ...component, draw(context) {
    const m = material(), look = current.look; let count = 0;
    const walk = (node: DisplayNode): DisplayNode => {
      if (node.role?.startsWith('raw:')) return node;
      if (node.kind === 'group') return { ...node, children: node.children.map(walk) };
      if (node.kind === 'text') return { ...node, ...(node.fill === look.surface ? { fill: contrast(look.ink, look.accent) > contrast(node.fill as string, look.accent) ? look.ink : node.fill as string } : {}), fontSize: node.fontSize * size(node.fontWeight), lines: node.lines.map(cased) };
      if (node.kind === 'rect' && node.fill === undefined) return { ...node, fill: 'none' };
      if (node.kind !== 'rect' || node.fill === 'none' || node.dash !== undefined) return node;
      const { x, y, width: w, height: h } = node; const hi = node.stroke === look.accent && (node.strokeWidth ?? 0) > 5 ? 1 : 0; if (w < 14 || h < 14) return node;
      const svg = m.slab(look, { x, y, w, h, r: Math.min(node.radius ?? 0, 24), ...(node.fill !== undefined ? { fill: node.fill } : {}), hi, t: 99, key: `${context.id}${count++}` });
      return { kind: 'group', ...(node.id !== undefined ? { id: node.id } : {}), ...(node.opacity !== undefined ? { opacity: node.opacity } : {}), children: [raw(svg, { x, y, width: w, height: h })] };
    };
    return walk(component.draw(context));
  } };
}
