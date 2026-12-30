import dagre from '@dagrejs/dagre';
import { z } from 'zod';
import { mixColour, pointAlong, type Box, type DisplayNode, type Group } from '../display/list.ts';
import { closest } from '../project/closest.ts';
import { Id } from '../script/schema.ts';
import { ACTION_PRESETS, seenOpacity, type CoreAction } from '../stage/state.ts';
import { TONES } from '../styles/look.ts';
import type { Point } from '../styles/shapes.ts';
import { kitOf, type Kit } from '../styles/style.ts';
import { defineComponent, sinceAppeared, type CheckedBeat, type CheckFinding, type DrawContext, type ElementDecl } from './component.ts';
import { drawIllustrated } from './illustrated-graph.ts';
import { allOf, atRest, carried, carriedSquare, drift, evened, onTheWay, pointBetween, quietly, seenOf, underway, type Moment, type Piece, type Underway } from './passage.ts';
import { changeAt, changeFindings, changeLength, changeProblem, everyVersion, hasVersions, noSuchVersion, valueIn, writtenCue, type Changing, type Versioned } from './versions.ts';

/** What a node or connection says, or a map with what it says in each Version it is in. */
const versioned = <T extends z.ZodType>(one: T, say: string) =>
  z.union([one, z.record(Id, one)], { error: ({ input }) => (hasVersions(input) ? `write ${say} for each Version, by its name` : `write ${say}, or a map with one for each Version`) });
const text = z.string().min(1);
/** The Versions something is in: one name or a list; without it, all of them. */
const In = z.union([Id, z.array(Id).min(1)], { error: 'name the Version it is in, or a list of them' }).optional();

const NodeSchema = z
  .object({
    id: Id,
    /** This and what follows may be a map with one value for each Version, e.g. `{ before: 4, after: 2 }`. */
    label: versioned(text, 'a text').optional(),
    /** A smaller second line inside the box, e.g. "60 fps · 1 ms". */
    note: versioned(text, 'a text').optional(),
    /** What it is, by the name of an icon: `camera`, one of the project's own, or `tabler:<name>`. */
    icon: versioned(text, 'the name of an icon').optional(),
    /** Its colour by number, 1 to 5, which the Style decides. Nodes with icons that name none get them in turn. */
    tone: versioned(z.number().int().min(1).max(TONES), `a whole number from 1 to ${TONES}`).optional(),
    /** The lane the node sits in; when nodes have lanes, the graph is drawn in lanes. */
    lane: versioned(Id, 'the id of a lane').optional(),
    /** The Versions it is in, by name: one or a list; all of them by default. */
    in: In,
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
    label: versioned(text, 'a text').optional(),
    /** The Versions it is in, by name: one or a list; all of them by default. Both its nodes have to be in them. */
    in: In,
  })
  .strict();

/** The graph a diagram draws: given in `params` or as the Model the instance draws. */
export const GraphDataSchema = z
  .object({
    nodes: z.array(NodeSchema).min(1, 'a graph needs at least one node'),
    connections: z.array(ConnectionSchema).default([]),
    /** The lanes in order (rows left to right, columns top to bottom); by default, the nodes' lanes in the order they first appear. */
    lanes: z.array(LaneSchema).optional(),
    /** The names of its Versions, such as `[before, after]`, the one shown at the start first. A Cue on the instance goes to another: `{tree show after}`. */
    versions: z.array(Id).optional(),
  })
  .strict()
  .superRefine((graph, ctx) => {
    versionProblems(graph, (path, message) => ctx.addIssue({ code: 'custom', path, message }));
    const ids = new Set<string>();
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    graph.nodes.forEach((n, i) => {
      if (ids.has(n.id)) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'id'], message: `node id "${n.id}" is used twice${graph.versions === undefined ? '' : '; write a node once, and what changes about it as a map with a value for each Version'}` });
      ids.add(n.id);
    });
    const laned = graph.lanes !== undefined || graph.nodes.some((n) => n.lane !== undefined);
    if (laned) {
      const declared = graph.lanes?.map((l) => l.id);
      graph.nodes.forEach((n, i) => {
        if (n.lane === undefined) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'lane'], message: `node "${n.id}" has no lane; when the graph has lanes, give every node a "lane"` });
        else for (const lane of new Set(everyVersion<string>(n.lane))) if (declared !== undefined && !declared.includes(lane)) ctx.addIssue({ code: 'custom', path: ['nodes', i, 'lane'], message: `no lane "${lane}" (lanes: ${declared.join(', ')})` });
      });
      graph.lanes?.forEach((l, i) => {
        if (ids.has(l.id)) ctx.addIssue({ code: 'custom', path: ['lanes', i, 'id'], message: `lane id "${l.id}" is already used by a node or another lane` });
        ids.add(l.id);
      });
      if (graph.lanes === undefined) {
        for (const lane of lanesOf(graph)) {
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

type WrittenNode = z.input<typeof NodeSchema>;
interface AsWritten {
  nodes: readonly WrittenNode[];
  connections: readonly z.infer<typeof ConnectionSchema>[];
  lanes?: readonly z.infer<typeof LaneSchema>[] | undefined;
  versions?: readonly string[] | undefined;
}

/** What a node says that may differ between Versions. */
const FACES = ['label', 'note', 'icon', 'tone', 'lane'] as const;

/** The lanes that nodes name, in the order they first do. */
const lanesOf = (graph: AsWritten) => new Set(graph.nodes.flatMap(({ lane }) => (lane === undefined ? [] : everyVersion<string>(lane))));

const isIn = (thing: { in?: string | readonly string[] | undefined }, version: string) => thing.in === undefined || (typeof thing.in === 'string' ? thing.in === version : thing.in.includes(version));

/** What is wrong with the Versions of a graph, each problem with the field it is in. */
function versionProblems(graph: AsWritten, wrong: (path: (string | number)[], message: string) => void): void {
  const { versions, nodes, connections } = graph;
  const things = [...nodes.map((thing, i) => ({ thing, name: thing.id, path: ['nodes', i], fields: FACES as readonly string[] })), ...connections.map((thing, i) => ({ thing, name: connectionId(thing), path: ['connections', i], fields: ['label'] }))];
  const maps = things.flatMap(({ thing, name, path, fields }) => fields.flatMap((field) => {
    const value = (thing as Record<string, unknown>)[field] as Versioned<unknown>;
    return hasVersions(value) ? [{ thing, name, path: [...path, field], field, value }] : [];
  }));
  if (versions === undefined) {
    const using = maps[0]?.path ?? things.flatMap(({ thing, path }) => (thing.in === undefined ? [] : [[...path, 'in']]))[0];
    if (using !== undefined) wrong(using, `list the names of the graph's Versions first, the one shown at the start in front, e.g. versions: [${maps[0] === undefined ? 'before, after' : Object.keys(maps[0].value).join(', ')}]`);
    return;
  }
  const wrongList = listProblems(versions, wrong);
  const unknown = (version: string) => noSuchVersion(version, versions);
  let clear = !wrongList;
  const report: typeof wrong = (path, message) => {
    clear = false;
    wrong(path, message);
  };
  for (const { thing, path } of things) for (const version of [thing.in ?? []].flat()) if (!versions.includes(version)) report([...path, 'in'], unknown(version));
  for (const { thing, name, path, field, value } of maps) {
    const extra = Object.keys(value).filter((version) => !versions.includes(version));
    const lacking = versions.filter((version) => isIn(thing, version) && !Object.hasOwn(value, version));
    for (const version of extra) report(path, unknown(version));
    // A misspelt name is one mistake, not two.
    for (const version of lacking) if (!extra.some((other) => closest(other, versions) === version)) report(path, `the ${field} of "${name}" has no value for the Version "${version}"; give it one, or write a single ${field} for all`);
  }
  if (!clear) return;
  connections.forEach((c, i) => {
    for (const end of ['from', 'to'] as const) {
      const node = nodes.find((n) => n.id === c[end]);
      const without = node === undefined ? [] : versions.filter((version) => isIn(c, version) && !isIn(node, version));
      if (node === undefined || without.length === 0) continue;
      const both = versions.filter((version) => isIn(c, version) && isIn(node, version));
      report(['connections', i], `connection "${connectionId(c)}" is in the Version ${without.map((version) => `"${version}"`).join(' and ')}, but its node "${node.id}" is not; ${both.length > 0 ? `give the connection in: ${both.length === 1 ? both[0] : `[${both.join(', ')}]`}` : 'leave the connection out, or put both in the same Version'}`);
      return;
    }
  });
  for (const version of versions) if (!nodes.some((node) => isIn(node, version))) report(['versions'], `no node is in the Version "${version}"; put one in it, or take it off the list`);
  if (!clear) return;
  const drawn = versions.map((version) => JSON.stringify(asIn(graph, version)));
  drawn.forEach((one, i) => {
    const same = drawn.indexOf(one);
    if (same < i) wrong(['versions'], `the Versions "${versions[same]}" and "${versions[i]}" are the same, so going from one to the other shows nothing; say with "in" what is only in one of them, or give a node or connection a value for each`);
  });
}

/** What is wrong with the list of Versions itself; whether anything is. */
function listProblems(versions: readonly string[], wrong: (path: (string | number)[], message: string) => void): boolean {
  if (versions.length < 2) wrong(['versions'], 'name at least two Versions, such as [before, after], or leave the list out');
  const twice = versions.findIndex((version, i) => versions.indexOf(version) < i);
  if (twice >= 0) wrong(['versions', twice], `the Version "${versions[twice]}" is listed twice`);
  return versions.length < 2 || twice >= 0;
}

/** A graph as it is in one Version: one of everything. */
interface PlainNode {
  id: string;
  label?: string | undefined;
  note?: string | undefined;
  icon?: string | undefined;
  tone?: number | undefined;
  lane?: string | undefined;
  /** Its place among all nodes of the graph, whichever Version they are in. */
  order: number;
}
interface PlainConnection {
  id: string;
  from: string;
  to: string;
  label?: string | undefined;
}
interface PlainGraph {
  nodes: PlainNode[];
  connections: PlainConnection[];
  lanes?: { id: string; label?: string | undefined }[] | undefined;
}

/** The graph in one of its Versions, or as it is when it has none. */
function asIn(graph: AsWritten, version: string | undefined): PlainGraph {
  const own = <T>(value: Versioned<T> | undefined): T | undefined => (value === undefined ? undefined : valueIn(value, version));
  const present = (thing: { in?: string | readonly string[] | undefined }) => version === undefined || isIn(thing, version);
  const nodes = graph.nodes.map(({ id, label, note, icon, tone, lane, in: within }, order) => ({ id, in: within, label: own<string>(label), note: own<string>(note), icon: own<string>(icon), tone: own<number>(tone), lane: own<string>(lane), order })).filter(present).map(({ in: _in, ...node }) => node);
  const connections = graph.connections.filter(present).map((c) => ({ id: connectionId(c), from: c.from, to: c.to, label: own<string>(c.label) }));
  if (version === undefined) return { nodes, connections, lanes: graph.lanes?.map(({ id, label }) => ({ id, label })) };
  // A lane is there while a node stands in it, or if none ever does; its place among the others stays.
  const all = lanesOf(graph);
  const lanes = (graph.lanes ?? [...all].map((id) => ({ id, label: undefined }))).filter(({ id }) => !all.has(id) || nodes.some(({ lane }) => lane === id));
  return { nodes, connections, ...(lanes.length > 0 ? { lanes: lanes.map(({ id, label }) => ({ id, label })) } : {}) };
}

const Params = z
  .object({
    /** Layout direction: left to right (default) or top to bottom. */
    direction: z.enum(['right', 'down']).default('right'),
    /** The graph, when the instance draws no Model. */
    nodes: z.array(z.unknown()).optional(),
    connections: z.array(z.unknown()).optional(),
    lanes: z.array(z.unknown()).optional(),
    versions: z.array(z.unknown()).optional(),
  })
  .strict();

type GraphParams = z.infer<typeof Params>;

/** Actions each kind of element supports. */
export const GRAPH_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'show'],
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
  order: number;
  box: Box;
}
/** How a connection runs: as dagre bent it, or at right angles between lanes, along the flow or across it. */
type Course = 'free' | 'along' | 'across';
interface LaidOutConnection {
  id: string;
  from: string;
  to: string;
  label?: string | undefined;
  course: Course;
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
  const source = model !== undefined ? model : { nodes: params.nodes, connections: params.connections, ...(params.lanes !== undefined ? { lanes: params.lanes } : {}), ...(params.versions !== undefined ? { versions: params.versions } : {}) };
  const parsed = GraphDataSchema.safeParse(source);
  if (!parsed.success) {
    const where = model !== undefined ? 'Model' : 'params';
    throw new Error(parsed.error.issues.map((i) => `${where}${i.path.map((p) => `.${String(p)}`).join('')}: ${i.message}`).join('; '));
  }
  return parsed.data;
}

/** What a node is drawn with, however it is laid out. */
const facesOf = ({ id, label = id, note, icon, tone, order }: PlainNode) => ({ id, label, order, ...(note !== undefined ? { note } : {}), ...(icon !== undefined ? { icon } : {}), ...(tone !== undefined ? { tone } : {}) });

const connectionId = (c: { id?: string | undefined; from: string; to: string }) => c.id ?? `${c.from}-${c.to}`;

/** How much to scale a layout up on larger frames (e.g. 4K). */
const upscaleFor = (area: Box) => Math.max(1, Math.min(area.width / 1920, area.height / 918));

/** Font-size compensation so Styles with `size < 1` or `headingSize < 1` keep text readable. */
const headCompOf = (kit: Kit) => 1 / Math.min(1, kit.look.headingSize);
const bodyCompOf = (kit: Kit) => 1 / Math.min(1, kit.look.size);

/** Lay the graph out with dagre, at full size. */
function layout(data: PlainGraph, direction: 'right' | 'down', kit: Kit): Raw {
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
    g.setEdge(c.from, c.to, label, c.id);
  }
  dagre.layout(g);

  return data.nodes.some((n) => n.lane !== undefined) ? laneLayout(data, direction, g, kit) : dagreLayout(data, g);
}

type Raw = Omit<Layout, 'scale'>;
type DagreGraph = InstanceType<typeof dagre.graphlib.Graph>;

/** Positions as dagre gave them. */
function dagreLayout(data: PlainGraph, g: DagreGraph): Raw {
  const raw = data.nodes.map((n) => {
    const { x, y, width, height } = g.node(n.id) as { x: number; y: number; width: number; height: number };
    return { ...facesOf(n), box: { x: x - width / 2, y: y - height / 2, width, height } };
  });
  const rawConnections = data.connections.map((c) => {
    const edge = g.edge({ v: c.from, w: c.to, name: c.id }) as { points: { x: number; y: number }[]; x?: number; y?: number };
    return {
      ...c,
      course: 'free' as const,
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
function laneLayout(data: PlainGraph, direction: 'right' | 'down', g: DagreGraph, kit: Kit): Raw {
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
    const course = toStart > fromEnd ? ('along' as const) : ('across' as const);
    if (course === 'along') {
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
      ...c,
      course,
      points,
      ...(c.label !== undefined ? { labelAt: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number] } : {}),
    };
  });
  return { lanes: bands, nodes, connections };
}

/** The upper left corner of a layout, and its size. */
function extentOf({ lanes, nodes, connections }: Raw): Box {
  const xs = [...[...nodes, ...lanes].flatMap((n) => [n.box.x, n.box.x + n.box.width]), ...connections.flatMap((c) => c.points.map((p) => p[0]))];
  const ys = [...[...nodes, ...lanes].flatMap((n) => [n.box.y, n.box.y + n.box.height]), ...connections.flatMap((c) => c.points.map((p) => p[1]))];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Scale layouts (up to `up` on larger frames), all as much as the one that needs it most, and centre each in `area`. */
function fit(all: readonly Raw[], area: Box, up: number): Layout[] {
  const margin = MARGIN * up;
  const extents = all.map(extentOf);
  const scale = Math.min(...extents.map(({ width, height }) => Math.min(up, (area.width - 2 * margin) / Math.max(width, 1), (area.height - 2 * margin) / Math.max(height, 1))));
  return all.map(({ lanes, nodes: raw, connections: rawConnections }, i) => {
    const { x: x0, y: y0, width: w, height: h } = extents[i]!;
    const ox = area.x + (area.width - w * scale) / 2;
    const oy = area.y + (area.height - h * scale) / 2;
    const px = (x: number) => ox + (x - x0) * scale;
    const py = (y: number) => oy + (y - y0) * scale;
    const place = (b: Box): Box => ({ x: px(b.x), y: py(b.y), width: b.width * scale, height: b.height * scale });
    return {
      scale,
      lanes: lanes.map((l) => ({ ...l, box: place(l.box) })),
      nodes: raw.map((n) => ({ ...n, box: place(n.box) })),
      connections: rawConnections.map((c) => ({
        ...c,
        points: c.points.map(([x, y]) => [px(x), py(y)] as [number, number]),
        ...(c.labelAt !== undefined ? { labelAt: [px(c.labelAt[0]), py(c.labelAt[1])] as [number, number] } : {}),
      })),
    };
  });
}

/** A graph as an instance draws it, in each of its Versions (one without a name when it has none). Read once: it does not change with time. */
interface Read {
  names: readonly string[];
  versions: readonly PlainGraph[];
  /** With icons and without lanes, nodes are drawn as emblems instead of boxes. One Version with an icon is enough, or the diagram would change its nature on the way. */
  illustrated: boolean;
}
const reads = new WeakMap<object, Read>();
function readGraph(params: GraphParams, model: unknown): Read {
  let read = reads.get(params);
  if (read === undefined) {
    const data = graphData(params, model);
    const versions = (data.versions ?? [undefined]).map((name) => asIn(data, name));
    const nodes = versions.flatMap((version) => version.nodes);
    reads.set(params, (read = { names: data.versions ?? [], versions, illustrated: nodes.some((n) => n.icon !== undefined) && nodes.every((n) => n.lane === undefined) }));
  }
  return read;
}

/** Layouts per kit, params object and area, one for each Version: they do not change with time, so frames reuse them. */
const layouts = new WeakMap<Kit, WeakMap<object, Map<string, Layout[]>>>();
function cachedLayouts(params: GraphParams, { versions }: Read, area: Box, kit: Kit): Layout[] {
  const key = `${area.x} ${area.y} ${area.width} ${area.height}`;
  let byParams = layouts.get(kit);
  if (byParams === undefined) layouts.set(kit, (byParams = new WeakMap()));
  let byArea = byParams.get(params);
  if (byArea === undefined) byParams.set(params, (byArea = new Map()));
  let result = byArea.get(key);
  if (result === undefined) byArea.set(key, (result = fit(versions.map((version) => layout(version, params.direction, kit)), area, upscaleFor(area))));
  return result;
}

/** Seconds a `show` takes where its Cue does not say: longer than for a value, as it goes in three steps. */
const SHOW_LENGTH = 1.8;

/** The instance as what a `show` changes: a diagram is in one Version as a whole. */
const changing = (id: string, { names }: Read): Changing => ({ id, versions: names, grows: false, takes: SHOW_LENGTH });

function momentOf(context: Pick<DrawContext<GraphParams>, 'id' | 'cues' | 'time'>, read: Read): Moment {
  const { from, to, passed, during } = changeAt(context, changing(context.id, read));
  const place = (version: string | undefined) => Math.max(0, read.names.indexOf(version ?? ''));
  return { from: place(from), to: place(to), passed: from === to ? 1 : passed, during };
}

const idsIn = ({ nodes, connections, lanes }: Pick<PlainGraph, 'nodes' | 'connections'> & { lanes?: readonly { id: string }[] | undefined }) => [...(lanes ?? []), ...nodes, ...connections].map(({ id }) => id);

/** The part of a line outside a box it starts in: where an arrow meets a node whose sides have moved. */
function outOf(points: readonly Point[], box: Box): Point[] {
  const [left, top, right, bottom] = [box.x, box.y, box.x + box.width, box.y + box.height];
  const inside = ([x, y]: Point) => x > left + 0.01 && x < right - 0.01 && y > top + 0.01 && y < bottom - 0.01;
  const first = points.findIndex((p) => !inside(p));
  if (first <= 0) return [...points];
  const [[x0, y0], [x1, y1]] = [points[first - 1]!, points[first]!];
  const until = (from: number, to: number, low: number, high: number) => (to > high ? (high - from) / (to - from) : to < low ? (low - from) / (to - from) : 1);
  return [pointBetween([x0, y0], [x1, y1], Math.min(until(x0, x1, left, right), until(y0, y1, top, bottom))), ...points.slice(first)];
}

/** Draws a graph of boxes, with or without lanes. */
class Boxes {
  private readonly kit: Kit;
  private readonly way: Underway<Layout>;
  /** How far the diagram as a whole goes. */
  private readonly whole: Point;
  /** Tokens travel on top of the nodes they leave and reach. */
  private readonly tokens: DisplayNode[] = [];

  constructor(
    private readonly context: DrawContext<GraphParams>,
    layouts: readonly Layout[],
    moment: Moment,
  ) {
    this.kit = kitOf(context);
    this.way = underway(
      layouts,
      moment,
      {
        places: ({ nodes }) => new Map(nodes.map(({ id, box }) => [id, [box.x + box.width / 2, box.y + box.height / 2]])),
        ids: idsIn,
        side: Math.max(context.area.width, context.area.height),
      },
      (id, time) => context.state(id, time).opacity > 0.5,
    );
    const { from, to } = this.way;
    this.whole = drift(from.nodes.flatMap(({ id, box: a }): Point[] => {
      const b = to.nodes.find((n) => n.id === id)?.box;
      return b === undefined ? [] : [[b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2]];
    }));
  }

  draw(): DisplayNode {
    const { way } = this;
    return {
      kind: 'group',
      children: [
        // Lanes are bands behind everything else, labelled at their start.
        ...allOf(way, ({ lanes }) => lanes, (lane) => this.group(lane.id, atRest(this.lane(lane), way)), (a, b) => this.moving(a.id, onTheWay(this.lane(a), this.lane(b), way.glide))),
        ...allOf(way, ({ connections }) => connections, (c, layout) => this.group(c.id, atRest(quietly(this.connection(this.carry(c, layout)), seenOf(way, layout)), way)), (a, b) => this.staying(a, b)),
        ...allOf(way, ({ nodes }) => nodes, (n) => this.lone(n), (a, b) => this.moving(b.id, onTheWay(this.node(a), this.node(b), way.glide, this.apart(b.id)), this.boxNow(b.id))),
        ...this.tokens,
      ],
    };
  }

  /** An element. A pulse swells one that has a `box`, a node, about its centre. */
  private group(id: string, children: DisplayNode[], box?: Box): DisplayNode {
    const { pulse } = this.context.state(id);
    const only = children[0]!;
    if (this.way.versions.length === 1 && children.length === 1 && only.kind === 'line') return { ...only, id };
    if (box === undefined || pulse <= 0) return { kind: 'group', id, children };
    const grow = 1 + PULSE * pulse;
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    return { kind: 'group', id, transform: { x: cx - grow * cx, y: cy - grow * cy, scale: grow }, children };
  }

  /** A node that is in one of the Versions alone, or that rests. */
  private lone(node: LaidOutNode): DisplayNode {
    const box = this.boxNow(node.id) ?? node.box;
    return this.group(node.id, atRest(this.node({ ...node, box }), this.way), box);
  }

  /** An element on its way. */
  private moving(id: string, { children, place }: Pick<Group, 'children' | 'place'>, box?: Box): DisplayNode {
    return { ...(this.group(id, children, box) as Group), ...(place !== undefined ? { place } : {}) };
  }

  /** The box of a node at this moment, if one of the two Versions has it. */
  private boxNow(id: string): Box | undefined {
    const [a, b] = [this.way.from, this.way.to].map(({ nodes }) => nodes.find((n) => n.id === id)?.box);
    if (b !== undefined && this.way.settled) return b;
    if (a === undefined || b === undefined) {
      // What only one of them has goes along with the whole.
      const [box, gone] = [b ?? a, this.way.settled ? 1 : this.way.glide - (b === undefined ? 0 : 1)];
      return box && { ...box, x: box.x + this.whole[0] * gone, y: box.y + this.whole[1] * gone };
    }
    const [[x, y], [width, height]] = [pointBetween([a.x, a.y], [b.x, b.y], this.way.glide), pointBetween([a.width, a.height], [b.width, b.height], this.way.glide)];
    return { x, y, width, height };
  }

  /** How far a node that stays is from where each Version draws it. */
  private apart(id: string): { from: Point; to: Point } {
    const centre = ({ x, y, width, height }: Box): Point => [x + width / 2, y + height / 2];
    const now = centre(this.boxNow(id)!);
    const [from, to] = [this.way.from, this.way.to].map(({ nodes }): Point => {
      const [x, y] = centre(nodes.find((n) => n.id === id)!.box);
      return [now[0] - x, now[1] - y];
    });
    return { from: from!, to: to! };
  }

  /** A connection of one Version, its ends kept at its nodes wherever they are now. */
  private carry(c: LaidOutConnection, layout: Layout): LaidOutConnection {
    if (this.way.settled && layout === this.way.to) return c;
    const moved = (id: string, [x, y]: Point): Point => {
      const home = layout.nodes.find((n) => n.id === id)!.box;
      // A node of a third Version is not on its way.
      const now = this.boxNow(id) ?? home;
      return [now.x + ((x - home.x) / home.width) * now.width - x, now.y + ((y - home.y) / home.height) * now.height - y];
    };
    const [start, end] = [moved(c.from, c.points[0]!), moved(c.to, c.points.at(-1)!)];
    const [dx, dy] = pointBetween(start, end, 0.5);
    const right = this.context.params.direction !== 'down';
    const points = c.course === 'free' ? carried(c.points, start, end) : carriedSquare(c.points, start, end, (c.course === 'along') === right);
    return { ...c, points, ...(c.labelAt !== undefined ? { labelAt: [c.labelAt[0] + dx, c.labelAt[1] + dy] } : {}) };
  }

  /** A connection that stays: it bends from one way to the other, or is drawn anew where it now runs another way altogether. */
  private staying(a: LaidOutConnection, b: LaidOutConnection): DisplayNode {
    let [from, to] = [this.carry(a, this.way.from), this.carry(b, this.way.to)];
    if (a.course === b.course) {
      const [way, goal] = evened(from.points, to.points);
      let points = way.map((p, i) => pointBetween(p, goal[i]!, this.way.glide));
      if (a.course === 'free' && a.from !== a.to) points = outOf(outOf(points, this.boxNow(a.from)!).reverse(), this.boxNow(a.to)!).reverse();
      [from, to] = [{ ...from, points }, { ...to, points }];
    }
    return this.moving(b.id, onTheWay(this.connection(from, false), this.connection(to), this.way.glide));
  }

  private lane({ id, label, box: { x, y, width, height } }: LaidOutLane): Piece[] {
    const { context: { theme, state, params }, kit, way: { to: { scale } } } = this;
    const { highlight, pulse } = state(id);
    const emphasis = Math.max(highlight, pulse);
    const font = LANE_FONT * headCompOf(kit) * scale;
    const at = params.direction === 'down' ? ({ x: x + width / 2, y: y + LANE_PAD * scale + font * 0.9 } as const) : { x: x + LANE_PAD * scale, y: y + height / 2 + font * 0.35 };
    return [
      { slot: 'band', look: '', node: { kind: 'rect', x, y, width, height, radius: 12 * scale, fill: mixColour(theme.surface, theme.background, 0.5), stroke: mixColour(mixColour(theme.ink, theme.surface, 0.6), theme.accent, emphasis), strokeWidth: (2 + 3 * emphasis) * scale } },
      { slot: 'label', look: '', node: { kind: 'text', ...at, lines: [label], fontSize: font, fontWeight: 600, ...(params.direction === 'down' ? { align: 'middle' as const } : {}), fill: mixColour(theme.ink, theme.surface, 0.3), room: kit.width(label, font, 600) } },
    ];
  }

  private connection({ id, label, labelAt, course, points }: LaidOutConnection, token = true): Piece[] {
    const { context: { theme, state }, kit, way: { to: { scale } } } = this;
    const s = state(id);
    const emphasis = Math.max(s.highlight, s.pulse);
    if (token && s.flow !== undefined) {
      const [cx, cy] = pointAlong(points, s.flow);
      const [before, after] = [this.way.from, this.way.to].map(({ connections }) => connections.some((c) => c.id === id));
      const there = after ? (before || this.way.settled ? 1 : this.way.coming) : before ? this.way.leaving : 0;
      if (there > 0) this.tokens.push({ kind: 'ellipse', role: 'flow-token', cx, cy, rx: TOKEN * scale, ry: TOKEN * scale, fill: theme.accent, opacity: seenOpacity(s) * there });
    }
    const line: Piece = { slot: 'line', look: '', ...(course === 'free' ? {} : { route: course }), node: { kind: 'line', points, arrow: 'end', stroke: mixColour(theme.ink, theme.accent, emphasis), strokeWidth: (4 + 4 * emphasis) * scale } };
    if (label === undefined || labelAt === undefined) return [line];
    // The label sits on its own arrow, on a patch of background that interrupts the line.
    const font = LABEL_FONT * bodyCompOf(kit) * scale;
    const labelW = kit.width(label, font);
    const w = labelW + 2 * LABEL_PAD * scale;
    const h = font * 1.5;
    const [lx, ly] = labelAt;
    return [
      line,
      { slot: 'patch', look: '', node: { kind: 'rect', x: lx - w / 2, y: ly - h / 2, width: w, height: h, radius: h / 2, fill: theme.background } },
      { slot: 'label', look: label, node: { kind: 'text', x: lx, y: ly + font * 0.35, lines: [label], fontSize: font, align: 'middle', fill: mixColour(theme.ink, theme.accent, emphasis), room: labelW } },
    ];
  }

  private node({ id, label, note, icon: name, tone, order, box: { x, y, width, height } }: LaidOutNode): Piece[] {
    const { context, kit, way: { to: { scale } } } = this;
    const { theme, state } = context;
    const { highlight } = state(id);
    const font = FONT * headCompOf(kit) * scale;
    const noteFont = NOTE_FONT * bodyCompOf(kit) * scale;
    const [cx, cy] = [x + width / 2, y + height / 2];
    // Text goes in what an icon leaves free of the box, and reads on the colour of its tone.
    const icon = name === undefined ? 0 : ICON * scale;
    const tx = name === undefined ? cx : cx + (icon + ICON_GAP * scale) / 2;
    const on = tone === undefined ? {} : { on: tone };
    const own = tone ?? (order % TONES) + 1;
    const said = `${tone ?? ''} `;
    return [
      { slot: 'box', look: String(tone ?? ''), node: { kind: 'rect', x, y, width, height, radius: 16 * scale, fill: theme.surface, stroke: mixColour(theme.ink, theme.accent, highlight), strokeWidth: (4 + 4 * highlight) * scale, highlight, ...(tone !== undefined ? { tone } : {}) } },
      ...(name === undefined ? [] : [{ slot: 'icon', look: `${own} ${name}`, node: { kind: 'emblem', cx: x + PAD_X * 0.7 * scale + icon / 2, cy: cy - (kit.material.foot ?? 0) * icon * 0.3, size: icon, icon: name, tone: own, since: sinceAppeared(context, id) } } satisfies Piece]),
      { slot: 'label', look: said + label, node: { kind: 'text', x: tx, y: note === undefined ? y + height / 2 + font * 0.35 : y + height * 0.43, lines: [label], fontSize: font, fontWeight: 600, align: 'middle', fill: theme.ink, room: kit.width(label, font, 600), ...on } },
      ...(note === undefined ? [] : [{ slot: 'note', look: said + note, node: { kind: 'text', x: tx, y: y + height * 0.43 + 42 * scale, lines: [note], fontSize: noteFont, align: 'middle', fill: mixColour(theme.ink, theme.surface, 0.25), room: kit.width(note, noteFont), ...on } } satisfies Piece]),
    ];
  }
}

/** Cues at a node, connection or lane that the Version shown at that moment does not have. */
function absentees(beats: readonly CheckedBeat[], id: string, { names, versions }: Read): CheckFinding[] {
  const shows = beats.flatMap(({ cues }) => cues.filter(({ action }) => action === 'show')).sort((a, b) => a.time - b.time || a.order - b.order);
  const present = versions.map((version) => new Set(idsIn(version)));
  return beats.flatMap((beat) =>
    (beat.targeted ?? []).flatMap((cue): CheckFinding[] => {
      const element = cue.key.slice(id.length + 1);
      if (element === '') return [];
      // On the word of a `show`, the Version it goes to counts.
      const shown = shows.findLast(({ time }) => time <= cue.time + 1e-6)?.args[0] ?? names[0]!;
      if (present[names.indexOf(shown)]!.has(element)) return [];
      const others = names.filter((_, i) => present[i]!.has(element));
      return [{ beat: beat.id, problem: `{${[element, cue.action, ...cue.args].join(' ')}} points at "${element}", which is not in the Version "${shown}" shown then (only in ${others.join(', ')}); move the Cue to where that is shown, or go there first with {${id} show ${others[0]}}, which brings "${element}" with it` }];
    }),
  );
}

/** A `show` that takes away the one element a `dim` left clear, so that all that is shown lies in the shade. */
function shaded(beats: readonly CheckedBeat[], at: (time: number) => Pick<DrawContext<GraphParams>, 'state'>, id: string, { names, versions }: Read): CheckFinding[] {
  return beats.flatMap((beat) =>
    (beat.targeted ?? []).flatMap((cue): CheckFinding[] => {
      const shown = versions[names.indexOf(cue.args[0]!)];
      if (cue.action !== 'show' || shown === undefined) return [];
      const { state } = at(beat.settled);
      if (!idsIn(shown).every((element) => state(element).dim > 0.5)) return [];
      return [{ beat: beat.id, advice: `after ${writtenCue(cue)} everything shown is still dimmed, because what was kept clear is gone; put {${id} dim} before it, which brings all of it back` }];
    }),
  );
}

/**
 * A graph diagram: nodes and connections, from params or a Model, laid out with dagre,
 * or in lanes when its nodes name one (each lane a labelled band, in order). Nodes with an
 * `icon` are drawn as emblems that fill the area; in lanes, their box gets the icon.
 * Elements: each lane id, each node id, and each connection id ("from-to" unless given).
 * It may have Versions, which `show` moves between (ADR 0016): each is laid out by itself, all at one scale.
 */
export const graph = defineComponent<GraphParams>({
  type: 'graph',
  params: Params,
  actions: GRAPH_ACTIONS.instance,
  elements({ params, model }): ElementDecl[] {
    const data = graphData(params, model);
    const lanes = data.lanes?.map((l) => l.id) ?? [...lanesOf(data)];
    return [
      ...lanes.map((id) => ({ id, actions: GRAPH_ACTIONS.lane })),
      ...data.nodes.map((n) => ({ id: n.id, actions: GRAPH_ACTIONS.node })),
      ...data.connections.map((c) => ({ id: connectionId(c), actions: GRAPH_ACTIONS.connection })),
    ];
  },
  icons: ({ params, model }) => graphData(params, model).nodes.flatMap((n) => (n.icon === undefined ? [] : everyVersion<string>(n.icon))),
  checkCue: ({ element, action, args, params, model }) => changeProblem({ element, action, args }, [changing('the diagram', readGraph(params, model))], { show: 'list them, e.g. versions: [before, after], and say with "in" which ones a node or connection is in', reveal: '' }),
  cueLength: (cue) => changeLength(cue, SHOW_LENGTH),
  brings({ action, args, params, model, earlier }) {
    if (action !== 'show') return [];
    const { names, versions } = readGraph(params, model);
    const [from, to] = [earlier.findLast((cue) => cue.action === 'show')?.args[0], args[0]].map((name) => versions[Math.max(0, names.indexOf(name ?? ''))]!);
    const before = new Set(idsIn(from!));
    return idsIn(to!).filter((id) => !before.has(id));
  },
  check({ params, model, beats, at }) {
    const read = readGraph(params, model);
    if (read.names.length === 0) return [];
    const { id } = at(0);
    return [...changeFindings({ beats, at }, [changing(id, read)]), ...absentees(beats, id, read), ...shaded(beats, at, id, read)];
  },
  draw(context) {
    const { params, model, area } = context;
    const read = readGraph(params, model);
    const moment = momentOf(context, read);
    if (!read.illustrated) return new Boxes(context, cachedLayouts(params, read, area, kitOf(context)), moment).draw();
    const graphs = read.versions.map(({ nodes, connections }) => ({ nodes: nodes.map((n) => ({ ...facesOf(n), tone: n.tone ?? (n.order % TONES) + 1 })), connections }));
    return drawIllustrated(context, graphs, moment, params.direction, params);
  },
});
