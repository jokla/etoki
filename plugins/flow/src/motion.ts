/**
 * Where each item is in the picture at a moment of the clock. The simulator says which place it is in; this says
 * how it gets there: evenly along a way, and up a queue or to a worker in a short glide. All of it follows from the
 * finished run, so any moment can be asked for alone, and nothing jumps from one moment to the next.
 */
import type { Layout, Point, Zone } from './layout.ts';
import type { Way } from './model.ts';
import type { Run, Step, Token } from './simulate.ts';

export interface Spot {
  at: Point;
  /** 0..1 */
  opacity: number;
  /** 0..1, how far it is marked as failed. */
  failed: number;
}

/** Seconds of video, at the Model's own speed, that a step up a queue, a sign or a change of colour takes. */
const GLIDE = 0.35;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const between = ([ax, ay]: Point, [bx, by]: Point, t: number): Point => [ax + (bx - ax) * t, ay + (by - ay) * t];

/** The middle of a place in a queue; the first is next to the station. Between two whole numbers it is on its way. */
export function seat(zone: Zone, pitch: number, index: number): Point {
  const whole = (i: number): Point => {
    const [row, k] = [Math.floor(i / zone.columns), i % zone.columns];
    const column = row % 2 === 0 ? k : zone.columns - 1 - k;
    return [zone.right - (column + 0.5) * pitch, zone.belt - row * pitch];
  };
  const low = Math.floor(index + 1e-9);
  return between(whole(low), whole(low + 1), Math.max(0, index - low));
}

interface Path {
  points: Point[];
  /** How far along each point is. */
  at: number[];
}

const pathOf = (points: Point[]): Path => {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  return { points, at };
};
const along = ({ points, at }: Path, share: number): Point => {
  const goal = share * at.at(-1)!;
  let i = 1;
  while (i < at.length - 1 && at[i]! < goal) i++;
  const long = at[i]! - at[i - 1]!;
  return between(points[i - 1]!, points[i]!, long <= 0 ? 1 : (goal - at[i - 1]!) / long);
};

const firstHalf = (points: Point[]): Point[] => {
  const path = pathOf(points);
  return [...points.filter((_, i) => path.at[i]! < path.at.at(-1)! / 2), along(path, 0.5)];
};

export class Motion {
  readonly glide: number;
  private readonly ways: Map<string, Way>;
  /** Every stay in a station's queue, in the order of the queue. */
  private readonly queues = new Map<string, Step[]>();
  private readonly paths = new Map<Step, Path>();
  /** Those that set off together, which would otherwise be drawn as one. */
  private readonly together = new Map<Step, { index: number; count: number }>();

  constructor(
    private readonly run: Run,
    private readonly layout: Layout,
  ) {
    const { speed, travel } = run.flow.clock;
    // An item has reached its worker before much of the work is done.
    this.glide = Math.min(GLIDE * speed, travel, ...run.flow.stations.map((s) => s.takes * 0.35));
    this.ways = new Map(run.flow.ways.map((w) => [w.id, w]));
    for (const { id } of run.flow.stations) this.queues.set(id, []);
    const groups = new Map<string, Step[]>();
    for (const { steps } of run.tokens)
      for (const step of steps) {
        if (step.place === 'queue') this.queues.get(step.id)!.push(step);
        if (step.place !== 'way') continue;
        const key = `${step.id} ${step.from}`;
        groups.set(key, [...(groups.get(key) ?? []), step]);
      }
    for (const queue of this.queues.values()) queue.sort((a, b) => a.order! - b.order!);
    for (const group of groups.values()) if (group.length > 1) group.forEach((step, index) => this.together.set(step, { index, count: group.length }));
  }

  /** How many are ahead of this one, where one that has just gone still counts a little while the others move up. */
  private ahead(step: Step, clock: number): number {
    let sum = 0;
    for (const other of this.queues.get(step.id)!) {
      if (other.order! >= step.order!) break;
      if (other.to > clock) sum++;
      else if (other.to >= step.from) sum += 1 - smooth((clock - other.to) / this.glide);
    }
    return sum;
  }

  /** How many wait at a station and are not drawn. */
  hidden(station: string, waiting: number): number {
    const { places } = this.layout.places.get(station)!.zone!;
    return Math.max(0, waiting - places);
  }

  private inQueue(step: Step, clock: number): { at: Point; opacity: number } {
    const zone = this.layout.places.get(step.id)!.zone!;
    const index = this.ahead(step, clock);
    // All that are not drawn wait at the place behind the last one that is.
    return { at: seat(zone, this.layout.pitch, Math.min(index, zone.places)), opacity: zone.overflows ? Math.min(1, Math.max(0, zone.places - index)) : 1 };
  }

  /** From where a way ends to a place in the queue, over those who are there already. */
  private overTheHeap({ left, belt }: Zone, [x, y]: Point): Point[] {
    const { pitch } = this.layout;
    const row = Math.round((belt - y) / pitch);
    if (row === 0) return [[x, y]];
    // Every other row is filled from the left, where items come from.
    const above = row % 2 === 1 && x - left > pitch ? y - pitch * 0.95 : y;
    return [[left - pitch * 0.1, above], [x, above], [x, y]];
  }

  private slot = (step: Step): Point => this.layout.places.get(step.id)!.slots[step.worker!]!;

  private path(token: Token, i: number): Path {
    const step = token.steps[i]!;
    let path = this.paths.get(step);
    if (path !== undefined) return path;
    const way = this.ways.get(step.id)!;
    const from = this.layout.places.get(way.from)!;
    const to = this.layout.places.get(way.to)!;
    const points: Point[] = step.worker === undefined ? [] : [from.slots[step.worker]!, way.kind === 'back' ? [this.layout.ways.get(way.id)!.stops[0]![0], from.belt] : [from.right, from.belt]];
    const course = this.layout.ways.get(way.id)!.points;
    const next = token.steps[i + 1];
    // A swarm fans out halfway, each to its own place; one alone goes in where the way does.
    const swarm = (this.together.get(step)?.count ?? 1) > 5 && next?.place === 'queue';
    points.push(...(swarm ? firstHalf(course) : course));
    if (way.kind === 'back') points.push([points.at(-1)![0], to.belt]);
    if (swarm) points.push(this.inQueue(next, next.from).at);
    else if (next?.place === 'queue') points.push(...this.overTheHeap(to.zone!, this.inQueue(next, next.from).at));
    else if (next?.place === 'work') points.push([to.left, to.belt], this.slot(next));
    path = pathOf(points);
    this.paths.set(step, path);
    return path;
  }

  /** Where an item or one of its copies is; undefined before it sets off. */
  spot(token: Token, clock: number): Spot | undefined {
    const i = token.steps.findLastIndex((s) => s.from < clock);
    const step = token.steps[i];
    if (step === undefined) return undefined;
    const { travel } = this.run.flow.clock;
    const before = token.steps[i - 1];
    const since = clock - step.from;
    const changed = smooth(since / this.glide);
    const failed = step.failed === (before?.failed ?? false) ? Number(step.failed) : step.failed ? changed : 1 - changed;
    switch (step.place) {
      case 'way': {
        const way = this.ways.get(step.id)!;
        const path = this.path(token, i);
        let share = Math.min(1, since / travel);
        let aside = 0;
        const group = this.together.get(step);
        if (group !== undefined) {
          // A swarm: five abreast, one rank after the other. All arrive together, when they are counted.
          const wide = this.layout.pitch * 0.86;
          const ranks = Math.ceil(group.count / 5);
          const long = ((ranks - 1) * wide) / path.at.at(-1)!;
          const late = Math.min(0.5, long / (1 + long));
          const start = (late * Math.floor(group.index / 5)) / Math.max(1, ranks - 1);
          share = Math.max(0, (share - start) / (1 - start));
          // Mostly above its way: the count stands below.
          aside = (Math.min(0.5, (group.count - 1) / 2) - (group.index % 5)) * wide * Math.min(smooth(share / 0.3), smooth((1 - share) / 0.3));
        }
        const [x, y] = along(path, share);
        const at: Point = [x, y + aside];
        const next = token.steps[i + 1];
        const arrives = this.layout.places.get(way.to)!.kind === 'end' ? 0 : next?.place === 'queue' ? this.inQueue(next, next.from).opacity : 1;
        const leaves = step.worker === undefined ? smooth(share / 0.3) : 1;
        return { at, opacity: leaves * (1 - (1 - arrives) * smooth((share - 0.7) / 0.3)), failed };
      }
      case 'queue':
        return { ...this.inQueue(step, clock), failed };
      case 'work': {
        const slot = this.slot(step);
        if (before?.place !== 'queue') return { at: slot, opacity: 1, failed };
        const { at, opacity } = this.inQueue(before, step.from);
        // Work that is over sooner than that is reached sooner.
        const share = smooth(since / Math.min(this.glide, (step.to - step.from) * 0.8));
        return { at: between(at, slot, share), opacity: opacity + (1 - opacity) * share, failed };
      }
      case 'end': {
        const { points } = this.path(token, i - 1);
        return { at: points.at(-1)!, opacity: 0, failed };
      }
    }
  }
}

/** What changes at moments of the clock as a number that glides: what comes is there when its moment does, and what goes stays until then, so neither is missing while it counts. */
export function gliding(changes: readonly { at: number; to: number }[], clock: number, glide: number): number {
  let value = changes[0]?.to ?? 0;
  changes.slice(1).forEach(({ at, to }, i) => {
    const start = to > changes[i]!.to ? at - glide : at;
    value += (to - value) * smooth((clock - start) / glide);
  });
  return value;
}

/** How much of its work on an item a station has done by a moment, 0..1; it stands still in a halt. */
export function progress(run: Run, step: Step, clock: number): number {
  const until = Math.min(clock, step.finished ?? Infinity);
  const halted = run.halts[step.id]!.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(until, to) - Math.max(step.from, from)), 0);
  return Math.min(1, Math.max(0, (until - step.from - halted) / run.flow.stations.find((s) => s.id === step.id)!.takes));
}

/** When each of a station's places for workers is there: one that has to go stays until its work is done. */
export function slotChanges(run: Run, station: string, slot: number): { at: number; to: number }[] {
  const changes: { at: number; to: number }[] = [];
  for (const { at, to } of run.workers[station]!) {
    if (slot < to) changes.push({ at, to: 1 });
    else {
      const busy = run.tokens.flatMap((t) => t.steps).find((s) => s.place === 'work' && s.id === station && s.worker === slot && s.from < at && s.to > at);
      changes.push({ at: busy?.to ?? at, to: 0 });
    }
  }
  return changes.filter(({ at }) => Number.isFinite(at));
}
