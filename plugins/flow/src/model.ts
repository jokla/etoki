/** The Model of a flow: what the system is, and what happens to it. No picture and no Script in here. */
import { closest, TONES, z } from 'etoki';
import { firstOf, MAX_ITEMS, simulate } from './simulate.ts';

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

export const FlowModel = Written.transform((written): Flow => {
  const { connections: _connections, ...rest } = written;
  return { ...rest, ways: waysOf(written) };
});
void closest, firstOf, MAX_ITEMS, simulate;
