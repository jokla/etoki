/** The Model of a flow: what the system is, and what happens to it. No picture and no Script in here. */
import { closest, TONES, z } from 'etoki';
import { MAX_ITEMS, simulate } from './simulate.ts';

const Id = z.string().regex(/^[a-z][a-z0-9-]*$/, 'use lower-case letters, digits and hyphens, starting with a letter');
/** How fine the clock is: a millionth of a unit, so that 3 × 0.1 and 0.3 are the same moment. */
const Moment = z.number().min(0);
const Length = z.number().min(0.001, 'must be more than 0');

const place = {
  id: Id,
  label: z.string().min(1).optional().describe('Written beside it; the id when absent'),
  icon: z.string().min(1).optional().describe('What it is, by the name of an icon'),
  tone: z.number().int().min(1).max(TONES).optional().describe('Its colour by number, which the Style decides'),
};

const SendsSchema = z
  .union([z.enum(['in-turn', 'copies']), z.record(Id, z.number().int().min(0))], 'write in-turn, copies, or whole-number shares by where they go, e.g. { review: 3, bot: 1 }')
  .describe('Where items go when there are several ways out: in-turn, copies (one down each way), or exact shares by the id of what they lead to, e.g. { review: 3, bot: 1 }; a share of 0 closes a way');

const SourceSchema = z
  .object({
    ...place,
    every: Length.optional().describe('Units of the clock from one item to the next; without it, all of them come at once'),
    count: z.number().int().min(1).optional().describe('How many items it sends; without it, it goes on to the end of the clock'),
    at: Moment.default(0).describe('When its first item sets off'),
    sends: SendsSchema.optional(),
  })
  .strict();

const FailsSchema = z
  .object({
    items: z.array(z.number().int().min(1)).min(1).optional().describe('The items that fail here, by number'),
    every: z.number().int().min(1).optional().describe('Every so many: 4 is the fourth, eighth, ... item that this station takes on'),
    tries: z.number().int().min(0).default(1).describe('How often a failed item is tried again'),
    back: Id.optional().describe('An earlier station it goes back to; this one when absent'),
    then: Id.optional().describe('The end for items that failed every try; without one, the last try succeeds'),
  })
  .strict();

const StationSchema = z
  .object({
    ...place,
    workers: z.number().int().min(0).max(12).default(1).describe('How many items it works on at a time'),
    takes: Length.describe('Units of the clock that one worker needs for one item'),
    room: z.number().int().min(1).optional().describe('How many may wait in its queue; when it is full, the item stays with the worker before it. No limit when absent'),
    sends: SendsSchema.optional(),
    fails: FailsSchema.optional(),
  })
  .strict();

const ConnectionSchema = z.object({ id: Id.optional().describe('from-to when absent'), from: Id, to: Id }).strict();

const EventSchema = z
  .object({
    at: Moment,
    station: Id.optional(),
    source: Id.optional(),
    do: z.enum(['halt', 'resume']).optional().describe('halt: nobody starts or finishes; resume: work goes on where it stopped'),
    workers: z.number().int().min(0).max(12).optional().describe('From now on it has this many workers'),
    sends: SendsSchema.optional().describe('From now on items go this way'),
    burst: z.number().int().min(1).optional().describe('This many more items come from the source at once'),
  })
  .strict();

const ClockSchema = z
  .object({
    unit: z.string().min(1).optional().describe('What one unit is, in the singular, e.g. hour'),
    length: Length.describe('Where the clock ends; it starts at 0'),
    speed: z.number().positive().describe('Units of the clock per second of video, for a play without a duration'),
    travel: Length.default(1).describe('Units of the clock that an item is on its way along a connection'),
  })
  .strict();

const Written = z
  .object({
    clock: ClockSchema,
    sources: z.array(SourceSchema).min(1, 'a flow needs at least one source'),
    stations: z.array(StationSchema).min(1, 'a flow needs at least one station'),
    ends: z.array(z.object(place).strict()).min(1, 'a flow needs at least one end'),
    connections: z.array(ConnectionSchema),
    events: z.array(EventSchema).default([]),
    marks: z.record(Id, Moment).default({}).describe('Named moments of the clock, which a play Cue goes to; start and end always exist'),
  })
  .strict();

type Written = z.infer<typeof Written>;
export type Sends = z.infer<typeof SendsSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type Station = z.infer<typeof StationSchema>;
export type End = Written['ends'][number];
export type FlowEvent = z.infer<typeof EventSchema>;

/** One way from a place to another. `out` is the ordinary one, `back` that of failed items to be tried again, `lost` that of those given up. */
export interface Way {
  id: string;
  from: string;
  to: string;
  kind: 'out' | 'back' | 'lost';
}

/** A flow as the simulator and the Component read it: as written, with every way in one list. */
export interface Flow extends Omit<Written, 'connections'> {
  ways: Way[];
}

export const queueId = (station: string) => `${station}-queue`;
const waysOf = ({ connections, stations }: Written): Way[] => {
  const lost = (from: string, to: string) => stations.some((s) => s.id === from && s.fails?.then === to);
  const ways = connections.map(({ id, from, to }): Way => ({ id: id ?? `${from}-${to}`, from, to, kind: lost(from, to) ? 'lost' : 'out' }));
  for (const { id, fails } of stations) {
    if (fails === undefined) continue;
    if (fails.then !== undefined && !ways.some((w) => w.from === id && w.to === fails.then)) ways.push({ id: `${id}-${fails.then}`, from: id, to: fails.then, kind: 'lost' });
    if (fails.tries > 0) ways.push({ id: `${id}-again`, from: id, to: fails.back ?? id, kind: 'back' });
  }
  return ways;
};

/** What an author is told: where in the file, and what to do. */
type Report = (path: (string | number)[], message: string) => void;

const quoted = (ids: readonly string[]) => ids.map((id) => `"${id}"`).join(', ');
const unknown = (what: string, id: string, known: readonly string[]) => {
  const near = closest(id, [...known]);
  return `no ${what} "${id}"${near !== undefined ? `; did you mean "${near}"?` : ` (there ${known.length === 1 ? 'is' : 'are'}: ${known.join(', ') || 'none'})`}`;
};

function checkNames(flow: Written, report: Report): void {
  const taken = new Map<string, string>([['clock', 'the clock']]);
  const claim = (id: string, path: (string | number)[], what: string) => {
    if (/^item-\d+$/.test(id)) report(path, `"${id}" is what the item with that number is called; choose another id`);
    else if (taken.has(id)) report(path, `"${id}" is already ${taken.get(id)}; every id is used once`);
    else taken.set(id, what);
  };
  for (const [list, what] of [['sources', 'a source'], ['stations', 'a station'], ['ends', 'an end']] as const) flow[list].forEach(({ id }, i) => claim(id, [list, i, 'id'], what));
  flow.stations.forEach(({ id, fails }, i) => {
    claim(queueId(id), ['stations', i, 'id'], `the queue of "${id}"`);
    if (fails !== undefined && fails.tries > 0) claim(`${id}-again`, ['stations', i, 'id'], `the way of failed items from "${id}"`);
  });
  for (const way of waysOf(flow)) if (way.kind !== 'back') claim(way.id, ['connections'], `the connection from "${way.from}" to "${way.to}"`);
}

function checkConnections(flow: Written, report: Report): void {
  const [sources, stations, ends] = [flow.sources, flow.stations, flow.ends].map((list) => list.map((p) => p.id)) as [string[], string[], string[]];
  let known = true;
  const wrong = (path: (string | number)[], message: string) => {
    known = false;
    report(path, message);
  };
  flow.connections.forEach(({ from, to }, i) => {
    if (ends.includes(from)) wrong(['connections', i, 'from'], `"${from}" is an end, and nothing leaves it; make it a station, or turn the connection around`);
    else if (![...sources, ...stations].includes(from)) wrong(['connections', i, 'from'], unknown('source or station', from, [...sources, ...stations]));
    if (sources.includes(to)) wrong(['connections', i, 'to'], `"${to}" is a source, and nothing goes there; make it a station, or turn the connection around`);
    else if (![...stations, ...ends].includes(to)) wrong(['connections', i, 'to'], unknown('station or end', to, [...stations, ...ends]));
  });
  flow.stations.forEach(({ fails }, i) => {
    if (fails?.then !== undefined && !ends.includes(fails.then)) wrong(['stations', i, 'fails', 'then'], unknown('end', fails.then, ends));
    if (fails?.back !== undefined && !stations.includes(fails.back)) wrong(['stations', i, 'fails', 'back'], unknown('station', fails.back, stations));
  });
  // What follows from the ways would only repeat what is wrong with them.
  if (!known) return;

  const ways = waysOf(flow).filter((w) => w.kind !== 'back');
  const after = (id: string) => ways.filter((w) => w.from === id).map((w) => w.to);
  const reachedFrom = (starts: readonly string[]) => {
    const seen = new Set<string>();
    const open = [...starts];
    while (open.length > 0) for (const next of after(open.pop()!)) if (!seen.has(next)) open.push(next), seen.add(next);
    return seen;
  };
  const round = stations.find((id) => reachedFrom([id]).has(id));
  if (round !== undefined) return report(['connections'], `they lead from "${round}" back to itself; items only go round when they fail, so leave out one of them and give a station "fails" with "back"`);
  const reached = reachedFrom(sources);
  const outOf = (id: string) => ways.filter((w) => w.from === id && w.kind === 'out');
  for (const [list, what] of [['sources', 'source'], ['stations', 'station']] as const) {
    flow[list].forEach(({ id, sends }, i) => {
      const out = outOf(id);
      if (what === 'station' && !reached.has(id)) report([list, i], `nothing reaches the station "${id}"; add a connection to it, or leave it out`);
      if (out.length === 0) report([list, i], `the ${what} "${id}" leads nowhere; add a connection from it to a station or an end`);
      if (out.length > 1 && sends === undefined) report([list, i], `"${id}" has ${out.length} ways out (${quoted(out.map((w) => w.to))}); say how items choose, with sends: in-turn, sends: copies, or shares such as sends: { ${out.map((w) => `${w.to}: 1`).join(', ')} }`);
      if (sends !== undefined) checkSends(id, sends, out, [list, i, 'sends'], report);
    });
  }
  flow.ends.forEach(({ id }, i) => {
    if (!reached.has(id)) report(['ends', i], `nothing reaches the end "${id}"; add a connection to it, or leave it out`);
  });
  flow.stations.forEach(({ id, fails }, i) => {
    if (fails?.back !== undefined && fails.back !== id && !reachedFrom([fails.back]).has(id)) report(['stations', i, 'fails', 'back'], `"${fails.back}" does not come before "${id}", so an item sent there would not come back; name an earlier station, or leave "back" out for the queue of "${id}"`);
  });
  flow.events.forEach(({ station, source, sends }, i) => {
    const id = station ?? source;
    if (sends !== undefined && id !== undefined) checkSends(id, sends, outOf(id), ['events', i, 'sends'], report);
  });
}

function checkSends(id: string, sends: Sends, out: readonly Way[], path: (string | number)[], report: Report): void {
  if (out.length < 2) return report(path, `"${id}" has only one way out, so there is nothing to choose; add a connection, or leave "sends" out`);
  if (typeof sends !== 'object') return;
  const known = out.map((w) => w.to);
  for (const to of Object.keys(sends)) if (!known.includes(to)) report([...path, to], unknown(`way from "${id}" to`, to, known));
  if (Object.values(sends).every((share) => share === 0)) report(path, 'every share is 0, so items could go nowhere; halt the station instead');
}

function checkTimes(flow: Written, report: Report): void {
  const { length } = flow.clock;
  const within = (at: number, path: (string | number)[], what: string) => {
    if (at > length) report(path, `${what} is at ${at}, but the clock ends at ${length}; make clock.length longer, or put it earlier`);
  };
  for (const [name, at] of Object.entries(flow.marks)) {
    if (name === 'start' || name === 'end') report(['marks', name], `"${name}" always exists: it is where the clock ${name === 'start' ? 'starts' : 'ends'}; choose another name`);
    else within(at, ['marks', name], `the Mark "${name}"`);
  }
  flow.sources.forEach(({ id, at, every, count }, i) => {
    within(at, ['sources', i, 'at'], `the first item of "${id}"`);
    if (every === undefined && count === undefined) report(['sources', i], `"${id}" says neither how often nor how many; give it "every" for a steady stream, "count" for that many at once, or both`);
  });
  const halted = new Set<string>();
  const order = flow.events.map((event, i) => ({ event, i })).sort((a, b) => a.event.at - b.event.at);
  for (const { event, i } of order) {
    const { at, station, source, do: act, workers, sends, burst } = event;
    within(at, ['events', i, 'at'], 'this event');
    if ((station === undefined) === (source === undefined)) {
      report(['events', i], 'an event happens to one station or one source; name it with "station" or "source"');
      continue;
    }
    const [what, id, known] = station !== undefined ? ['station', station, flow.stations.map((s) => s.id)] as const : ['source', source!, flow.sources.map((s) => s.id)] as const;
    if (!known.includes(id)) {
      report(['events', i, what], unknown(what, id, known));
      continue;
    }
    if (what === 'station' && burst !== undefined) report(['events', i, 'burst'], 'only a source sends a burst; name it with "source"');
    if (what === 'source' && (act !== undefined || workers !== undefined)) report(['events', i], 'only a station can halt, resume or change its workers; name it with "station"');
    if ([act, workers, sends, burst].every((v) => v === undefined)) report(['events', i], `nothing happens here; add ${what === 'station' ? '"do" (halt or resume), "workers" or "sends"' : '"burst" or "sends"'}`);
    if (act === 'halt' && halted.has(id)) report(['events', i, 'do'], `"${id}" is already halted at ${at}; resume it first, or leave this out`);
    if (act === 'resume' && !halted.has(id)) report(['events', i, 'do'], `"${id}" is not halted at ${at}; halt it first, or leave this out`);
    if (act === 'halt') halted.add(id);
    if (act === 'resume') halted.delete(id);
  }
  flow.stations.forEach(({ id, fails }, i) => {
    if (fails === undefined) return;
    if ((fails.items === undefined) === (fails.every === undefined)) report(['stations', i, 'fails'], `say which items fail at "${id}": either "items" by number, e.g. [7], or "every", e.g. 4 for every fourth`);
    if (fails.tries === 0 && fails.then === undefined) report(['stations', i, 'fails'], 'items that are not tried again need an end to go to; name it with "then", or give more "tries"');
  });
}

/** What only shows once the flow has run. */
function checkRun(flow: Flow, report: Report): void {
  const run = simulate(flow);
  if (run.tooMany) return report(['sources'], `they send more than ${MAX_ITEMS} items by ${flow.clock.length}, which nobody could follow and no picture could show smoothly; use a longer "every", a smaller "count" or a shorter clock.length`);
  flow.stations.forEach(({ id, fails }, i) => {
    fails?.items?.forEach((item, k) => {
      const came = run.tokens.some((t) => t.item === item && t.steps.some((s) => s.place === 'work' && s.id === id));
      if (!came) report(['stations', i, 'fails', 'items', k], `item ${item} never gets to "${id}" (${item > run.items ? `only ${run.items} items set off by the end of the clock, numbered from 1` : 'it goes another way, or the clock ends first'})`);
    });
  });
}

export const FlowModel = Written.superRefine((flow, ctx) => {
  const report: Report = (path, message) => ctx.addIssue({ code: 'custom', path, message });
  checkNames(flow, report);
  checkConnections(flow, report);
  checkTimes(flow, report);
})
  .transform((written): Flow => {
    const { connections: _connections, ...rest } = written;
    return { ...rest, ways: waysOf(written) };
  })
  .superRefine((flow, ctx) => checkRun(flow, (path, message) => ctx.addIssue({ code: 'custom', path, message })));
