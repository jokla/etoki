/**
 * Where each item is in the picture at a moment of the clock. The simulator says which place it is in; this says
 * how it gets there: evenly along a way, and up a queue or to a worker in a short glide. All of it follows from the
 * finished run, so any moment can be asked for alone, and nothing jumps from one moment to the next.
 */
import type { Now } from './clock.ts';
import type { Layout, Point, Zone } from './layout.ts';
import type { Way } from './model.ts';
import type { Run, Step, Token } from './simulate.ts';

interface Pose {
  at: Point;
  /** 0..1 */
  opacity: number;
}

export interface Spot extends Pose {
  /** 0..1, how far it is marked as failed. */
  failed: number;
}

/** Seconds of video, at the Model's own speed, that a step into or up a queue, a sign or a change of colour takes at most. So long after the clock stops, all is in its place. */
export const GLIDE = 0.35;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const even = (x: number) => Math.min(1, Math.max(0, x));
/** For what comes in with some speed. */
const slowing = (x: number) => 1 - (1 - even(x)) ** 2;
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

export class Motion {
  readonly glide: number;
  /** The same for the step from the way into the queue. */
  private readonly entry: number;
  private readonly ways: Map<string, Way>;
  /** Every stay in a station's queue, in the order of the queue. */
  private readonly queues = new Map<string, Step[]>();
  private readonly paths = new Map<string, Path>();
  /** Those that set off together, which would otherwise be drawn as one. */
  private readonly together = new Map<Step, { index: number; count: number }>();

  constructor(
    private readonly run: Run,
    private readonly layout: Layout,
  ) {
    const { speed, travel } = run.flow.clock;
    // An item has reached its worker before much of the work is done.
    this.glide = Math.min(GLIDE * speed, travel, ...run.flow.stations.map((s) => s.takes * 0.35));
    this.entry = Math.min(GLIDE * speed, travel);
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
  private ahead(step: Step, now: Now, until: number): number {
    let sum = 0;
    for (const other of this.queues.get(step.id)!) {
      if (other.order! >= step.order!) break;
      if (other.to > until) sum++;
      else if (other.to >= step.from) sum += 1 - smooth(now.since(other.to, until) / this.glide);
    }
    return sum;
  }

  /** How many wait at a station and are not drawn. */
  hidden(station: string, waiting: number): number {
    const { places } = this.layout.places.get(station)!.zone!;
    return Math.max(0, waiting - places);
  }

  /** The place in the queue that is its own, `index` places from the station. */
  private seatOf(step: Step, index: number): Pose {
    const zone = this.layout.places.get(step.id)!.zone!;
    // All that are not drawn wait at the place behind the last one that is.
    return { at: seat(zone, this.layout.pitch, Math.min(index, zone.places)), opacity: zone.overflows ? Math.min(1, Math.max(0, zone.places - index)) : 1 };
  }

  /** Into a place in the queue, over those who are there already. */
  private overTheHeap({ left, belt }: Zone, [x, y]: Point): Point[] {
    const { pitch } = this.layout;
    const row = Math.round((belt - y) / pitch);
    if (row === 0) return [[left, belt], [x, y]];
    // Every other row is filled from the left, where items come from.
    const above = row % 2 === 1 && x - left > pitch ? y - pitch * 0.95 : y;
    return [[left - pitch * 0.1, above], [x, above], [x, y]];
  }

  private slot = (step: Step): Point => this.layout.places.get(step.id)!.slots[step.worker!]!;

  /** The way as items take it: from the worker to just outside the next queue, so that only those who are counted stand in it. */
  private path(step: Step): Path {
    const key = `${step.id} ${step.worker}`;
    let path = this.paths.get(key);
    if (path !== undefined) return path;
    const way = this.ways.get(step.id)!;
    const [from, to, course] = [this.layout.places.get(way.from)!, this.layout.places.get(way.to)!, this.layout.ways.get(way.id)!];
    const points: Point[] = step.worker === undefined ? [] : [from.slots[step.worker]!, way.kind === 'back' ? [course.stops[0]![0], from.belt] : [from.right, from.belt]];
    if (to.zone === undefined) points.push(...course.points);
    else {
      const door = to.zone.left - this.layout.radius - 8 * this.layout.u;
      points.push(...course.points.filter(([x], i) => x < door || i === 0 || way.kind === 'back'), [door, to.belt]);
    }
    path = pathOf(points);
    this.paths.set(key, path);
    return path;
  }

  /** On a way, `share` of it done. */
  private onWay(step: Step, share: number): Pose {
    const path = this.path(step);
    const long = path.at.at(-1)!;
    const isEnd = this.layout.places.get(this.ways.get(step.id)!.to)!.kind === 'end';
    const group = this.together.get(step);
    let [behind, aside] = [0, 0];
    if (group !== undefined) {
      // A swarm: five abreast, one rank after the other, mostly above its way, for the count stands below.
      const wide = this.layout.pitch * 0.86;
      behind = Math.floor(group.index / 5) * Math.min(wide, (long * 0.6) / Math.ceil(group.count / 5));
      aside = (Math.min(0.5, (group.count - 1) / 2) - (group.index % 5)) * wide * smooth(share / 0.3) * (isEnd ? smooth((1 - share) / 0.3) : 1);
    }
    const done = Math.max(0, share * long - behind) / long;
    const [x, y] = along(path, done);
    const leaves = step.worker === undefined ? smooth(done / 0.3) : 1;
    return { at: [x, y + aside], opacity: leaves * (isEnd ? 1 - smooth((share - 0.7) / 0.3) : 1) };
  }

  /** Where step `i` of an item has brought it by a moment, by which the step before it is over. */
  private pose(token: Token, i: number, now: Now, until: number): Pose {
    const step = token.steps[i]!;
    if (step.place === 'way') return this.onWay(step, Math.min(1, (until - step.from) / this.run.flow.clock.travel));
    const start = this.pose(token, i - 1, now, step.from);
    if (step.place === 'end') return { at: start.at, opacity: 0 };
    const since = now.since(step.from, until);
    const arrives = token.steps[i - 1]!.place === 'way';
    const swarm = arrives && (this.together.get(token.steps[i - 1]!)?.count ?? 1) > 5;
    const to = this.layout.places.get(step.id)!;
    if (step.place === 'queue') {
      const goal = this.seatOf(step, this.ahead(step, now, until));
      const share = slowing(since / this.entry);
      if (share >= 1) return goal;
      // The way in leads to the place that was free then, and moves with it as the queue moves up.
      const free = this.seatOf(step, this.ahead(step, now, step.from)).at;
      const [x, y] = along(pathOf([start.at, ...(swarm ? [free] : this.overTheHeap(to.zone!, free))]), share);
      return { at: [x + (goal.at[0] - free[0]) * share, y + (goal.at[1] - free[1]) * share], opacity: start.opacity + (goal.opacity - start.opacity) * share };
    }
    // One that is taken on while it still walks up the queue goes on at an even pace.
    const moving = arrives || now.since(token.steps[i - 1]!.from, step.from) < this.entry;
    // Work that is over sooner than that is reached sooner.
    const share = (moving ? even : smooth)(since / (arrives ? Math.min(this.entry, step.to - step.from) : Math.min(this.glide, (step.to - step.from) * 0.8)));
    const slot = this.slot(step);
    const at = share >= 1 ? slot : arrives ? along(pathOf([start.at, [to.left, to.belt], slot]), share) : between(start.at, slot, share);
    return { at, opacity: start.opacity + (1 - start.opacity) * share };
  }

  /** Where an item or one of its copies is; undefined before it sets off. */
  spot(token: Token, now: Now): Spot | undefined {
    const i = token.steps.findLastIndex((s) => s.from < now.clock);
    const step = token.steps[i];
    if (step === undefined) return undefined;
    const changed = smooth(now.since(step.from) / this.glide);
    const failed = step.failed === (token.steps[i - 1]?.failed ?? false) ? Number(step.failed) : step.failed ? changed : 1 - changed;
    return { ...this.pose(token, i, now, now.clock), failed };
  }
}

/** What changes at moments of the clock, as a number that glides from each to the next. */
export const gliding = (changes: readonly { at: number; to: number }[], now: Now, glide: number): number =>
  changes.slice(1).reduce((value, { at, to }) => (at < now.clock ? value + (to - value) * smooth(now.since(at) / glide) : value), changes[0]?.to ?? 0);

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
