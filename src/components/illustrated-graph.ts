/**
 * A graph whose nodes have icons, drawn large: emblems joined by links. Its layout grows until it
 * fills its area in both directions, so nothing is ever placed or sized by hand.
 */
import dagre from '@dagrejs/dagre';
import type { Box, DisplayNode, Text } from '../display/list.ts';
import { lengthOf, piece, river, smooth } from '../styles/shapes.ts';
import { course } from '../styles/materials/material.ts';
import { kitOf, type Kit } from '../styles/style.ts';
import { LINE_GAP } from '../styles/materials/transit.ts';
import { sinceAppeared, type DrawContext } from './component.ts';
import { allOf, atRest, carried, drift, onTheWay, pointBetween, quietly, seenOf, underway, type Moment, type Piece } from './passage.ts';

type Point = [number, number];

export interface IllustratedNode {
  id: string;
  label: string;
  note?: string | undefined;
  icon?: string | undefined;
  tone: number;
}
export interface IllustratedConnection {
  id: string;
  from: string;
  to: string;
  label?: string | undefined;
}
export interface IllustratedGraph {
  nodes: readonly IllustratedNode[];
  connections: readonly IllustratedConnection[];
}
type Direction = 'right' | 'down';

// Sizes at scale 1.
const EMBLEM = 190;
const LABEL = 52;
const NOTE = 34;
const LINK_LABEL = 34;
/** Smaller, a label is hard to read on a phone. */
const SMALLEST_LABEL = 28;
/** Between an emblem and a label beside it. */
const BESIDE = 26;
/** The least room for a link, and the most it is given. */
const GAP = { least: 84, most: 330 };
/** Left free at the edges of the area: along the flow, and across it. */
const MARGIN = { along: 115, across: 40 };
/** Above everything, for links that go back. */
const BACK = 70;
/** The most a drawing is enlarged; beyond, a graph of two nodes would look like a mistake. */
const LARGEST = 1.5;

/** Where a node is, and how much larger than the others it is drawn. */
interface PlacedNode {
  /** The centre of its emblem. */
  at: Point;
  grow: number;
}
interface PlacedLink {
  stops: Point[];
  over?: number;
  routes: { slot: number; tone: number }[];
  /** The middle of its label. */
  label?: Point;
}
interface Placed {
  scale: number;
  nodes: Map<string, PlacedNode>;
  links: Map<string, PlacedLink>;
  /** In a Style that draws a network: its lines, by the slots they have at each node. */
  slots: number;
  calls: Map<string, number[]>;
}

const upscaleFor = (area: Box) => Math.max(1, Math.min(area.width / 1920, area.height / 918));
const headScaleOf = (kit: Kit) => Math.min(1, kit.look.headingSize);
const bodyScaleOf = (kit: Kit) => Math.min(1, kit.look.size);
const nodeLabelFont = (scale: number, kit: Kit, up: number) => Math.max((25 * up) / headScaleOf(kit), (LABEL * scale) / headScaleOf(kit));
const nodeNoteFont = (scale: number, kit: Kit, up: number) => Math.max((25 * up) / bodyScaleOf(kit), (NOTE * scale) / bodyScaleOf(kit));
const linkLabelFont = (scale: number, kit: Kit, up: number) => Math.max((SMALLEST_LABEL * up) / bodyScaleOf(kit), (LINK_LABEL * scale) / bodyScaleOf(kit));
const noteOffset = (labelFont: number, noteFont: number, kit: Kit) => {
  const labelDressed = labelFont * kit.look.headingSize;
  const noteDressed = noteFont * kit.look.size;
  return Math.max(noteDressed * 1.22, labelDressed * 0.25 + noteDressed * 0.85);
};

/** Room a node takes in actual pixels at `scale`: along the flow and across it. Running down, labels stand beside emblems, out of the way of links. */
function roomOf(node: IllustratedNode, kit: Kit, direction: Direction, scale: number, up: number): { along: number; across: number } {
  const lFont = nodeLabelFont(scale, kit, up);
  const nFont = nodeNoteFont(scale, kit, up);
  const lDressed = lFont * kit.look.headingSize;
  const nDressed = nFont * kit.look.size;
  const words = Math.max(kit.width(node.label, lFont, 600), node.note === undefined ? 0 : kit.width(node.note, nFont));
  if (direction === 'down') return { along: Math.max(EMBLEM * 1.12 * scale, lDressed + (node.note === undefined ? 0 : noteOffset(lFont, nFont, kit))), across: EMBLEM * scale + BESIDE * scale + words };
  return {
    along: Math.max(EMBLEM * 1.12 * scale, words),
    across: EMBLEM * 1.08 * scale + lDressed * 1.1 + (node.note === undefined ? 0 : noteOffset(lFont, nFont, kit) + nDressed * 0.2),
  };
}

/**
 * Ranks and order come from dagre. The scale is the largest at which everything fits, and what room
 * is then left goes between the nodes. Works along the flow and across it, and turns that at the end.
 * `limits` keep the scale, and how much larger a node is drawn, to what another Version has room for.
 */
function place({ nodes, connections }: IllustratedGraph, kit: Kit, area: Box, direction: Direction, limits: { scale?: number; grow?: ReadonlyMap<string, number> } = {}): Placed {
  const down = direction === 'down';
  const up = upscaleFor(area);
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 100 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes) g.setNode(node.id, { width: 100, height: 100 });
  for (const { id, from, to } of connections) g.setEdge(from, to, {}, id);
  dagre.layout(g);

  const ranks = [...new Set(nodes.map(({ id }) => Math.round(g.node(id).x as number)))].sort((a, b) => a - b);
  const rankOf = new Map(nodes.map(({ id }) => [id, ranks.indexOf(Math.round(g.node(id).x as number))]));
  const inRank = (rank: number) => nodes.filter(({ id }) => rankOf.get(id) === rank);
  const isBack = ({ from, to }: IllustratedConnection) => rankOf.get(to)! <= rankOf.get(from)!;
  // A link past a rank goes through it beside its nodes, where dagre left room for it.
  const passes = connections.flatMap((c) => {
    if (isBack(c)) return [];
    const { points } = g.edge({ v: c.from, w: c.to, name: c.id }) as { points: { x: number; y: number }[] };
    return ranks.slice(rankOf.get(c.from)! + 1, rankOf.get(c.to)!).map((x, i) => ({ id: c.id, rank: rankOf.get(c.from)! + 1 + i, across: points.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best)).y }));
  });

  const measure = (s: number) => {
    const rooms = new Map(nodes.map((node) => [node.id, roomOf(node, kit, direction, s, up)]));
    const deep = ranks.map((_, rank) => Math.max(...inRank(rank).map(({ id }) => rooms.get(id)!.along)));
    const thick = Math.max(...nodes.map(({ id }) => rooms.get(id)!.across));
    const most = Math.max(...ranks.map((_, rank) => inRank(rank).length + passes.filter((p) => p.rank === rank).length * 0.5));
    const llFont = linkLabelFont(s, kit, up);
    const words = Math.max(0, ...connections.map(({ label }) => (label === undefined ? 0 : kit.width(label, llFont))));
    const gap = Math.max(GAP.least * s, words === 0 ? 0 : down ? llFont * kit.look.size * 3.4 : words + 48 * s);
    const over = connections.some(isBack) ? (down ? Math.max(BACK * up, words) : BACK * up) : 0;
    const [length, breadth] = down
      ? [area.height - 2 * MARGIN.across * up, area.width - 2 * MARGIN.along * up - over]
      : [area.width - 2 * MARGIN.along * up, area.height - 2 * MARGIN.across * up - over];
    const allDeep = deep.reduce((a, b) => a + b, 0);
    const fits = allDeep + gap * (ranks.length - 1) <= length && thick * most + 26 * s * (most - 1) <= breadth;
    return { rooms, deep, thick, most, words, gap, over, length, breadth, allDeep, fits };
  };

  let lo = 0.15 * up;
  let hi = LARGEST * up;
  if (measure(hi).fits) {
    lo = hi;
  } else {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (measure(mid).fits) lo = mid;
      else hi = mid;
    }
  }
  const scale = Math.min(lo, limits.scale ?? Infinity);
  const { rooms, deep, thick, most, words, gap, over, length, breadth, allDeep } = measure(scale);

  // Along the flow.
  const between = ranks.length > 1 ? Math.min(Math.max(0, (length - allDeep) / (ranks.length - 1)), Math.max(GAP.most * up, gap)) : 0;
  const total = allDeep + between * (ranks.length - 1);
  let at = (down ? area.y + area.height / 2 : area.x + area.width / 2) - total / 2;
  const along = deep.map((depth) => {
    const middle = at + depth / 2;
    at += depth + between;
    return middle;
  });

  // Across it.
  const ys = [...nodes.map(({ id }) => g.node(id).y as number), ...passes.map((p) => p.across)];
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  const spread = high === low ? 0 : Math.min(Math.max(0, breadth - thick), thick * Math.max(1, most - 1) * 1.45);
  const middle = (down ? area.x + area.width / 2 : area.y + area.height / 2) + over / 2;
  // From the middle of a node to that of its emblem, which has its label below it, or to its right.
  const toEmblem = (id: string) => (down ? -rooms.get(id)!.across / 2 + (EMBLEM * scale) / 2 : -thick / 2 + EMBLEM * 0.54 * scale);
  const shift = down ? Math.min(...nodes.map(({ id }) => toEmblem(id))) : toEmblem(nodes[0]!.id);
  const across = (y: number) => middle + shift + (high === low ? 0 : ((y - low) / (high - low) - 0.5) * spread);

  const turn = (a: number, b: number): Point => (down ? [b, a] : [a, b]);
  // What stands alone in its rank is where everything passes: it is drawn larger, as far as its gaps and the labels in them allow.
  const free = Math.max(0, Math.min(between * 0.45, words === 0 ? Infinity : between - words - 24 * scale));
  const growOf = (id: string) => (!down && most > 1 && inRank(rankOf.get(id)!).length === 1 && !passes.some((p) => p.rank === rankOf.get(id)) ? Math.min(1.42, 1 + free / (scale * EMBLEM), limits.grow?.get(id) ?? Infinity) : 1);
  const placedNodes = new Map(nodes.map(({ id }) => [id, { at: turn(along[rankOf.get(id)!]!, across(g.node(id).y as number)), grow: growOf(id) }]));

  const { routes, calls, slots } = kit.material.network === true ? network(nodes, connections, placedNodes, down) : { routes: new Map<string, { slot: number; tone: number }[]>(), calls: new Map<string, number[]>(), slots: 1 };

  const { reach, foot = 0 } = kit.material;
  const E = EMBLEM * scale;
  const links = new Map(
    connections.map((c): [string, PlacedLink] => {
      const [a, b] = [placedNodes.get(c.from)!, placedNodes.get(c.to)!];
      const [i, j] = down ? ([1, 0] as const) : ([0, 1] as const);
      const own = routes.get(c.id) ?? [];
      const network = kit.material.network === true;
      if (isBack(c)) {
        // Up from the one, over everything between, and down to the other.
        const off = network ? E * 0.36 + 6 : E * (reach + 0.04) + 10;
        const highest = Math.min(...[...placedNodes.values()].map((n) => n.at[j] - E * n.grow * 0.6));
        const start = turn(a.at[i], a.at[j] - off * a.grow);
        return [c.id, { stops: [start, turn(b.at[i], b.at[j] - off * b.grow)], over: highest - Math.max(34 * scale, down ? words + 24 * up - E * 0.5 : 0), routes: own.slice(0, 1).map((r) => ({ ...r, slot: (slots - 1) / 2 })) }];
      }
      const clear = (n: PlacedNode) => (network ? 0 : E * n.grow * reach + (foot > 0 && !down ? 4 : 10));
      const below = down ? 0 : foot * E;
      const start = turn(a.at[i] + clear(a), a.at[j] + below);
      const end = turn(b.at[i] - clear(b), b.at[j] + below);
      const via = passes
        .filter((p) => p.id === c.id)
        .flatMap((p) => {
          const half = deep[p.rank]! / 2;
          return [turn(along[p.rank]! - half, across(p.across)), turn(along[p.rank]! + half, across(p.across))];
        });
      return [c.id, { stops: [start, ...via, end], routes: own }];
    }),
  );
  // dagre spaces ranks and rows evenly, but links that go around take room on one side only.
  const ends = [...nodes.map((node) => boxOf(node, placedNodes.get(node.id)!, scale, kit, direction, up)), ...[...links.values()].map(({ stops, over: line }) => around([...stops, ...(line === undefined ? [] : [turn(stops[0]![down ? 1 : 0], line)])]))];
  const side = down ? ([0, 2, area.x + area.width / 2] as const) : ([1, 3, area.y + area.height / 2] as const);
  const shiftBy = Math.round(side[2] - (Math.min(...ends.map((box) => box[side[0]])) + Math.max(...ends.map((box) => box[side[1]]))) / 2);
  const moved = ([x, y]: Point): Point => (down ? [x + shiftBy, y] : [x, y + shiftBy]);
  for (const node of placedNodes.values()) node.at = moved(node.at);
  for (const link of links.values()) {
    link.stops = link.stops.map(moved);
    if (link.over !== undefined) link.over += shiftBy;
  }
  const placed: Placed = { scale, nodes: placedNodes, links, slots, calls };
  placeLabels({ nodes, connections }, placed, kit, area, direction, up);
  return placed;
}

type Edges = [left: number, top: number, right: number, bottom: number];
const around = (points: readonly Point[]): Edges => [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
const shared = (a: Edges, b: Edges) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** All a node covers: its emblem and its words. */
function boxOf(node: IllustratedNode, { at: [x, y], grow }: PlacedNode, scale: number, kit: Kit, direction: Direction, up: number): Edges {
  const { across, along } = roomOf(node, kit, direction, scale, up);
  const half = (EMBLEM * scale * grow) / 2;
  if (direction === 'down') return [x - half * 1.1, y - half * 1.1, x - half + across, y + half * 1.1];
  const words = Math.max(half * 1.1, along / 2);
  return [x - words, y - half * 1.1, x + words, y + half * 1.1 + (across - EMBLEM * 1.08 * scale)];
}

/** Points on a line, evenly spaced, so that how much of it lies somewhere can be counted. */
function beads(points: readonly Point[]): Point[] {
  const count = Math.max(4, Math.round(lengthOf(points) / 8));
  return Array.from({ length: count + 1 }, (_, i) => piece(points, 0, i / count).at(-1)!);
}

/** How far to both sides of its middle a link is drawn. */
const halfOf = ({ slots, scale }: Pick<Placed, 'slots' | 'scale'>, kit: Kit) => (kit.material.network === true ? 9 + ((slots - 1) * LINE_GAP) / 2 : widthOf(scale));
const widthOf = (scale: number) => Math.max(3.4, 6 * scale);

/**
 * Puts each link's label beside its line, where it covers nothing: many places along both sides
 * are tried, and the best is the one that is freest, then nearest to the middle of the line.
 */
function placeLabels({ nodes, connections }: IllustratedGraph, { scale, slots, nodes: placed, links }: Placed, kit: Kit, area: Box, direction: Direction, up: number): void {
  const down = direction === 'down';
  const fontSize = linkLabelFont(scale, kit, up);
  const dressedH = fontSize * kit.look.size * 1.05;
  const courses = new Map([...links].map(([id, link]) => [id, beads(course({ stops: link.stops, ...(link.over !== undefined ? { over: link.over } : {}), down }, kit.material.leg ?? river))]));
  const half = halfOf({ slots, scale }, kit);
  const taken = nodes.map((node) => boxOf(node, placed.get(node.id)!, scale, kit, direction, up));
  const inside: Edges = [area.x, area.y, area.x + area.width, area.y + area.height];
  for (const { id, label } of connections) {
    if (label === undefined) continue;
    const link = links.get(id)!;
    const own = courses.get(id)!;
    const [w, h] = [kit.width(label, fontSize) + 10 * up, dressedH];
    const away = half + 9;
    let best: { at: Point; box: Edges; cost: number } | undefined;
    for (let i = 3; i <= 17; i += 0.5) {
      const index = Math.min(own.length - 1, Math.max(1, Math.round((own.length * i) / 20)));
      const [before, [x, y]] = [own[index - 1]!, own[index]!];
      const long = Math.hypot(x - before[0], y - before[1]) || 1;
      const [nx, ny] = [(y - before[1]) / long, -(x - before[0]) / long];
      for (const side of [1, -1]) {
        const off = away + (Math.abs(nx) * w + Math.abs(ny) * h) / 2;
        const at: Point = [x + side * nx * off, y + side * ny * off];
        const box: Edges = [at[0] - w / 2, at[1] - h / 2, at[0] + w / 2, at[1] + h / 2];
        let cost = Math.abs(i - 10) * 0.012 + (side * (down ? nx : -ny) > 0 ? 0 : 0.03);
        cost += (10 * taken.reduce((sum, other) => sum + shared(box, other), 0) + 10 * (w * h - shared(box, inside))) / (w * h);
        for (const points of courses.values()) cost += 0.3 * points.filter(([px, py]) => px > box[0] - half - 3 && px < box[2] + half + 3 && py > box[1] - half - 3 && py < box[3] + half + 3).length;
        if (best === undefined || cost < best.cost - 1e-9) best = { at, box, cost };
      }
    }
    link.label = best!.at;
    taken.push(best!.box);
  }
}

/** Covers every connection with as few ways through as possible: each is one line in one colour. */
function network(nodes: readonly IllustratedNode[], connections: readonly IllustratedConnection[], placed: ReadonlyMap<string, PlacedNode>, down: boolean) {
  const open = new Set(connections.map((c) => c.id));
  const ways: IllustratedConnection[][] = [];
  while (open.size > 0) {
    const way = [connections.find((c) => open.has(c.id))!];
    open.delete(way[0]!.id);
    const grow = (candidates: IllustratedConnection[], add: (c: IllustratedConnection) => void) => {
      const next = candidates.filter((c) => !way.includes(c)).sort((a, b) => Number(open.has(b.id)) - Number(open.has(a.id)))[0];
      if (next === undefined) return false;
      add(next);
      open.delete(next.id);
      return true;
    };
    while (grow(connections.filter((c) => c.from === way.at(-1)!.to), (c) => way.push(c)));
    while (grow(connections.filter((c) => c.to === way[0]!.from), (c) => way.unshift(c)));
    ways.push(way);
  }
  const across = (id: string) => placed.get(id)!.at[down ? 0 : 1];
  const mean = (way: IllustratedConnection[]) => way.reduce((sum, c) => sum + across(c.from) + across(c.to), 0) / way.length;
  ways.sort((a, b) => mean(a) - mean(b));
  const routes = new Map<string, { slot: number; tone: number }[]>();
  const calls = new Map<string, number[]>();
  const used = new Set<number>();
  ways.forEach((way, slot) => {
    // A line takes the colour of the stop that only it calls at.
    const stops = way.flatMap((c) => [c.from, c.to]);
    const only = stops.find((id) => ways.filter((other) => other.some((c) => c.from === id || c.to === id)).length === 1);
    let tone = nodes.find((node) => node.id === only)?.tone ?? (slot % 5) + 1;
    while (used.has(tone) && used.size < 5) tone = (tone % 5) + 1;
    used.add(tone);
    for (const c of way) routes.set(c.id, [...(routes.get(c.id) ?? []), { slot, tone }]);
    for (const id of stops) calls.set(id, [...new Set([...(calls.get(id) ?? []), slot])]);
  });
  return { routes, calls, slots: Math.max(1, ways.length) };
}

/** Each Version laid out by itself, all at the scale of the one that needs the smallest, with every emblem as large as it can be in all that it is in. */
function placeAll(versions: readonly IllustratedGraph[], kit: Kit, area: Box, direction: Direction): Placed[] {
  const alone = versions.map((graph) => place(graph, kit, area, direction));
  if (versions.length === 1) return alone;
  const scale = Math.min(...alone.map((placed) => placed.scale));
  const grow = new Map<string, number>();
  for (const { nodes } of versions.map((graph) => place(graph, kit, area, direction, { scale }))) for (const [id, node] of nodes) grow.set(id, Math.min(node.grow, grow.get(id) ?? Infinity));
  return versions.map((graph) => place(graph, kit, area, direction, { scale, grow }));
}

/** Kept by what decides a layout and does not change from frame to frame. */
const layouts = new WeakMap<Kit, WeakMap<object, Map<string, Placed[]>>>();
function placedFor(versions: readonly IllustratedGraph[], kit: Kit, area: Box, direction: Direction, owner: object): Placed[] {
  let byOwner = layouts.get(kit);
  if (byOwner === undefined) layouts.set(kit, (byOwner = new WeakMap()));
  let byArea = byOwner.get(owner);
  if (byArea === undefined) byOwner.set(owner, (byArea = new Map()));
  const key = [area.x, area.y, area.width, area.height, direction].join(' ');
  let placed = byArea.get(key);
  if (placed === undefined) byArea.set(key, (placed = placeAll(versions, kit, area, direction)));
  return placed;
}

/** Pixels a second at which links are drawn, however long they are. */
const PACE = 900;

/**
 * `versions` are the graph in each of its Versions, or the one there is. `owner` is an object that stays
 * the same from frame to frame, to keep the layouts by: the instance's params.
 */
export function drawIllustrated(context: DrawContext<unknown>, versions: readonly IllustratedGraph[], moment: Moment, direction: Direction, owner: object): DisplayNode {
  const { area, state } = context;
  const kit = kitOf(context);
  const up = upscaleFor(area);
  const { look, material } = kit;
  const down = direction === 'down';
  const network = material.network === true;
  const all = placedFor(versions, kit, area, direction, owner).map((placed, i) => ({ ...placed, graph: versions[i]!, byId: new Map(versions[i]!.nodes.map((node) => [node.id, node])) }));
  type Version = (typeof all)[number];
  const now = underway(
    all,
    moment,
    {
      places: ({ nodes }) => new Map([...nodes].map(([id, { at }]) => [id, at])),
      ids: ({ graph }) => [...graph.nodes, ...graph.connections].map(({ id }) => id),
      side: Math.max(area.width, area.height),
    },
    (id, time) => state(id, time).opacity > 0.5,
  );
  const { from, to, settled, glide } = now;
  const { scale } = to;

  const whole = drift([...from.nodes].flatMap(([id, { at }]) => (to.nodes.has(id) ? [[to.nodes.get(id)!.at[0] - at[0], to.nodes.get(id)!.at[1] - at[1]] as Point] : [])));
  /** How far a node is at this moment from where a Version has it. */
  const apart = (id: string, version: Version): Point => {
    if ((settled && version === to) || (version !== from && version !== to)) return [0, 0];
    const [a, b] = [from.nodes.get(id)?.at, to.nodes.get(id)?.at];
    const home = version.nodes.get(id)!.at;
    const way: Point = a !== undefined && b !== undefined ? [b[0] - a[0], b[1] - a[1]] : whole;
    const gone = (settled ? 1 : glide) - (version === to ? 1 : 0);
    // To the pixel where it ends, whatever is lost on the way.
    return a !== undefined && b !== undefined && settled ? [b[0] - home[0], b[1] - home[1]] : [way[0] * gone, way[1] * gone];
  };

  const link = ({ id, from: start, to: end, label }: IllustratedConnection, version: Version): Piece[] => {
    const { highlight, pulse, flow } = state(id);
    const { stops, over, routes, label: at } = version.links.get(id)!;
    const drawn = smooth(sinceAppeared(context, id) / Math.min(0.9, Math.max(0.35, lengthOf(stops) / PACE)));
    const tones: [number, number] = [version.byId.get(start)!.tone, version.byId.get(end)!.tone];
    // Its ends keep to its nodes, wherever they are now.
    const ends = [apart(start, version), apart(end, version)] as const;
    const [dx, dy] = pointBetween(...ends, 0.5);
    const pieces: Piece[] = [
      {
        slot: 'line',
        // One that now goes another way, or in other colours, is drawn anew.
        look: [...tones, ...(network ? routes.map(({ tone }) => tone) : [])].join(' '),
        route: `${stops.length}${over === undefined ? '' : ' back'}`,
        node: { kind: 'link', stops: carried(stops, ...ends), ...(over !== undefined ? { over: over + (down ? dx : dy) } : {}), ...(down ? { down } : {}), tones, drawn, highlight: Math.max(highlight, pulse), ...(flow !== undefined ? { flow } : {}), strokeWidth: widthOf(scale), ...(network ? { routes, slots: version.slots } : {}) },
      },
    ];
    if (label !== undefined) {
      const fontSize = linkLabelFont(scale, kit, up);
      pieces.push({ slot: 'label', look: label, node: { kind: 'text', x: at![0] + dx, y: at![1] + dy + fontSize * kit.look.size * 0.34, lines: [label], fontSize, align: 'middle', fill: kit.quiet, rim: true, room: kit.width(label, fontSize) } });
    }
    return pieces;
  };

  const node = ({ id, label, note, icon, tone }: IllustratedNode, { nodes, slots, calls }: Version): Piece[] => {
    const { at, grow } = nodes.get(id)!;
    const { highlight, pulse } = state(id);
    const size = EMBLEM * scale * grow;
    const called = network ? (calls.get(id) ?? [(slots - 1) / 2]) : [];
    const lines = called.length > 0 ? Math.max(...called) - Math.min(...called) + 1 : undefined;
    // A stop stands in the middle of the lines that call at it.
    const off = called.length > 0 ? ((Math.min(...called) + Math.max(...called)) / 2 - (slots - 1) / 2) * LINE_GAP : 0;
    const [cx, cy] = down ? [at[0] + off, at[1]] : [at[0], at[1] + off - (material.foot ?? 0) * EMBLEM * scale * (grow - 1)];
    const wide = lines === undefined ? 0 : ((lines - 1) * LINE_GAP) / 2 - size * 0.1;
    const labelFont = nodeLabelFont(scale, kit, up);
    const noteFont = nodeNoteFont(scale, kit, up);
    const gap = noteOffset(labelFont, noteFont, kit);
    const words = (x: number, y: number, align: 'start' | 'middle'): Piece[] => [
      { slot: 'label', look: label, node: { kind: 'text', x, y, lines: [label], fontSize: labelFont, fontWeight: 600, align, fill: look.ink, rim: true, room: kit.width(label, labelFont, 600) } },
      ...(note === undefined ? [] : [{ slot: 'note', look: note, node: { kind: 'text', x, y: y + gap, lines: [note], fontSize: noteFont, align, fill: kit.quiet, rim: true, room: kit.width(note, noteFont) } } satisfies Piece]),
    ];
    return [
      // What Components that build on this one hang things on, as on the box of a node without an icon.
      { slot: 'box', look: '', node: { kind: 'rect', x: cx - size * 0.45, y: cy - size * 0.45, width: size * 0.9, height: size * 0.6, fill: 'none' } },
      { slot: 'emblem', look: `${tone} ${icon ?? ''}`, node: { kind: 'emblem', cx, cy, size, ...(icon !== undefined ? { icon } : {}), tone, highlight: Math.max(highlight, pulse), since: sinceAppeared(context, id), ...(lines !== undefined ? { lines } : {}), ...(down ? { down } : {}) } },
      ...(down ? words(cx + size / 2 + BESIDE * scale + Math.max(0, wide), cy + (note === undefined ? labelFont * kit.look.headingSize * 0.34 : labelFont * kit.look.headingSize * 0.34 - gap * 0.5), 'start') : words(cx, cy + size * 0.6 + wide + labelFont * kit.look.headingSize * 0.86, 'middle')),
    ];
  };

  const each = <T extends { id: string }>(kind: (graph: IllustratedGraph) => readonly T[], pieces: (thing: T, version: Version) => Piece[], shift: (id: string, version: Version) => Point) =>
    allOf(
      now,
      ({ graph }) => kind(graph),
      (thing, version) => {
        const [x, y] = shift(thing.id, version);
        return { kind: 'group', id: thing.id, ...(x !== 0 || y !== 0 ? { transform: { x, y } } : {}), children: atRest(pieces(thing, version), now) };
      },
      (a, b) => ({ kind: 'group', id: b.id, ...onTheWay(pieces(a, from), pieces(b, to), glide, { from: shift(a.id, from), to: shift(b.id, to) }) }),
    );
  const isLone = (id: string) => !(from.links.has(id) && to.links.has(id));
  const links = (connection: IllustratedConnection, version: Version) => (isLone(connection.id) ? quietly(link(connection, version), seenOf(now, version)) : link(connection, version));
  // A link's own pieces have gone along with its nodes already.
  return { kind: 'group', children: [...each(({ connections }) => connections, links, () => [0, 0]), ...each(({ nodes }) => nodes, node, apart)] };
}
