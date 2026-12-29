import dagre from '@dagrejs/dagre';
import { z } from 'zod';
import { mixColour, pointAlong, type Box, type DisplayNode } from '../display/list.ts';
import { Id } from '../script/schema.ts';
import { ACTION_PRESETS, seenOpacity, type CoreAction } from '../stage/state.ts';
import { TONES } from '../styles/look.ts';
import { kitOf, type Kit } from '../styles/style.ts';
import { defineComponent, sinceAppeared, type ElementDecl } from './component.ts';
import { drawIllustrated } from './illustrated-graph.ts';

const NodeSchema = z
  .object({
    id: Id,
    label: z.string().min(1).optional(),
    /** A smaller second line inside the box, e.g. "60 fps · 1 ms". */
    note: z.string().min(1).optional(),
    /** What it is, by the name of an icon: `camera`, one of the project's own, or `tabler:<name>`. */
    icon: z.string().min(1).optional(),
    /** Its colour by number, 1 to 5, which the Style decides. Nodes with icons that name none get them in turn. */
    tone: z.number().int().min(1).max(TONES).optional(),
    /** The lane the node sits in; when nodes have lanes, the graph is drawn in lanes. */
    lane: Id.optional(),
  })
  .strict();
const LaneSchema = z
  .object({
    id: Id,
    /** Written at the start of the lane's band; defaults to the id. */
    label: z.string().min(1).optional(),
  })
  .strict();
const ConnectionSchema = z
  .object({
    /** Defaults to "from-to". */
    id: Id.optional(),
    from: Id,
    to: Id,
    /** Written on the connection; the layout keeps room for it so no other arrow crosses it. */
    label: z.string().min(1).optional(),
  })
  .strict();

/** The graph a diagram draws: given in `params` or as the Model the instance draws. */
export const GraphDataSchema = z
  .object({
    nodes: z.array(NodeSchema).min(1, 'a graph needs at least one node'),
    connections: z.array(ConnectionSchema).default([]),
    /** The lanes in order (rows left to right, columns top to bottom); by default, the nodes' lanes in the order they first appear. */
    lanes: z.array(LaneSchema).optional(),
  })
  .strict()
  .superRefine((graph, ctx) => {
    const ids = new Set<string>();
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    graph.nodes.forEach((n, i) => {
      if (ids.has(n.id)) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'id'], message: `node id "${n.id}" is used twice` });
      ids.add(n.id);
    });
    const laned = graph.lanes !== undefined || graph.nodes.some((n) => n.lane !== undefined);
    if (laned) {
      const declared = graph.lanes?.map((l) => l.id);
      graph.nodes.forEach((n, i) => {
        if (n.lane === undefined) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'lane'], message: `node "${n.id}" has no lane; when the graph has lanes, give every node a "lane"` });
        else if (declared !== undefined && !declared.includes(n.lane)) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'lane'], message: `no lane "${n.lane}" (lanes: ${declared.join(', ')})` });
      });
      graph.lanes?.forEach((l, i) => {
        if (ids.has(l.id)) ctx.addIssue({ code: 'custom', path: ['lanes', i, 'id'], message: `lane id "${l.id}" is already used by a node or another lane` });
        ids.add(l.id);
      });
      if (graph.lanes === undefined) {
        for (const lane of new Set(graph.nodes.flatMap((n) => (n.lane === undefined ? [] : [n.lane])))) {
          if (ids.has(lane)) ctx.addIssue({ code: 'custom', path: ['nodes'], message: `lane "${lane}" has the id of a node; lanes and nodes need different ids` });
          ids.add(lane);
        }
      }
    }
    graph.connections.forEach((c, i) => {
      for (const end of ['from', 'to'] as const) {
        if (!nodeIds.has(c[end])) ctx.addIssue({ code: 'custom', path: ['connections', i, end], message: `no node "${c[end]}" (nodes: ${[...nodeIds].join(', ')})` });
      }
      const id = c.id ?? `${c.from}-${c.to}`;
      if (ids.has(id)) ctx.addIssue({ code: 'custom', path: ['connections', i], message: `connection id "${id}" is already used; give the connection its own "id"` });
      ids.add(id);
    });
  });

export type GraphData = z.infer<typeof GraphDataSchema>;

const Params = z
  .object({
    /** Layout direction: left to right (default) or top to bottom. */
    direction: z.enum(['right', 'down']).default('right'),
    /** The graph, when the instance draws no Model. */
    nodes: z.array(z.unknown()).optional(),
    connections: z.array(z.unknown()).optional(),
    lanes: z.array(z.unknown()).optional(),
  })
  .strict();

type GraphParams = z.infer<typeof Params>;

/** Actions each kind of element supports. */
export const GRAPH_ACTIONS = {
  instance: ACTION_PRESETS.instance,
  node: ACTION_PRESETS.part,
  connection: [...ACTION_PRESETS.part, 'flow'],
  lane: ACTION_PRESETS.part,
} as const satisfies Record<string, readonly CoreAction[]>;

const FONT = 40;
const NOTE_FONT = 37;
const LABEL_FONT = 37;
const LABEL_PAD = 10;
const PAD_X = 30;
const NODE_HEIGHT = 120;
const MARGIN = 48;
const LANE_FONT = 32;
/** Space between a lane's edge and its nodes. */
const LANE_PAD = 32;
const LANE_GAP = 24;
/** Space between two nodes stacked in one lane (half of it). */
const NODE_GAP = 80;
/** An icon in the box of a node that stands in a lane, and the space after it. */
const ICON = 84;
const ICON_GAP = 20;
/** How far from a node a lane connection turns. */
const TURN = 56;
/** How much a node grows at the peak of a pulse. */
const PULSE = 0.12;
/** Radius of a flow token. */
const TOKEN = 14;

interface LaidOutNode {
  id: string;
  label: string;
  note?: string;
  icon?: string;
  tone?: number;
  box: Box;
}
interface LaidOutConnection {
  id: string;
  label?: string;
  points: [number, number][];
  /** Centre of the label, when there is one. */
  labelAt?: [number, number];
}
interface LaidOutLane {
  id: string;
  label: string;
  box: Box;
}
interface Layout {
  /** How much the layout was shrunk to fit its area (1 = drawn at full size). */
  scale: number;
  lanes: LaidOutLane[];
  nodes: LaidOutNode[];
  connections: LaidOutConnection[];
}

/** The graph an instance draws: its Model if it has one, else its params. Throws with every problem. */
export function graphData(params: GraphParams, model: unknown): GraphData {
  const source = model !== undefined ? model : { nodes: params.nodes, connections: params.connections, ...(params.lanes !== undefined ? { lanes: params.lanes } : {}) };
  const parsed = GraphDataSchema.safeParse(source);
  if (!parsed.success) {
    const where = model !== undefined ? 'Model' : 'params';
    throw new Error(parsed.error.issues.map((i) => `${where}${i.path.map((p) => `.${String(p)}`).join('')}: ${i.message}`).join('; '));
  }
  return parsed.data;
}

/** What a node is drawn with, however it is laid out. */
const facesOf = ({ id, label = id, note, icon, tone }: GraphData['nodes'][number]) => ({ id, label, ...(note !== undefined ? { note } : {}), ...(icon !== undefined ? { icon } : {}), ...(tone !== undefined ? { tone } : {}) });

const connectionId = (c: GraphData['connections'][number]) => c.id ?? `${c.from}-${c.to}`;

/** How much to scale a layout up on larger frames (e.g. 4K). */
const upscaleFor = (area: Box) => Math.max(1, Math.min(area.width / 1920, area.height / 918));

/** Font-size compensation so Styles with `size < 1` or `headingSize < 1` keep text readable. */
const headCompOf = (kit: Kit) => 1 / Math.min(1, kit.look.headingSize);
const bodyCompOf = (kit: Kit) => 1 / Math.min(1, kit.look.size);

/** Lay the graph out with dagre, then scale (up to `up` on larger frames) and centre it in `area`. */
function layout(data: GraphData, direction: 'right' | 'down', area: Box, kit: Kit): Layout {
  const up = upscaleFor(area);
  const headComp = headCompOf(kit);
  const bodyComp = bodyCompOf(kit);
  const font = FONT * headComp;
  const noteFont = NOTE_FONT * bodyComp;
  const labelFont = LABEL_FONT * bodyComp;
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: direction === 'right' ? 'LR' : 'TB', nodesep: 80, ranksep: 100, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of data.nodes) {
    const label = n.label ?? n.id;
    const width = Math.max(kit.width(label, font, 600), n.note === undefined ? 0 : kit.width(n.note, noteFont));
    g.setNode(n.id, { width: Math.round(width + 2 * PAD_X + (n.icon === undefined ? 0 : ICON + ICON_GAP)), height: NODE_HEIGHT });
  }
  for (const c of data.connections) {
    // A labelled connection gets a label box in the layout, so dagre routes other arrows round it.
    const label = c.label === undefined ? {} : { width: Math.round(kit.width(c.label, labelFont) + 2 * LABEL_PAD), height: Math.round(labelFont * 1.5), labelpos: 'c' };
    g.setEdge(c.from, c.to, label, connectionId(c));
  }
  dagre.layout(g);

  const laid = data.nodes.some((n) => n.lane !== undefined) ? laneLayout(data, direction, g, kit) : dagreLayout(data, g);
  return fit(laid, area, up);
}

type Raw = Omit<Layout, 'scale'>;
type DagreGraph = InstanceType<typeof dagre.graphlib.Graph>;

/** Positions as dagre gave them. */
function dagreLayout(data: GraphData, g: DagreGraph): Raw {
  const raw = data.nodes.map((n) => {
    const { x, y, width, height } = g.node(n.id) as { x: number; y: number; width: number; height: number };
    return { ...facesOf(n), box: { x: x - width / 2, y: y - height / 2, width, height } };
  });
  const rawConnections = data.connections.map((c) => {
    const edge = g.edge({ v: c.from, w: c.to, name: connectionId(c) }) as { points: { x: number; y: number }[]; x?: number; y?: number };
    return {
      id: connectionId(c),
      label: c.label,
      points: edge.points.map((p) => [p.x, p.y] as [number, number]),
      ...(c.label !== undefined && edge.x !== undefined && edge.y !== undefined ? { labelAt: [edge.x, edge.y] as [number, number] } : {}),
    };
  });

  return { lanes: [], nodes: raw, connections: rawConnections };
}

/**
 * Nodes in lanes: each lane a band (a row when the graph runs right, a column when it runs
 * down), in order, with its label at the start. Along the flow, nodes keep dagre's ranks;
 * across it, they sit in their lane. Connections are drawn with right angles.
 */
function laneLayout(data: GraphData, direction: 'right' | 'down', g: DagreGraph, kit: Kit): Raw {
  const right = direction === 'right';
  const laneFont = LANE_FONT * headCompOf(kit);
  const laneList = data.lanes ?? [...new Set(data.nodes.map((n) => n.lane!))].map((id) => ({ id, label: undefined }));
  const size = new Map(data.nodes.map((n) => [n.id, g.node(n.id) as { x: number; y: number; width: number; height: number }]));
  // Along the flow (main) and across it (cross), whichever way the graph runs.
  const mainSize = (id: string) => (right ? size.get(id)!.width : size.get(id)!.height);
  const crossSize = (id: string) => (right ? size.get(id)!.height : size.get(id)!.width);
  const labels = laneList.map((l) => l.label ?? l.id);
  const labelSpace = right ? Math.max(...labels.map((l) => kit.width(l, laneFont, 600))) + 2 * LANE_PAD : laneFont * 1.25 + 2 * LANE_PAD;

  // Along the flow, every node keeps dagre's rank position, so ranks line up across lanes.
  const main = new Map(data.nodes.map((n) => [n.id, right ? size.get(n.id)!.x : size.get(n.id)!.y]));
  const first = Math.min(...data.nodes.map((n) => main.get(n.id)! - mainSize(n.id) / 2));
  const shift = labelSpace - first;
  for (const [id, m] of main) main.set(id, m + shift);
  const mainEnd = Math.max(...data.nodes.map((n) => main.get(n.id)! + mainSize(n.id) / 2)) + LANE_PAD;

  // Across it, nodes of one lane at the same rank stack in dagre's order; the lane is as thick as its tallest stack.
  const cross = new Map<string, number>();
  const bands: LaidOutLane[] = [];
  let at = 0;
  laneList.forEach((lane, i) => {
    const ids = data.nodes.filter((n) => n.lane === lane.id).map((n) => n.id);
    const ranks = new Map<number, string[]>();
    for (const id of ids) {
      const rank = Math.round(main.get(id)!);
      ranks.set(rank, [...(ranks.get(rank) ?? []), id]);
    }
    const stackSize = (stack: string[]) => stack.reduce((sum, id) => sum + crossSize(id), 0) + NODE_GAP / 2 * (stack.length - 1);
    const stacks = [...ranks.values()].map((stack) => stack.sort((a, b) => (right ? size.get(a)!.y - size.get(b)!.y : size.get(a)!.x - size.get(b)!.x)));
    const thickness = Math.max(NODE_HEIGHT, ...stacks.map(stackSize)) + 2 * LANE_PAD;
    for (const stack of stacks) {
      let c = at + (thickness - stackSize(stack)) / 2;
      for (const id of stack) {
        cross.set(id, c + crossSize(id) / 2);
        c += crossSize(id) + NODE_GAP / 2;
      }
    }
    bands.push({ id: lane.id, label: labels[i]!, box: right ? { x: 0, y: at, width: mainEnd, height: thickness } : { x: at, y: 0, width: thickness, height: mainEnd } });
    at += thickness + LANE_GAP;
  });

  const nodeBox = (id: string): Box => {
    const { width, height } = size.get(id)!;
    const [cx, cy] = right ? [main.get(id)!, cross.get(id)!] : [cross.get(id)!, main.get(id)!];
    return { x: cx - width / 2, y: cy - height / 2, width, height };
  };
  const point = (m: number, c: number): [number, number] => (right ? [m, c] : [c, m]);
  const nodes = data.nodes.map((n) => ({ ...facesOf(n), box: nodeBox(n.id) }));
  const connections = data.connections.map((c) => {
    const fromEnd = main.get(c.from)! + mainSize(c.from) / 2;
    const toStart = main.get(c.to)! - mainSize(c.to) / 2;
    const fc = cross.get(c.from)!;
    const tc = cross.get(c.to)!;
    let points: [number, number][];
    if (toStart > fromEnd) {
      // Forward: leave the end of one node, turn, reach the start of the other. Connections that
      // split from one node turn together near it; the others turn together near where they arrive.
      const splits = data.connections.filter((o) => o.from === c.from).length > 1;
      const mid = Math.min(Math.max(splits ? fromEnd + TURN : toStart - TURN, fromEnd + (toStart - fromEnd) * 0.25), toStart - (toStart - fromEnd) * 0.25);
      points = fc === tc ? [point(fromEnd, fc), point(toStart, tc)] : [point(fromEnd, fc), point(mid, fc), point(mid, tc), point(toStart, tc)];
    } else {
      // Not forward (the nodes overlap along the flow): go across, from side to side.
      const down = tc > fc ? 1 : -1;
      const fm = main.get(c.from)!;
      const tm = main.get(c.to)!;
      const from = fc + (down * crossSize(c.from)) / 2;
      const to = tc - (down * crossSize(c.to)) / 2;
      const mid = (from + to) / 2;
      points = fm === tm ? [point(fm, from), point(tm, to)] : [point(fm, from), point(fm, mid), point(tm, mid), point(tm, to)];
    }
    const a = points[Math.floor((points.length - 1) / 2)]!;
    const b = points[Math.floor((points.length - 1) / 2) + 1]!;
    return {
      id: connectionId(c),
      label: c.label,
      points,
      ...(c.label !== undefined ? { labelAt: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number] } : {}),
    };
  });
  return { lanes: bands, nodes, connections };
}

/** Scale a layout (up to `up` on larger frames) and centre it in `area`. */
function fit({ lanes, nodes: raw, connections: rawConnections }: Raw, area: Box, up: number): Layout {
  const xs = [...[...raw, ...lanes].flatMap((n) => [n.box.x, n.box.x + n.box.width]), ...rawConnections.flatMap((c) => c.points.map((p) => p[0]))];
  const ys = [...[...raw, ...lanes].flatMap((n) => [n.box.y, n.box.y + n.box.height]), ...rawConnections.flatMap((c) => c.points.map((p) => p[1]))];
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const margin = MARGIN * up;
  const scale = Math.min(up, (area.width - 2 * margin) / Math.max(w, 1), (area.height - 2 * margin) / Math.max(h, 1));
  const ox = area.x + (area.width - w * scale) / 2;
  const oy = area.y + (area.height - h * scale) / 2;
  const px = (x: number) => ox + (x - x0) * scale;
  const py = (y: number) => oy + (y - y0) * scale;
  const place = (b: Box): Box => ({ x: px(b.x), y: py(b.y), width: b.width * scale, height: b.height * scale });
  return {
    scale,
    lanes: lanes.map((l) => ({ ...l, box: place(l.box) })),
    nodes: raw.map((n) => ({ ...n, box: { x: px(n.box.x), y: py(n.box.y), width: n.box.width * scale, height: n.box.height * scale } })),
    connections: rawConnections.map((c) => ({
      ...c,
      points: c.points.map(([x, y]) => [px(x), py(y)] as [number, number]),
      ...(c.labelAt !== undefined ? { labelAt: [px(c.labelAt[0]), py(c.labelAt[1])] as [number, number] } : {}),
    })),
  };
}

/** Layouts per kit, params object and area: the layout does not change with time, so frames reuse it. */
const layouts = new WeakMap<Kit, WeakMap<object, Map<string, Layout>>>();
function cachedLayout(params: GraphParams, model: unknown, area: Box, kit: Kit): Layout {
  const key = `${area.x} ${area.y} ${area.width} ${area.height}`;
  let byParams = layouts.get(kit);
  if (byParams === undefined) layouts.set(kit, (byParams = new WeakMap()));
  let byArea = byParams.get(params);
  if (byArea === undefined) byParams.set(params, (byArea = new Map()));
  let result = byArea.get(key);
  if (result === undefined) byArea.set(key, (result = layout(graphData(params, model), params.direction, area, kit)));
  return result;
}

/** With icons and without lanes, nodes are drawn as emblems instead of boxes. */
const isIllustrated = (data: GraphData) => data.nodes.some((n) => n.icon !== undefined) && data.nodes.every((n) => n.lane === undefined);

/** The nodes of an illustrated graph by params object, like its layout. */
const illustrated = new WeakMap<object, GraphData | false>();
function illustratedData(params: GraphParams, model: unknown): GraphData | undefined {
  let data = illustrated.get(params);
  if (data === undefined) {
    const read = graphData(params, model);
    illustrated.set(params, (data = isIllustrated(read) ? read : false));
  }
  return data === false ? undefined : data;
}

/**
 * A graph diagram: nodes and connections, from params or a Model, laid out with dagre,
 * or in lanes when its nodes name one (each lane a labelled band, in order). Nodes with an
 * `icon` are drawn as emblems that fill the area; in lanes, their box gets the icon.
 * Elements: each lane id, each node id, and each connection id ("from-to" unless given).
 */
export const graph = defineComponent<GraphParams>({
  type: 'graph',
  params: Params,
  actions: GRAPH_ACTIONS.instance,
  elements({ params, model }): ElementDecl[] {
    const data = graphData(params, model);
    const lanes = data.lanes?.map((l) => l.id) ?? [...new Set(data.nodes.flatMap((n) => (n.lane === undefined ? [] : [n.lane])))];
    return [
      ...lanes.map((id) => ({ id, actions: GRAPH_ACTIONS.lane })),
      ...data.nodes.map((n) => ({ id: n.id, actions: GRAPH_ACTIONS.node })),
      ...data.connections.map((c) => ({ id: connectionId(c), actions: GRAPH_ACTIONS.connection })),
    ];
  },
  icons: ({ params, model }) => graphData(params, model).nodes.flatMap((n) => n.icon ?? []),
  draw(context) {
    const { params, model, area, theme, state } = context;
    const pictured = illustratedData(params, model);
    if (pictured !== undefined) {
      const nodes = pictured.nodes.map((n, i) => ({ ...facesOf(n), tone: n.tone ?? (i % TONES) + 1 }));
      const connections = pictured.connections.map((c) => ({ id: connectionId(c), from: c.from, to: c.to, label: c.label }));
      return drawIllustrated(context, { nodes, connections }, params.direction, params);
    }
    const kit = kitOf(context);
    const headComp = headCompOf(kit);
    const bodyComp = bodyCompOf(kit);
    const { lanes, nodes, connections, scale } = cachedLayout(params, model, area, kit);
    const children: DisplayNode[] = [];
    // Lanes are bands behind everything else, labelled at their start.
    for (const lane of lanes) {
      const s = state(lane.id);
      const emphasis = Math.max(s.highlight, s.pulse);
      const { x, y, width, height } = lane.box;
      const font = LANE_FONT * headComp * scale;
      const vertical = params.direction === 'down';
      children.push({
        kind: 'group',
        id: lane.id,
        children: [
          { kind: 'rect', x, y, width, height, radius: 12 * scale, fill: mixColour(theme.surface, theme.background, 0.5), stroke: mixColour(mixColour(theme.ink, theme.surface, 0.6), theme.accent, emphasis), strokeWidth: (2 + 3 * emphasis) * scale },
          vertical
            ? { kind: 'text', x: x + width / 2, y: y + LANE_PAD * scale + font * 0.9, lines: [lane.label], fontSize: font, fontWeight: 600, align: 'middle', fill: mixColour(theme.ink, theme.surface, 0.3), room: kit.width(lane.label, font, 600) }
            : { kind: 'text', x: x + LANE_PAD * scale, y: y + height / 2 + font * 0.35, lines: [lane.label], fontSize: font, fontWeight: 600, fill: mixColour(theme.ink, theme.surface, 0.3), room: kit.width(lane.label, font, 600) },
        ],
      });
    }
    // Tokens travel on top of the nodes they leave and reach.
    const tokens: DisplayNode[] = [];
    for (const c of connections) {
      const s = state(c.id);
      const emphasis = Math.max(s.highlight, s.pulse);
      const line: DisplayNode = { kind: 'line', points: c.points, arrow: 'end', stroke: mixColour(theme.ink, theme.accent, emphasis), strokeWidth: (4 + 4 * emphasis) * scale };
      if (c.label === undefined || c.labelAt === undefined) {
        children.push({ ...line, id: c.id });
      } else {
        // The label sits on its own arrow, on a patch of background that interrupts the line.
        const font = LABEL_FONT * bodyComp * scale;
        const labelW = kit.width(c.label, font);
        const w = labelW + 2 * LABEL_PAD * scale;
        const h = font * 1.5;
        const [lx, ly] = c.labelAt;
        children.push({
          kind: 'group',
          id: c.id,
          children: [
            line,
            { kind: 'rect', x: lx - w / 2, y: ly - h / 2, width: w, height: h, radius: h / 2, fill: theme.background },
            { kind: 'text', x: lx, y: ly + font * 0.35, lines: [c.label], fontSize: font, align: 'middle', fill: mixColour(theme.ink, theme.accent, emphasis), room: labelW },
          ],
        });
      }
      if (s.flow !== undefined) {
        const [cx, cy] = pointAlong(c.points, s.flow);
        tokens.push({ kind: 'ellipse', role: 'flow-token', cx, cy, rx: TOKEN * scale, ry: TOKEN * scale, fill: theme.accent, opacity: seenOpacity(s) });
      }
    }
    for (const [i, n] of nodes.entries()) {
      const { x, y, width, height } = n.box;
      const s = state(n.id);
      const font = FONT * headComp * scale;
      const noteFont = NOTE_FONT * bodyComp * scale;
      // A pulse swells the node about its centre.
      const grow = 1 + PULSE * s.pulse;
      const cx = x + width / 2;
      const cy = y + height / 2;
      // Text goes in what an icon leaves free of the box, and reads on the colour of its tone.
      const icon = n.icon === undefined ? 0 : ICON * scale;
      const tx = n.icon === undefined ? cx : cx + (icon + ICON_GAP * scale) / 2;
      const on = n.tone === undefined ? {} : { on: n.tone };
      children.push({
        kind: 'group',
        id: n.id,
        ...(s.pulse > 0 ? { transform: { x: cx - grow * cx, y: cy - grow * cy, scale: grow } } : {}),
        children: [
          { kind: 'rect', x, y, width, height, radius: 16 * scale, fill: theme.surface, stroke: mixColour(theme.ink, theme.accent, s.highlight), strokeWidth: (4 + 4 * s.highlight) * scale, highlight: s.highlight, ...(n.tone !== undefined ? { tone: n.tone } : {}) },
          ...(n.icon === undefined ? [] : [{ kind: 'emblem', cx: x + PAD_X * 0.7 * scale + icon / 2, cy: cy - (kit.material.foot ?? 0) * icon * 0.3, size: icon, icon: n.icon, tone: n.tone ?? (i % TONES) + 1, since: sinceAppeared(context, n.id) } satisfies DisplayNode]),
          ...(n.note === undefined
            ? [{ kind: 'text', x: tx, y: y + height / 2 + font * 0.35, lines: [n.label], fontSize: font, fontWeight: 600, align: 'middle', fill: theme.ink, room: kit.width(n.label, font, 600), ...on } satisfies DisplayNode]
            : [
                { kind: 'text', x: tx, y: y + height * 0.43, lines: [n.label], fontSize: font, fontWeight: 600, align: 'middle', fill: theme.ink, room: kit.width(n.label, font, 600), ...on } satisfies DisplayNode,
                { kind: 'text', x: tx, y: y + height * 0.43 + 42 * scale, lines: [n.note], fontSize: noteFont, align: 'middle', fill: mixColour(theme.ink, theme.surface, 0.25), room: kit.width(n.note, noteFont), ...on } satisfies DisplayNode,
              ]),
        ],
      });
    }
    return { kind: 'group', children: [...children, ...tokens] };
  },
});
