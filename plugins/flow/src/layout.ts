/**
 * Where everything stands: columns from left to right in the order that items pass, with parallel ways beneath each
 * other. All of it is decided from the whole run, once, so nothing moves out of place while the clock runs: the
 * longest queue there will ever be says how large items are drawn.
 */
import { linkCourse, type Box, type Kit } from 'etoki';
import type { Flow, Way } from './model.ts';
import type { Run } from './simulate.ts';

export type Point = [number, number];

/** Where items wait: rows of places that go back and forth, from the station and up. */
export interface Zone {
  left: number;
  right: number;
  belt: number;
  columns: number;
  rows: number;
  /** The rows that are ever filled, with the one for "+38". */
  high: number;
  /** How many are drawn. Those behind them are counted instead. */
  places: number;
  /** Whether there are ever more than that. */
  overflows: boolean;
  /** Places that are drawn empty, for a queue with limited room. */
  seats: number;
}

export interface Place {
  id: string;
  kind: 'source' | 'station' | 'end';
  /** The line that items move along. */
  belt: number;
  emblem: { cx: number; cy: number; size: number };
  label: { x: number; y: number; lines: string[] };
  /** Where a figure and the word after it meet, on their baseline. */
  count: Point;
  /** Where items set off from and arrive at. */
  left: number;
  right: number;
  card?: Box;
  /** The middle of each worker's place. */
  slots: Point[];
  zone?: Zone;
}

export interface Course {
  stops: Point[];
  over?: number;
  /** What the line passes through, as the Style draws it. */
  points: Point[];
}

export interface Layout {
  /** What sizes are given in: a pixel of a full-HD frame, or more on a larger one. */
  u: number;
  /** From one waiting item to the next. */
  pitch: number;
  /** Of an item. */
  radius: number;
  fonts: { label: number; figure: number; done: number; word: number };
  places: Map<string, Place>;
  ways: Map<string, Course>;
  clock: Point;
  /** Why it cannot be read, if so. */
  problem?: string;
}

/** Of a waiting item, with the space around it; below the smallest, a queue is counted instead of drawn. */
const [LARGEST, SMALLEST] = [46, 30];
const MOST_ROWS = 8;
const MARGIN = 50;
const HEAD = 64;

interface Node {
  id: string;
  kind: Place['kind'] | 'bend';
  layer: number;
  row: number;
  /** What lies before it in the layer to its left. */
  before: Node[];
  /** Sits beneath what it comes from: an end for items given up. */
  beneath: boolean;
}

/** How large a thing is, whatever room there is. */
interface Size {
  lines: string[];
  width: number;
  /** Workers beside each other, rows of them, and all of them. */
  slots: [number, number, number];
  card: [number, number];
}

export function layoutOf(run: Run, kit: Kit, area: Box): Layout {
  const { flow } = run;
  const u = Math.max(1, Math.min(area.width / 1920, area.height / 918));
  const [heading, body] = [Math.min(1, kit.look.headingSize), Math.min(1, kit.look.size)];
  const fonts = { label: (32 * u) / heading, figure: (38 * u) / heading, done: (52 * u) / heading, word: (26 * u) / body };
  const high = (font: number) => font * kit.look.headingSize;

  const layers = layersOf(flow);
  const nodes = layers.flat();
  const peaks = Object.fromEntries(flow.stations.map((s) => [s.id, peakOf(run, s.id)]));
  const digits = Math.max(2, ...Object.values(peaks).map((p) => String(p).length));
  const figure = kit.width('0'.repeat(digits), fonts.figure, 600);
  const word = kit.width('waiting', fonts.word);
  const counted = figure + 10 * u + word;

  // How large each thing is, but for the queues.
  const slotPitch = 62 * u;
  const sizes = new Map<string, Size>(
    nodes.flatMap(({ id, kind }): [string, Size][] => {
      if (kind === 'bend') return [];
      const { label = id } = [...flow.sources, ...flow.stations, ...flow.ends].find((p) => p.id === id)!;
      if (kind !== 'station') {
        const lines = kit.wrap(label, 230 * u, fonts.label, 600);
        return [[id, { lines, width: Math.max(120 * u, ...lines.map((line) => kit.width(line, fonts.label, 600))), slots: [0, 0, 0], card: [0, 0] }]];
      }
      const most = Math.max(1, ...run.workers[id]!.map((w) => w.to), ...run.tokens.flatMap((t) => t.steps.map((s) => (s.place === 'work' && s.id === id ? s.worker! + 1 : 0))));
      const across = most <= 1 ? 1 : most <= 4 ? 2 : most <= 9 ? 3 : 4;
      const slots: Size['slots'] = [across, Math.ceil(most / across), most];
      const card: Size['card'] = [Math.max(136 * u, across * slotPitch + 28 * u), slots[1] * slotPitch + 28 * u];
      const lines = kit.wrap(label, Math.max(card[0], 180 * u), fonts.label, 600);
      return [[id, { lines, width: Math.max(card[0], ...lines.map((line) => kit.width(line, fonts.label, 600))), slots, card }]];
    }),
  );

  // From top to bottom. Emblems give way first when there is little room.
  const again = flow.ways.filter((w) => w.kind === 'back');
  const lineHigh = high(fonts.label) * 1.12;
  const height = area.height - (HEAD + 24) * u;
  const extents = (node: Node, emblem: number): [up: number, down: number] => {
    if (node.kind === 'bend') return [20 * u, 20 * u];
    const { lines, card } = sizes.get(node.id)!;
    if (node.kind === 'station') {
      const loops = again.some((w) => w.from === node.id) ? 62 * u : 0;
      return [card[1] / 2 + 14 * u + lines.length * lineHigh + emblem + (kit.material.foot ?? 0) * 45 * u, Math.max(card[1] / 2 + 10 * u, 34 * u + high(fonts.figure)) + loops];
    }
    return [emblem / 2, emblem / 2 + 8 * u + lines.length * lineHigh + high(fonts.done) * 1.25 + fonts.word * 1.3];
  };
  const fitRows = (emblem: number) => {
    let lane = 0;
    for (const layer of layers) for (const [i, node] of layer.entries()) if (i > 0) lane = Math.max(lane, (extents(layer[i - 1]!, emblem)[1] + extents(node, emblem)[0] + 18 * u) / (node.row - layer[i - 1]!.row));
    const reach = (by: number) => [Math.min(...nodes.map((n) => n.row * by - extents(n, emblem)[0])), Math.max(...nodes.map((n) => n.row * by + extents(n, emblem)[1]))] as const;
    const [top, bottom] = reach(lane);
    // What is left over lets the queues grow higher.
    const rows = Math.max(...nodes.map((n) => n.row)) - Math.min(...nodes.map((n) => n.row));
    const wider = rows === 0 ? lane : lane + Math.min(120 * u, Math.max(0, height - (bottom - top)) / rows);
    return { lane: wider, reach: reach(wider), over: bottom - top - height };
  };
  let emblem = 130 * u;
  while (emblem > 70 * u && fitRows(emblem).over > 0) emblem -= 10 * u;
  const { lane, reach, over: tooHigh } = fitRows(emblem);
  const middle = area.y + HEAD * u + (height - (reach[1] - reach[0])) / 2 - reach[0];
  const beltOf = (node: Node) => middle + node.row * lane;

  // How many rows of items there is room for above each queue's belt.
  const roomAbove = new Map<string, number>();
  for (const layer of layers)
    for (const [i, node] of layer.entries()) {
      const above = layer[i - 1];
      const top = above === undefined ? area.y + HEAD * u : beltOf(above) + extents(above, emblem)[1] + 10 * u;
      roomAbove.set(node.id, beltOf(node) - top);
    }

  // From left to right. Queues get what the rest leaves, each as much as it will need.
  const stationsIn = layers.map((layer) => layer.filter((n) => n.kind === 'station').map((n) => n.id));
  const fixed = layers.map((layer) => Math.max(0, ...layer.map((n) => (n.kind === 'bend' ? 0 : sizes.get(n.id)!.width))));
  const beside = 12 * u;
  const gapLeast = 70 * u;
  const free = area.width - 2 * MARGIN * u - fixed.reduce((a, b) => a + b, 0) - gapLeast * (layers.length - 1) - beside * stationsIn.filter((s) => s.length > 0).length;
  const wanted = (id: string) => {
    const room = flow.stations.find((s) => s.id === id)!.room;
    return Math.max(peaks[id]!, room !== undefined && room <= 24 ? room : 0);
  };
  const rowsAt = (id: string, pitch: number) => Math.max(1, Math.min(MOST_ROWS, Math.floor((roomAbove.get(id)! + pitch / 2) / pitch)));
  const least = counted;
  const needAt = (pitch: number) => stationsIn.map((ids) => (ids.length === 0 ? 0 : Math.max(least, ...ids.map((id) => Math.ceil(wanted(id) / rowsAt(id, pitch)) * pitch))));
  const sum = (widths: readonly number[]) => widths.reduce((a, b) => a + b, 0);
  let pitch = LARGEST * u;
  while (pitch > SMALLEST * u && sum(needAt(pitch)) > free) pitch = Math.max(SMALLEST * u, pitch - 2 * u);
  const need = needAt(pitch);
  // A heap that is wider than high looks like one.
  const zones = stationsIn.map((ids, i) => (ids.length === 0 ? 0 : Math.max(need[i]!, ...ids.map((id) => Math.ceil(Math.sqrt(wanted(id) * 2.2)) * pitch))));
  while (sum(zones) > free) {
    const spare = zones.map((z, i) => z - Math.min(need[i]!, Math.max(least, z)));
    const from = spare.some((s) => s > 0) ? spare : zones.map((z, i) => (stationsIn[i]!.length === 0 ? 0 : z - least));
    const most = Math.max(...from);
    if (most <= 0) break;
    const i = from.indexOf(most);
    zones[i] = zones[i]! - Math.min(pitch, most);
  }
  const tooWide = sum(zones) - free;
  const slack = Math.max(0, -tooWide);
  const gap = gapLeast + Math.min(70 * u, slack / Math.max(1, layers.length - 1));
  const total = sum(fixed) + sum(zones) + gap * (layers.length - 1) + beside * stationsIn.filter((s) => s.length > 0).length;

  const places = new Map<string, Place>();
  const bends = new Map<string, [Point, Point]>();
  let x = area.x + (area.width - total) / 2;
  layers.forEach((layer, i) => {
    const queue = zones[i]! > 0 ? zones[i]! + beside : 0;
    const right = x + queue + fixed[i]!;
    for (const node of layer) {
      const belt = beltOf(node);
      if (node.kind === 'bend') {
        bends.set(node.id, [[x, belt], [right, belt]]);
        continue;
      }
      const { lines, slots, card, width } = sizes.get(node.id)!;
      if (node.kind !== 'station') {
        const cx = (x + right) / 2;
        const half = emblem * (kit.material.network === true ? 0.5 : kit.material.reach) + 6 * u;
        const y = belt + emblem / 2 + 8 * u + high(fonts.label) * 0.86;
        const below = y + (lines.length - 1) * lineHigh;
        places.set(node.id, { id: node.id, kind: node.kind, belt, emblem: { cx, cy: belt - (kit.material.foot ?? 0) * emblem, size: emblem }, label: { x: cx, y, lines }, count: node.kind === 'end' ? [cx, below + high(fonts.done) * 1.12] : [cx - (counted - figure * 2) / 2, below + high(fonts.figure) * 1.05], left: cx - half, right: cx + half, slots: [] });
        continue;
      }
      const zoneRight = x + zones[i]!;
      const cx = zoneRight + beside + width / 2;
      const [w, h] = card;
      const bottom = belt - h / 2 - 14 * u - (lines.length - 1) * lineHigh;
      const [across, down, count] = slots;
      const rows = rowsAt(node.id, pitch);
      const columns = Math.max(1, Math.floor((zones[i]! + 0.5) / pitch));
      const all = columns * rows;
      const overflows = peaks[node.id]! > all;
      const drawn = overflows ? columns * Math.max(1, rows - 1) : all;
      const { room } = flow.stations.find((s) => s.id === node.id)!;
      places.set(node.id, {
        id: node.id,
        kind: 'station',
        belt,
        emblem: { cx, cy: bottom - high(fonts.label) * 0.9 - emblem / 2 - 2 * u - (kit.material.foot ?? 0) * 45 * u, size: emblem },
        label: { x: cx, y: bottom, lines },
        count: [(x + zoneRight) / 2 + (figure - word - 10 * u) / 2, belt + 34 * u + high(fonts.figure) * 0.74],
        left: cx - w / 2,
        right: cx + w / 2,
        card: { x: cx - w / 2, y: belt - h / 2, width: w, height: h },
        slots: Array.from({ length: count }, (_, k): Point => {
          const row = Math.floor(k / across);
          const inRow = Math.min(across, count - row * across);
          // The first worker stands nearest to where items leave.
          return [cx - (k - row * across - (inRow - 1) / 2) * slotPitch, belt + (row - (down - 1) / 2) * slotPitch];
        }),
        zone: { left: x, right: zoneRight, belt, columns, rows, high: overflows ? rows : Math.max(1, Math.ceil(peaks[node.id]! / columns)), places: drawn, overflows, seats: room !== undefined && room <= Math.min(24, drawn) ? room : 0 },
      });
    }
    x = right + gap;
  });

  const ways = new Map<string, Course>();
  again.forEach((way) => {
    const [from, to] = [places.get(way.from)!, places.get(way.to)!];
    const start: Point = [(from.left + from.right) / 2, from.card!.y + from.card!.height + 4 * u];
    const enter: Point = [to.zone!.left - 26 * u, to.belt + 16 * u];
    const over = Math.max(from.belt, to.belt) + Math.max(from.card!.height / 2 + 10 * u, 34 * u + high(fonts.figure)) + 36 * u;
    const link = { stops: [start, enter], over };
    ways.set(way.id, { ...link, points: linkCourse(kit, link) });
  });
  for (const way of flow.ways) {
    if (way.kind === 'back') continue;
    const [from, to] = [places.get(way.from)!, places.get(way.to)!];
    const enter: Point = [(to.zone?.left ?? to.left) - 6 * u, to.belt];
    const stops: Point[] = [[from.right + 6 * u, from.belt], ...bendsOf(way, layers).flatMap((id) => bends.get(id)!), enter];
    ways.set(way.id, { stops, points: linkCourse(kit, { stops }) });
  }

  const problem =
    tooWide > 1
      ? `${layers.length} places side by side need ${Math.ceil(tooWide)} px more than the ${Math.round(area.width)} px they have; leave out a station, shorten labels, or give the instance a wider "area"`
      : tooHigh > 1
        ? `${Math.max(...layers.map((l) => l.length))} ways beneath each other need ${Math.ceil(tooHigh)} px more than the ${Math.round(area.height)} px they have; leave out a way, or give the instance a higher "area"`
        : undefined;
  return { u, pitch, radius: pitch * 0.42, fonts, places, ways, clock: [area.x + MARGIN * u, area.y + 50 * u], ...(problem !== undefined ? { problem } : {}) };
}

/** The most that ever wait at a station at one time. */
function peakOf(run: Run, station: string): number {
  const changes = run.tokens.flatMap((t) => t.steps.flatMap((s) => (s.place === 'queue' && s.id === station ? [[s.from, 1] as const, [s.to, -1] as const] : [])));
  changes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let [now, most] = [0, 0];
  for (const [, by] of changes) most = Math.max(most, (now += by));
  return most;
}

const bendId = (way: Way, layer: number) => `${way.id}@${layer}`;
const bendsOf = (way: Way, layers: Node[][]): string[] => layers.flatMap((layer, i) => (layer.some((n) => n.id === bendId(way, i)) ? [bendId(way, i)] : []));

/** Everything in columns, each from top to bottom; a way that passes a column by has a bend in it. */
function layersOf(flow: Flow): Node[][] {
  const onward = flow.ways.filter((w) => w.kind !== 'back');
  const layer = new Map<string, number>();
  const layerOf = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    const found = Math.max(0, ...onward.filter((w) => w.to === id).map((w) => layerOf(w.from) + 1));
    layer.set(id, found);
    return found;
  };
  const all = [...flow.sources.map((p) => [p.id, 'source'] as const), ...flow.stations.map((p) => [p.id, 'station'] as const), ...flow.ends.map((p) => [p.id, 'end'] as const)];
  for (const [id] of all) layerOf(id);
  // A source stands just before what it feeds.
  for (const { id } of flow.sources) layer.set(id, Math.max(0, Math.min(...onward.filter((w) => w.from === id).map((w) => layerOf(w.to))) - 1));

  const nodes = new Map(all.map(([id, kind]): [string, Node] => [id, { id, kind, layer: layer.get(id)!, row: 0, before: [], beneath: false }]));
  for (const way of onward) {
    let last = nodes.get(way.from)!;
    const to = nodes.get(way.to)!;
    for (let i = last.layer + 1; i < to.layer; i++) {
      const bend: Node = { id: bendId(way, i), kind: 'bend', layer: i, row: 0, before: [last], beneath: false };
      nodes.set(bend.id, bend);
      last = bend;
    }
    to.before.push(last);
    if (way.kind === 'lost') to.beneath = true;
  }
  for (const node of nodes.values()) if (node.beneath) node.beneath = flow.ways.every((w) => w.to !== node.id || w.kind === 'lost');

  // Each goes level with what comes before it, and those that would share a place spread around it.
  const layers: Node[][] = Array.from({ length: Math.max(...[...nodes.values()].map((n) => n.layer)) + 1 }, () => []);
  for (const node of nodes.values()) layers[node.layer]!.push(node);
  for (const column of layers) {
    const wish = new Map(column.map((n) => [n, n.before.length === 0 ? 0 : n.before.reduce((sum, b) => sum + b.row, 0) / n.before.length + (n.beneath ? 1 : 0)]));
    column.sort((a, b) => wish.get(a)! - wish.get(b)!);
    // The nearest rows to those wishes that are at least one apart.
    const pools: { sum: number; count: number }[] = [];
    column.forEach((n, i) => {
      pools.push({ sum: wish.get(n)! - i, count: 1 });
      while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.count > pools.at(-1)!.sum / pools.at(-1)!.count) {
        const last = pools.pop()!;
        pools.at(-1)!.sum += last.sum;
        pools.at(-1)!.count += last.count;
      }
    });
    let i = 0;
    for (const { sum, count } of pools) for (let k = 0; k < count; k++, i++) column[i]!.row = sum / count + i;
  }
  return layers;
}
