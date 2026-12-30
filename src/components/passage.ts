/**
 * How a diagram gets from one of its Versions to another (ADR 0016): first what leaves fades out, then what
 * stays glides to its new place, then what is new fades in. Both kinds of `graph` draw each thing as it is in either
 * Version, in pieces, and this gives what lies between the two. Pure: a moment depends on nothing before it.
 */
import { bounds, type DisplayNode, type Group } from '../display/list.ts';
import { lengthOf, piece, smooth, type Point } from '../styles/shapes.ts';

/** Which of its Versions a diagram is on its way between, by their place in the list, 0..1 how much of the time has passed, and when it sets out and is there. */
export interface Moment {
  from: number;
  to: number;
  passed: number;
  during: readonly [number, number];
}

/** One moment of the way. */
export interface Passage {
  /** 1..0: how much is still seen of what leaves. */
  leaving: number;
  /** 0..1: how far what stays has come. */
  glide: number;
  /** 0..1: how much is seen of what is new. */
  coming: number;
}

/** What there is to do between two Versions. */
interface Steps {
  /** Whether something seen leaves, and whether something new comes. */
  leaves: boolean;
  comes: boolean;
  /** 0..1: how far what stays has to go; 0 when it hardly moves or nothing stays. */
  far: number;
}

/**
 * Three steps: room is made, taken, and filled. Each starts just before the last one ends, so that nothing waits,
 * but what is new is not seen before what leaves is all but gone: they may be in the same place. The less what stays
 * has to move, the sooner what is new comes, as there is less to wait for. A step with nothing to do gives its time
 * to the others.
 */
function passageAt(passed: number, { leaves, comes, far }: Steps): Passage {
  const by = (still: number, moving: number) => between(still, moving, far);
  const [left, sets, there, enters] = [by(0.5, 0.42), by(0.1, 0.18), by(0.9, 0.72), by(0.38, 0.5)];
  const start = leaves ? 0 : by(enters, sets);
  const end = comes ? 1 : by(left, there);
  const during = (from: number, to: number) => smooth((between(start, end, passed) - Math.max(start, from)) / (Math.min(end, to) - Math.max(start, from)));
  return { leaving: 1 - during(0, left), glide: during(sets, there), coming: during(enters, 1) };
}

/** Something an element is drawn with. */
export interface Piece {
  /** What it is there for: "box", "label". An element has one of each at most. */
  slot: string;
  /** All that sets it apart from the piece in the same slot of another Version, except where it is and how large. */
  look: string;
  /** For a line: the way it runs. Between two ways it does not bend, but is drawn anew. */
  route?: string;
  node: DisplayNode;
}
const nameOf = ({ slot, look, route = '' }: Piece) => [slot, look, route].filter((said) => said !== '').join(' ');

/** The pieces of an element as they are drawn, each under a name that it keeps from frame to frame. */
const drawnAs = (pieces: readonly Piece[]): DisplayNode[] => pieces.map((one) => ({ ...one.node, part: nameOf(one) }) as DisplayNode);

/** The same for an element that is not on its way. Only what may change has names for its parts: a graph with one Version is drawn as it always was. */
export const atRest = (pieces: readonly Piece[], { versions }: Pick<Underway<unknown>, 'versions'>): DisplayNode[] => (versions.length > 1 ? drawnAs(pieces) : pieces.map(({ node }) => node));

const faded = <N extends DisplayNode>(node: N, opacity: number): N => (opacity >= 1 ? node : { ...node, opacity: (node.opacity ?? 1) * opacity });

const between = (a: number, b: number, t: number) => a + (b - a) * t;
export const pointBetween = ([x0, y0]: Point, [x1, y1]: Point, t: number): Point => [between(x0, x1, t), between(y0, y1, t)];

/** `node` on its way between two places: all that is measured in pixels lies between that of `from` and `to`. */
function placedBetween(node: DisplayNode, from: DisplayNode, to: DisplayNode, t: number): DisplayNode {
  const out: Record<string, unknown> = { ...node };
  const [a, b] = [from as unknown as Record<string, unknown>, to as unknown as Record<string, unknown>];
  for (const key of ['x', 'y', 'width', 'height', 'radius', 'cx', 'cy', 'size', 'lines', 'room', 'over'] as const) {
    if (typeof a[key] === 'number' && typeof b[key] === 'number') out[key] = between(a[key], b[key], t);
  }
  const [way, goal] = [pointsOf(from), pointsOf(to)];
  if (way !== undefined && way.length === goal?.length) out[from.kind === 'link' ? 'stops' : 'points'] = way.map((p, i) => pointBetween(p, goal[i]!, t));
  if (from.kind === 'link' && to.kind === 'link' && from.routes !== undefined && from.routes.length === to.routes?.length) {
    out['routes'] = (node.kind === 'link' ? node.routes! : from.routes).map((route, i) => ({ ...route, slot: between(from.routes![i]!.slot, to.routes![i]!.slot, t) }));
    out['slots'] = between(from.slots ?? 1, to.slots ?? 1, t);
  }
  return out as unknown as DisplayNode;
}
const pointsOf = (node: DisplayNode) => (node.kind === 'link' ? node.stops : node.kind === 'line' ? node.points : undefined);

/** Shapes lie over each other while one takes the other's place, so that nothing shows through them. */
const overlapping = (t: number) => [1 - t * t, 1 - (1 - t) ** 2] as const;
/** Two texts in one place could not be read, so one mostly makes way first. */
const inTurn = (t: number) => [1 - smooth(t / 0.6), smooth((t - 0.4) / 0.6)] as const;
/** Words that stay and only change their colour, with the box they are on, are not in each other's way. */
const saysOther = (a: DisplayNode | undefined, b: DisplayNode | undefined) => (a ?? b)!.kind === 'text' && !(a?.kind === 'text' && b?.kind === 'text' && a.lines.join('\n') === b.lines.join('\n'));

/**
 * An element that stays, on its way: a piece that looks the same in both Versions glides, one that changes
 * gives way to the other as both glide. A piece that only one Version has goes along with its element,
 * which is `apart` from where that Version draws it.
 */
export function onTheWay(from: readonly Piece[], to: readonly Piece[], t: number, apart: { from: Point; to: Point } = { from: [0, 0], to: [0, 0] }): Pick<Group, 'children' | 'place'> {
  const slots = new Set([...to, ...from].map(({ slot }) => slot));
  const children = [...slots].flatMap((slot) => {
    const [a, b] = [from.find((p) => p.slot === slot), to.find((p) => p.slot === slot)];
    if (a !== undefined && b !== undefined && nameOf(a) === nameOf(b)) return drawnAs([{ ...b, node: placedBetween(b.node, a.node, b.node, t) }]);
    const [out, come] = saysOther(a?.node, b?.node) ? inTurn(t) : overlapping(t);
    const one = (own: Piece | undefined, opacity: number, by: Point): DisplayNode[] => {
      if (own === undefined || opacity <= 0) return [];
      const [node] = drawnAs([a !== undefined && b !== undefined && a.route === b.route ? { ...own, node: placedBetween(own.node, a.node, b.node, t) } : own]);
      const seen = faded(node!, opacity);
      return [a !== undefined && b !== undefined ? seen : { kind: 'group', transform: { x: by[0], y: by[1] }, children: [seen] }];
    };
    return [...one(a, out, apart.from), ...one(b, come, apart.to)];
  });
  // While one line gives way to another both are there, and a camera on them would leap to frame the two.
  const [start, end] = [from, to].map((pieces) => bounds({ kind: 'group', children: pieces.map(({ node }) => node) }));
  if (start === undefined || end === undefined) return { children };
  return { children, place: { x: between(start.x, end.x, t), y: between(start.y, end.y, t), width: between(start.width, end.width, t), height: between(start.height, end.height, t) } };
}

/** A line whose two ends moved, `start` and `end` far: what lies between goes along, each point by its share of the way. */
export function carried(points: readonly Point[], start: Point, end: Point): Point[] {
  if ([...start, ...end].every((d) => d === 0)) return [...points];
  const total = lengthOf(points) || 1;
  let run = 0;
  return points.map(([x, y], i) => {
    if (i > 0) run += Math.hypot(x - points[i - 1]![0], y - points[i - 1]![1]);
    const [dx, dy] = pointBetween(start, end, run / total);
    return [x + dx, y + dy];
  });
}

/** The same for a line of right angles, from one side of a lane to another: its first and last stretch stay `level`, or stay upright. */
export function carriedSquare(points: readonly Point[], start: Point, end: Point, level: boolean): Point[] {
  const [from, to] = [points[0]!, points.at(-1)!];
  // A straight one has its two corners in one place.
  const middle = pointBetween(from, to, 0.5);
  const [a, b] = points.length === 4 ? [points[1]!, points[2]!] : [middle, middle];
  const [dx, dy] = pointBetween(start, end, 0.5);
  const first: Point = [from[0] + start[0], from[1] + start[1]];
  const last: Point = [to[0] + end[0], to[1] + end[1]];
  return [first, level ? [a[0] + dx, first[1]] : [first[0], a[1] + dy], level ? [b[0] + dx, last[1]] : [last[0], b[1] + dy], last];
}

/** Two lines with as many points each, at the same shares of their lengths, so that one can turn into the other. */
export function evened(a: readonly Point[], b: readonly Point[]): [Point[], Point[]] {
  if (a.length === b.length) return [[...a], [...b]];
  const sharesOf = (points: readonly Point[]) => {
    const total = lengthOf(points) || 1;
    return points.map((_, i) => lengthOf(points.slice(0, i + 1)) / total);
  };
  const shares = [...new Set([...sharesOf(a), ...sharesOf(b)].map((share) => Math.round(share * 1e6) / 1e6))].sort((x, y) => x - y);
  const at = (points: readonly Point[], share: number): Point => (share <= 0 ? points[0]! : share >= 1 ? points.at(-1)! : piece(points, 0, share).at(-1)!);
  return [shares.map((share) => at(a, share)), shares.map((share) => at(b, share))];
}

/** An element that is not in the Version shown: nothing to see, but a place for a camera that still looks there. */
function unseen(id: string, drawn: DisplayNode): DisplayNode {
  const box = bounds(drawn);
  return { kind: 'group', id, opacity: 0, children: box === undefined ? [] : [{ kind: 'rect', ...box, fill: 'none' }] };
}

/**
 * How far the picture as a whole moves, given how far each thing that stays does: the part of the way they all go,
 * across and down. What leaves and what is new go along with it, so that a straight line to them stays straight.
 */
export function drift(ways: readonly Point[]): Point {
  const shared = (along: readonly number[]) => (along.length === 0 ? 0 : Math.max(0, Math.min(...along)) + Math.min(0, Math.max(...along)));
  return [shared(ways.map(([x]) => x)), shared(ways.map(([, y]) => y))];
}

/** Words on a connection that comes or goes: they pass over what stays, so they are the first to go and the last to come. */
export const quietly = (pieces: readonly Piece[], opacity: number): Piece[] => pieces.map((one) => (one.node.kind === 'text' ? { ...one, node: faded(one.node, opacity) } : one));

/** Parts of the area's longer side: what moves less than the one hardly moves, what moves more than the other goes far. */
const [HARDLY, FAR] = [0.04, 0.08];

/** A moment of the way between two of a diagram's `versions`, each as it is laid out. */
export interface Underway<V> extends Passage {
  versions: readonly V[];
  /** The one it comes from, and the one it goes to or rests in. */
  from: V;
  to: V;
  settled: boolean;
}

/**
 * Where a diagram is at a moment. `places` has the centre of each node in a Version, `ids` all its elements, and `side`
 * is the longer one of the area it is drawn in. What there is to do is asked of what is `seen` when it sets out and
 * when it is there, so that the answer is the same all the way.
 */
export function underway<V>(versions: readonly V[], { from: before, to: after, passed, during: [out, there] }: Moment, { places, ids, side }: { places(version: V): ReadonlyMap<string, Point>; ids(version: V): readonly string[]; side: number }, seen: (id: string, time: number) => boolean): Underway<V> {
  const [from, to] = [versions[before]!, versions[after]!];
  if (passed >= 1) return { versions, from, to, settled: true, leaving: 0, glide: 1, coming: 1 };
  const [old, now] = [new Set(ids(from)), new Set(ids(to))];
  const [a, b] = [places(from), places(to)];
  const farthest = Math.max(0, ...[...a].filter(([id]) => b.has(id) && (seen(id, out) || seen(id, there))).map(([id, [x, y]]) => Math.hypot(b.get(id)![0] - x, b.get(id)![1] - y)));
  const steps: Steps = {
    // One that is still on its way in as it leaves is there later on.
    leaves: [...old].some((id) => !now.has(id) && (seen(id, out) || seen(id, there))),
    comes: [...now].some((id) => !old.has(id) && seen(id, there)),
    far: Math.min(1, Math.max(0, (farthest / side - HARDLY) / (FAR - HARDLY))),
  };
  return { versions, from, to, settled: false, ...passageAt(passed, steps) };
}

/** How much is seen of something that only `version` has; what is not drawn at all counts as whole. */
export const seenOf = <V>({ from, to, settled, leaving, coming }: Underway<V>, version: V): number => (settled ? 1 : version === from ? leaving : version === to ? coming : 1);

/**
 * All elements of one `kind`. What leaves and what is new lie under what `stays`; what is only in other
 * Versions is there unseen. `lone` draws one as a Version has it.
 */
export function allOf<V, T extends { id: string }>({ versions, from, to, settled, leaving, coming }: Underway<V>, kind: (version: V) => readonly T[], lone: (thing: T, version: V) => DisplayNode, stays: (a: T, b: T) => DisplayNode): DisplayNode[] {
  const [before, after] = [from, to].map((version) => new Map(kind(version).map((thing) => [thing.id, thing])));
  const seen = settled
    ? kind(to).map((thing) => lone(thing, to))
    : [
        ...kind(from).filter(({ id }) => !after!.has(id)).map((thing) => faded(lone(thing, from), leaving)),
        ...kind(to).filter(({ id }) => !before!.has(id)).map((thing) => faded(lone(thing, to), coming)),
        ...kind(to).filter(({ id }) => before!.has(id)).map((thing) => stays(before!.get(thing.id)!, thing)),
      ];
  const rest = new Map<string, DisplayNode>();
  for (const version of [from, ...versions]) {
    for (const thing of kind(version)) if (!after!.has(thing.id) && (settled || !before!.has(thing.id)) && !rest.has(thing.id)) rest.set(thing.id, unseen(thing.id, lone(thing, version)));
  }
  return [...rest.values(), ...seen];
}
