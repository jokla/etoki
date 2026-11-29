import dagre from '@dagrejs/dagre';
import { z } from 'zod';
import { mixColour, pointAlong, textWidth, type Box, type DisplayNode } from '../display/list.ts';
import { Id } from '../script/schema.ts';
import { seenOpacity } from '../stage/state.ts';
import { defineComponent, type ElementDecl } from './component.ts';

const NodeSchema = z
  .object({
    id: Id,
    label: z.string().min(1).optional(),
    /** A smaller second line inside the box, e.g. "60 fps · 1 ms". */
    note: z.string().min(1).optional(),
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
  })
  .strict()
  .superRefine((graph, ctx) => {
    const ids = new Set<string>();
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    graph.nodes.forEach((n, i) => {
      if (ids.has(n.id)) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'id'], message: `node id "${n.id}" is used twice` });
      ids.add(n.id);
    });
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
  })
  .strict();

type GraphParams = z.infer<typeof Params>;

/** Actions each kind of element supports. */
export const GRAPH_ACTIONS = {
  instance: ['appear', 'hide', 'dim', 'focus'],
  node: ['appear', 'hide', 'highlight', 'dim', 'pulse', 'focus'],
  connection: ['appear', 'hide', 'highlight', 'dim', 'pulse', 'flow', 'focus'],
} as const;

const FONT = 40;
const NOTE_FONT = 28;
const LABEL_FONT = 24;
const LABEL_PAD = 10;
const PAD_X = 40;
const NODE_HEIGHT = 120;
const MARGIN = 48;
/** How much a node grows at the peak of a pulse. */
const PULSE = 0.12;
/** Radius of a flow token. */
const TOKEN = 14;

interface LaidOutNode {
  id: string;
  label: string;
  note?: string;
  box: Box;
}
interface LaidOutConnection {
  id: string;
  label?: string;
  points: [number, number][];
  /** Centre of the label, when there is one. */
  labelAt?: [number, number];
}
interface Layout {
  /** How much the layout was shrunk to fit its area (1 = drawn at full size). */
  scale: number;
  nodes: LaidOutNode[];
  connections: LaidOutConnection[];
}

/** The graph an instance draws: its Model if it has one, else its params. Throws with every problem. */
export function graphData(params: GraphParams, model: unknown): GraphData {
  const source = model !== undefined ? model : { nodes: params.nodes, connections: params.connections };
  const parsed = GraphDataSchema.safeParse(source);
  if (!parsed.success) {
    const where = model !== undefined ? 'Model' : 'params';
    throw new Error(parsed.error.issues.map((i) => `${where}${i.path.map((p) => `.${String(p)}`).join('')}: ${i.message}`).join('; '));
  }
  return parsed.data;
}

const connectionId = (c: GraphData['connections'][number]) => c.id ?? `${c.from}-${c.to}`;

/** Lay the graph out with dagre, then scale (never up) and centre it in `area`. */
function layout(data: GraphData, direction: 'right' | 'down', area: Box): Layout {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: direction === 'right' ? 'LR' : 'TB', nodesep: 80, ranksep: 140, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of data.nodes) {
    const label = n.label ?? n.id;
    const width = Math.max(textWidth(label, FONT, 600), n.note === undefined ? 0 : textWidth(n.note, NOTE_FONT));
    g.setNode(n.id, { width: Math.round(width + 2 * PAD_X), height: NODE_HEIGHT });
  }
  for (const c of data.connections) {
    // A labelled connection gets a label box in the layout, so dagre routes other arrows round it.
    const label = c.label === undefined ? {} : { width: Math.round(textWidth(c.label, LABEL_FONT) + 2 * LABEL_PAD), height: Math.round(LABEL_FONT * 1.5), labelpos: 'c' };
    g.setEdge(c.from, c.to, label, connectionId(c));
  }
  dagre.layout(g);

  const raw = data.nodes.map((n) => {
    const { x, y, width, height } = g.node(n.id) as { x: number; y: number; width: number; height: number };
    return { id: n.id, label: n.label ?? n.id, ...(n.note !== undefined ? { note: n.note } : {}), box: { x: x - width / 2, y: y - height / 2, width, height } };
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

  const xs = [...raw.flatMap((n) => [n.box.x, n.box.x + n.box.width]), ...rawConnections.flatMap((c) => c.points.map((p) => p[0]))];
  const ys = [...raw.flatMap((n) => [n.box.y, n.box.y + n.box.height]), ...rawConnections.flatMap((c) => c.points.map((p) => p[1]))];
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const scale = Math.min(1, (area.width - 2 * MARGIN) / Math.max(w, 1), (area.height - 2 * MARGIN) / Math.max(h, 1));
  const ox = area.x + (area.width - w * scale) / 2;
  const oy = area.y + (area.height - h * scale) / 2;
  const px = (x: number) => ox + (x - x0) * scale;
  const py = (y: number) => oy + (y - y0) * scale;
  return {
    scale,
    nodes: raw.map((n) => ({ ...n, box: { x: px(n.box.x), y: py(n.box.y), width: n.box.width * scale, height: n.box.height * scale } })),
    connections: rawConnections.map((c) => ({
      ...c,
      points: c.points.map(([x, y]) => [px(x), py(y)] as [number, number]),
      ...(c.labelAt !== undefined ? { labelAt: [px(c.labelAt[0]), py(c.labelAt[1])] as [number, number] } : {}),
    })),
  };
}

/** Layouts per params object and area: the layout does not change with time, so frames reuse it. */
const layouts = new WeakMap<object, Map<string, Layout>>();
function cachedLayout(params: GraphParams, model: unknown, area: Box): Layout {
  const key = `${area.x} ${area.y} ${area.width} ${area.height}`;
  let byArea = layouts.get(params);
  if (byArea === undefined) layouts.set(params, (byArea = new Map()));
  let result = byArea.get(key);
  if (result === undefined) byArea.set(key, (result = layout(graphData(params, model), params.direction, area)));
  return result;
}

/**
 * A graph diagram: nodes and connections, from params or a Model, laid out with dagre.
 * Elements: each node id, and each connection id ("from-to" unless given).
 */
export const graph = defineComponent<GraphParams>({
  type: 'graph',
  params: Params,
  actions: GRAPH_ACTIONS.instance,
  elements({ params, model }): ElementDecl[] {
    const data = graphData(params, model);
    return [
      ...data.nodes.map((n) => ({ id: n.id, actions: GRAPH_ACTIONS.node })),
      ...data.connections.map((c) => ({ id: connectionId(c), actions: GRAPH_ACTIONS.connection })),
    ];
  },
  draw({ params, model, area, theme, state }) {
    const { nodes, connections, scale } = cachedLayout(params, model, area);
    const children: DisplayNode[] = [];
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
        const font = LABEL_FONT * scale;
        const w = textWidth(c.label, font) + 2 * LABEL_PAD * scale;
        const h = font * 1.5;
        const [lx, ly] = c.labelAt;
        children.push({
          kind: 'group',
          id: c.id,
          children: [
            line,
            { kind: 'rect', x: lx - w / 2, y: ly - h / 2, width: w, height: h, radius: h / 2, fill: theme.background },
            { kind: 'text', x: lx, y: ly + font * 0.35, lines: [c.label], fontSize: font, align: 'middle', fill: mixColour(theme.ink, theme.accent, emphasis) },
          ],
        });
      }
      if (s.flow !== undefined) {
        const [cx, cy] = pointAlong(c.points, s.flow);
        tokens.push({ kind: 'ellipse', role: 'flow-token', cx, cy, rx: TOKEN * scale, ry: TOKEN * scale, fill: theme.accent, opacity: seenOpacity(s) });
      }
    }
    for (const n of nodes) {
      const { x, y, width, height } = n.box;
      const s = state(n.id);
      const font = FONT * scale;
      // A pulse swells the node about its centre.
      const grow = 1 + PULSE * s.pulse;
      const cx = x + width / 2;
      const cy = y + height / 2;
      children.push({
        kind: 'group',
        id: n.id,
        ...(s.pulse > 0 ? { transform: { x: cx - grow * cx, y: cy - grow * cy, scale: grow } } : {}),
        children: [
          { kind: 'rect', x, y, width, height, radius: 16 * scale, fill: theme.surface, stroke: mixColour(theme.ink, theme.accent, s.highlight), strokeWidth: (4 + 4 * s.highlight) * scale },
          ...(n.note === undefined
            ? [{ kind: 'text', x: x + width / 2, y: y + height / 2 + font * 0.35, lines: [n.label], fontSize: font, fontWeight: 600, align: 'middle', fill: theme.ink } satisfies DisplayNode]
            : [
                { kind: 'text', x: x + width / 2, y: y + height * 0.45, lines: [n.label], fontSize: font, fontWeight: 600, align: 'middle', fill: theme.ink } satisfies DisplayNode,
                { kind: 'text', x: x + width / 2, y: y + height * 0.45 + 38 * scale, lines: [n.note], fontSize: NOTE_FONT * scale, align: 'middle', fill: mixColour(theme.ink, theme.surface, 0.25) } satisfies DisplayNode,
              ]),
        ],
      });
    }
    return { kind: 'group', children: [...children, ...tokens] };
  },
});
