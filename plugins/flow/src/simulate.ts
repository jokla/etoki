/**
 * The simulator: from a Model to what is where and when. The whole run is worked out once, from moment to
 * moment at which something happens, without chance; `at` then only looks things up, so any moment can be asked for.
 *
 * What happens at one moment, in this order: items arrive, work gets finished and leaves, the Model's events,
 * sources send, and whoever can go on goes on.
 */
import type { Flow, Sends, Station, Way } from './model.ts';

/** Copies included. A Presentation draws this many in under half of the 16.7 ms that a frame has at 60 a second; with twice as many it drops frames. */
export const MAX_ITEMS = 400;

/** One stay of an item: on a way, in a queue, with a worker, or at its end. */
export interface Step {
  place: 'way' | 'queue' | 'work' | 'end';
  /** The way, station or end. */
  id: string;
  /** It lasts from here to there on the clock. */
  from: number;
  to: number;
  /** It failed, and has not succeeded since. */
  failed: boolean;
  /** Which of the station's workers has it, from 0; on a way, which one it came from. */
  worker?: number;
  /** In a queue: its place among all who were ever in it, from 0. */
  order?: number;
  /** When its work was finished. Until `to` it then waited for room ahead. */
  finished?: number;
}

/** One item on its way through, or one of its copies. */
export interface Token {
  item: number;
  /** Where in the flow it came from. */
  source: string;
  steps: Step[];
}

export interface Placed extends Step {
  item: number;
}

/** The flow at one moment, just before what happens at it. */
export interface Moment {
  items: Placed[];
  /** How many wait: in each station's queue, and at each source because there is no room ahead. */
  waiting: Record<string, number>;
  /** How many have reached each end. */
  done: Record<string, number>;
}

type Changes<T> = { at: number; to: T }[];

export interface Run {
  flow: Flow;
  /** How many items set off by the end of the clock; they are numbered from 1 in that order. */
  items: number;
  tokens: Token[];
  /** When each station was halted: from and to. */
  halts: Record<string, [number, number][]>;
  /** How many workers each station has, and from when. */
  workers: Record<string, Changes<number>>;
  /** What each station and source sends where, and from when; only of those with several ways out. */
  sends: Record<string, Changes<Sends>>;
  /** How many wait at each source, and from when. */
  held: Record<string, Changes<number>>;
  /** More items than can be shown: the run stopped there. */
  tooMany: boolean;
  at(clock: number): Moment;
}

/** The clock is as fine as a millionth of a unit, so that times reached by different sums, 3 × 0.1 and 0.3, are the same moment. */
const tidy = (t: number) => Math.round(t * 1e6) / 1e6;

/** What stood just before a moment. */
const before = <T>(changes: Changes<T>, clock: number): T | undefined => changes.findLast(({ at }) => at < clock)?.to;

/** Picks one way after the other, by exact shares, each as evenly spread as it can be. */
class Chooser {
  private sent = new Map<string, number>();
  constructor(
    readonly ways: readonly Way[],
    private sends: Sends | undefined,
  ) {}

  change(sends: Sends) {
    this.sends = sends;
    this.sent = new Map();
  }

  /** The ways that the next item takes: one, or all of them for copies. */
  next(): readonly Way[] {
    if (this.sends === 'copies' || this.ways.length < 2) return this.ways;
    let best: { way: Way; sent: number; share: number } | undefined;
    for (const way of this.ways) {
      const share = typeof this.sends === 'object' ? (this.sends[way.to] ?? 0) : 1;
      const sent = (this.sent.get(way.id) ?? 0) + 1;
      if (share > 0 && (best === undefined || sent * best.share < best.sent * share)) best = { way, sent, share };
    }
    return best === undefined ? [] : [best.way];
  }

  took(ways: readonly Way[]) {
    for (const { id } of ways) this.sent.set(id, (this.sent.get(id) ?? 0) + 1);
  }
}

interface Busy {
  token: Token;
  /** Units of work left, counted from `since`. */
  left: number;
  since: number;
  /** Where it goes, once the work is finished. */
  out?: { ways: readonly Way[] | 'ordinary'; since: number };
}

class StationState {
  queue: Token[] = [];
  /** How many were ever in the queue. */
  queued = 0;
  /** Set off for the queue and not there yet. */
  coming = 0;
  halted = false;
  busy: (Busy | undefined)[] = [];
  workers: number;
  /** How many items it has taken on, those that came back not counted again. */
  taken = 0;
  /** Which of those each item was, as `fails.every` counts, and how often it was tried again. */
  seen = new Map<Token, { nth: number; tries: number }>();
  constructor(
    readonly model: Station,
    readonly chooser: Chooser,
  ) {
    this.workers = model.workers;
  }

  /** Whether one more may set off for it. A free worker takes an item on without it having to wait, so that needs no room. */
  get hasRoom() {
    const free = this.halted ? 0 : Math.max(0, this.workers - this.busy.filter((b) => b !== undefined).length);
    return this.queue.length + this.coming < (this.model.room ?? Infinity) + free;
  }
}

export function simulate(flow: Flow): Run {
  const { length, travel } = flow.clock;
  const outOf = (id: string) => flow.ways.filter((w) => w.from === id && w.kind === 'out');
  const stations = new Map(flow.stations.map((s) => [s.id, new StationState(s, new Chooser(outOf(s.id), s.sends))]));
  const sources = flow.sources.map((model) => ({ model, chooser: new Chooser(outOf(model.id), model.sends), due: tidy(model.at) as number | undefined, sent: 0, held: 0, stuck: false }));
  const tokens: Token[] = [];
  const onWay: { token: Token; way: Way; at: number }[] = [];
  const perPlace = <T>(ids: string[], first: () => T): Record<string, T> => Object.fromEntries(ids.map((id) => [id, first()]));
  const stationIds = flow.stations.map((s) => s.id);
  const several = [...flow.sources, ...flow.stations].filter((p) => p.sends !== undefined);
  const run: Omit<Run, 'at'> = {
    flow,
    items: 0,
    tokens,
    halts: perPlace(stationIds, () => []),
    workers: Object.fromEntries(flow.stations.map((s) => [s.id, [{ at: 0, to: s.workers }]])),
    sends: Object.fromEntries(several.map((p) => [p.id, [{ at: 0, to: p.sends! }]])),
    held: perPlace(flow.sources.map((s) => s.id), () => []),
    tooMany: false,
  };
  const events = flow.events.map((event, i) => ({ ...event, at: tidy(event.at), i })).sort((a, b) => a.at - b.at || a.i - b.i);
  let now = 0;

  const stay = (token: Token, step: Omit<Step, 'from' | 'to' | 'failed'>, failed = token.steps.at(-1)?.failed ?? false) => {
    const last = token.steps.at(-1);
    if (last !== undefined) last.to = now;
    // One that did not have to wait was never in the queue.
    if (last?.place === 'queue' && last.from === now) token.steps.pop();
    token.steps.push({ ...step, from: now, to: Infinity, failed });
  };
  const setOff = (token: Token, way: Way, { failed, worker }: { failed?: boolean; worker?: number } = {}) => {
    stay(token, { place: 'way', id: way.id, ...(worker !== undefined ? { worker } : {}) }, failed);
    onWay.push({ token, way, at: tidy(now + travel) });
    const ahead = stations.get(way.to);
    if (ahead !== undefined) ahead.coming++;
  };
  const free = (ways: readonly Way[]) => ways.length > 0 && ways.every((w) => stations.get(w.to)?.hasRoom ?? true);
  /** A copy begins where it parts from the item: before that, there is only one of them. */
  const copyOf = (token: Token): Token => {
    const copy = { ...token, steps: [] };
    tokens.push(copy);
    run.tooMany ||= tokens.length > MAX_ITEMS;
    for (const { seen } of stations.values()) if (seen.has(token)) seen.set(copy, { ...seen.get(token)! });
    return copy;
  };

  const finish = (station: StationState, busy: Busy) => {
    const { fails, id } = station.model;
    const seen = station.seen.get(busy.token)!;
    const step = busy.token.steps.at(-1)!;
    step.finished = now;
    const failed = fails !== undefined && (fails.items?.includes(busy.token.item) === true || (fails.every !== undefined && seen.nth % fails.every === 0));
    if (failed && seen.tries < fails.tries) {
      seen.tries++;
      busy.out = { ways: flow.ways.filter((w) => w.from === id && w.kind === 'back'), since: now };
    } else if (failed && fails.then !== undefined) busy.out = { ways: flow.ways.filter((w) => w.from === id && w.kind === 'lost'), since: now };
    else busy.out = { ways: 'ordinary', since: now };
  };

  /** Let go whoever is ready and has room ahead: who has waited longest first, then in the Model's order. True if anyone went. */
  const letGo = (): boolean => {
    const ready = [...stations.values()].flatMap((station) => (station.halted ? [] : station.busy.flatMap((busy, worker) => (busy?.out === undefined ? [] : [{ station, busy, worker, out: busy.out }]))));
    ready.sort((a, b) => a.out.since - b.out.since);
    let went = false;
    for (const { station, busy, worker, out } of ready) {
      const failed = out.ways !== 'ordinary';
      const ways = out.ways === 'ordinary' ? station.chooser.next() : out.ways;
      if (!failed && !free(ways)) continue;
      if (!failed) station.chooser.took(ways);
      const all = ways.map((way, i) => ({ way, token: i === 0 ? busy.token : copyOf(busy.token) }));
      for (const { way, token } of all) setOff(token, way, { failed, worker });
      station.busy[worker] = undefined;
      went = true;
    }
    for (const source of sources) {
      while (source.held > 0 && !run.tooMany) {
        const ways = source.chooser.next();
        if (!free(ways)) break;
        source.chooser.took(ways);
        source.held--;
        // It waited with the item it had made, and only now makes the next.
        if (source.stuck) {
          source.stuck = false;
          source.due = source.model.count === undefined || source.sent < source.model.count ? tidy(now + source.model.every!) : undefined;
        }
        run.items++;
        const item = run.items;
        for (const way of ways) {
          const token: Token = { item, source: source.model.id, steps: [] };
          tokens.push(token);
          setOff(token, way);
        }
        run.tooMany ||= tokens.length > MAX_ITEMS;
        went = true;
      }
    }
    return went;
  };

  const start = (): boolean => {
    let started = false;
    for (const station of stations.values()) {
      if (station.halted) continue;
      while (station.queue.length > 0 && station.busy.filter((b) => b !== undefined).length < station.workers) {
        const token = station.queue.shift()!;
        const at = station.busy.findIndex((b) => b === undefined);
        const worker = at < 0 ? station.busy.length : at;
        station.busy[worker] = { token, left: station.model.takes, since: now };
        if (!station.seen.has(token)) station.seen.set(token, { nth: ++station.taken, tries: 0 });
        stay(token, { place: 'work', id: station.model.id, worker });
        started = true;
      }
    }
    return started;
  };

  const happen = (event: (typeof events)[number]) => {
    const station = event.station === undefined ? undefined : stations.get(event.station);
    if (station !== undefined) {
      const { id } = station.model;
      if (event.do === 'halt' && !station.halted) {
        station.halted = true;
        run.halts[id]!.push([now, Infinity]);
        for (const busy of station.busy) if (busy !== undefined && busy.out === undefined) busy.left = tidy(busy.left - (now - busy.since));
      }
      if (event.do === 'resume' && station.halted) {
        station.halted = false;
        run.halts[id]!.at(-1)![1] = now;
        for (const busy of station.busy) if (busy !== undefined) busy.since = now;
      }
      if (event.workers !== undefined) {
        station.workers = event.workers;
        run.workers[id]!.push({ at: now, to: event.workers });
      }
    }
    const source = sources.find((s) => s.model.id === event.source);
    if (source !== undefined && event.burst !== undefined) source.held += event.burst;
    if (event.sends !== undefined) {
      (station ?? source)?.chooser.change(event.sends);
      run.sends[(event.station ?? event.source)!]?.push({ at: now, to: event.sends });
    }
  };

  const endOf = (busy: Busy) => tidy(busy.since + busy.left);
  const nextMoment = (): number => {
    let next = Infinity;
    for (const { at } of onWay) next = Math.min(next, at);
    for (const { halted, busy } of stations.values()) if (!halted) for (const b of busy) if (b !== undefined && b.out === undefined) next = Math.min(next, endOf(b));
    if (events[0] !== undefined) next = Math.min(next, events[0].at);
    for (const { due } of sources) if (due !== undefined) next = Math.min(next, due);
    return next;
  };

  for (now = nextMoment(); now <= length && !run.tooMany; now = nextMoment()) {
    // Those who set off first arrive first; `onWay` is in that order, for every way takes as long.
    while (onWay[0] !== undefined && onWay[0].at <= now) {
      const { token, way } = onWay.shift()!;
      const station = stations.get(way.to);
      if (station === undefined) stay(token, { place: 'end', id: way.to });
      else {
        station.coming--;
        station.queue.push(token);
        stay(token, { place: 'queue', id: way.to, order: station.queued++ });
      }
    }
    for (const station of stations.values()) if (!station.halted) for (const busy of station.busy) if (busy !== undefined && busy.out === undefined && endOf(busy) <= now) finish(station, busy);
    // What was finished at the moment of a halt still leaves.
    if (events[0]?.at === now) letGo();
    while (events[0] !== undefined && events[0].at <= now) happen(events.shift()!);
    for (const source of sources) {
      if (source.due === undefined || source.due > now) continue;
      const { every, count } = source.model;
      source.due = undefined;
      if (every === undefined) source.held += count!;
      else {
        source.held++;
        source.sent++;
        source.stuck = true;
      }
    }
    for (let more = true; more; ) {
      const went = letGo();
      more = start() || went;
    }
    for (const { model, held } of sources) {
      const log = run.held[model.id]!;
      if ((log.at(-1)?.to ?? 0) !== held) log.push({ at: now, to: held });
    }
  }
  tokens.sort((a, b) => a.item - b.item);

  return {
    ...run,
    at(clock) {
      const items = tokens.flatMap((token): Placed[] => {
        const step = stepAt(token, clock);
        return step === undefined ? [] : [{ item: token.item, ...step }];
      });
      const count = (place: Step['place'], id: string) => items.filter((i) => i.place === place && i.id === id).length;
      return {
        items,
        waiting: Object.fromEntries([...flow.sources.map(({ id }) => [id, before(run.held[id]!, clock) ?? 0]), ...stationIds.map((id) => [id, count('queue', id)])]),
        done: Object.fromEntries(flow.ends.map(({ id }) => [id, count('end', id)])),
      };
    },
  };
}

/** Where an item is at a moment, just before what happens at it; undefined while it has not set off. */
export const stepAt = (token: Token, clock: number): Step | undefined => token.steps.findLast((s) => s.from < clock);
