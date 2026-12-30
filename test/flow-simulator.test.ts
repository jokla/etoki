/** The simulator of the flow Plugin: a pure function from a Model to what is where and when. Expected values are worked out by hand. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { FlowModel } from '../plugins/flow/src/model.ts';
import { simulate, type Run } from '../plugins/flow/src/simulate.ts';

const run = (yaml: string): Run => simulate(FlowModel.parse(parse(yaml)));

/** Where every item is, in words: "1 work review", "2 queue review", "3 on write-review", "4 end merged". */
const words = (r: Run, clock: number) => r.at(clock).items.map((i) => `${i.item} ${{ way: 'on', queue: 'queue', work: 'work', end: 'end' }[i.place]} ${i.id}`);

const ONE = (more = '', source = 'every: 2, count: 3', station = 'takes: 3') => `
clock: { length: 20, speed: 4 }
sources: [{ id: changes, ${source} }]
stations: [{ id: review, ${station} }]
ends: [{ id: merged }]
connections: [{ from: changes, to: review }, { from: review, to: merged }]
${more}`;

describe('one station with one worker', () => {
  // Items leave at 0, 2 and 4 and are one unit on their way. Work: 1 to 4, 4 to 7, 7 to 10.
  const r = run(ONE());

  it('serves first come, first served, and lets the others wait', () => {
    expect(words(r, 0)).toEqual([]);
    expect(words(r, 0.5)).toEqual(['1 on changes-review']);
    expect(words(r, 3.5)).toEqual(['1 work review', '2 queue review']);
    expect(words(r, 6)).toEqual(['1 end merged', '2 work review', '3 queue review']);
    expect(words(r, 20)).toEqual(['1 end merged', '2 end merged', '3 end merged']);
  });

  it('counts what waits and what is done, as they stand just before what happens at that moment', () => {
    expect(r.at(3.5).waiting).toEqual({ changes: 0, review: 1 });
    // Item 3 arrives at 5; item 1 is done at 5.
    expect(r.at(5).waiting.review).toBe(0);
    expect(r.at(5).done.merged).toBe(0);
    expect(r.at(5.01).waiting.review).toBe(1);
    expect(r.at(5.01).done.merged).toBe(1);
    expect(r.items).toBe(3);
  });
});

/** When each item was where: [from, to] of its work at a station, by item. */
const work = (r: Run, station: string) => r.tokens.flatMap((t) => t.steps.filter((s) => s.place === 'work' && s.id === station).map((s) => [t.item, s.from, s.to]));
const ended = (r: Run) => r.tokens.flatMap((t) => t.steps.filter((s) => s.place === 'end').map((s) => [t.item, s.id, s.from]));

describe('more workers', () => {
  it('two take two items at a time', () => {
    // Items arrive at 1, 2, 3 and 4.
    const r = run(ONE('', 'every: 1, count: 4', 'takes: 3, workers: 2'));
    expect(work(r, 'review')).toEqual([[1, 1, 4], [2, 2, 5], [3, 4, 7], [4, 5, 8]]);
  });

  it('come and go at a time of the clock; who goes finishes first', () => {
    expect(work(run(ONE('events: [{ at: 5, station: review, workers: 2 }]')), 'review')).toEqual([[1, 1, 4], [2, 4, 7], [3, 5, 8]]);
    expect(work(run(ONE('events: [{ at: 3, station: review, workers: 1 }]', 'every: 1, count: 4', 'takes: 3, workers: 2')), 'review')).toEqual([[1, 1, 4], [2, 2, 5], [3, 5, 8], [4, 8, 11]]);
  });
});

describe('sources', () => {
  it('send many at once, from a start time, and again in a burst', () => {
    const r = run(ONE('events: [{ at: 6, source: changes, burst: 2 }]', 'at: 2, count: 3', 'takes: 1'));
    expect(words(r, 2)).toEqual([]);
    expect(words(r, 2.5)).toHaveLength(3);
    expect(words(r, 3.5)).toEqual(['1 work review', '2 queue review', '3 queue review']);
    expect(work(r, 'review')).toEqual([[1, 3, 4], [2, 4, 5], [3, 5, 6], [4, 7, 8], [5, 8, 9]]);
  });

  it('go on to the end of the clock without a count', () => {
    // 0, 2, ... 20.
    expect(run(ONE('', 'every: 2')).items).toBe(11);
  });
});

describe('a full queue', () => {
  const line = (room: string) =>
    run(`
clock: { length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: 5 }]
stations: [{ id: write, takes: 1${room} }, { id: review, takes: 4, room: 1 }]
ends: [{ id: merged }]
connections: [{ from: changes, to: write }, { from: write, to: review }, { from: review, to: merged }]`);

  it('keeps the item with the worker before it, who cannot start another', () => {
    const r = line('');
    expect(work(r, 'review')).toEqual([[1, 3, 7], [2, 7, 11], [3, 11, 15], [4, 15, 19], [5, 19, 23]]);
    // Item 3 is finished at 4, and leaves at 7, when item 2 makes room.
    expect(work(r, 'write')).toEqual([[1, 1, 2], [2, 2, 3], [3, 3, 7], [4, 7, 11], [5, 11, 15]]);
    expect(words(r, 6)).toEqual(['1 work review', '2 queue review', '3 work write', '4 queue write', '5 queue write']);
  });

  it('makes a source wait too', () => {
    const r = line(', room: 1');
    expect(words(r, 6)).toEqual(['1 work review', '2 queue review', '3 work write', '4 queue write']);
    expect(r.at(6).waiting).toEqual({ changes: 1, write: 1, review: 1 });
    expect(r.at(7.5).waiting.changes).toBe(0);
  });
});

describe('a halt', () => {
  it('stops work in the middle, and resume goes on from there', () => {
    // Item 1 has worked from 1 to 2, and has two units left at 5.
    const r = run(ONE('events: [{ at: 2, station: review, do: halt }, { at: 5, station: review, do: resume }]'));
    expect(work(r, 'review')).toEqual([[1, 1, 7], [2, 7, 10], [3, 10, 13]]);
    expect(r.at(5).waiting.review).toBe(1);
    expect(r.at(6).waiting.review).toBe(2);
    expect(r.halts.review).toEqual([[2, 5]]);
  });

  it('lets go what was finished at that very moment, and starts nothing', () => {
    const r = run(ONE('events: [{ at: 4, station: review, do: halt }, { at: 6, station: review, do: resume }]'));
    expect(ended(r)[0]).toEqual([1, 'merged', 5]);
    expect(work(r, 'review')).toEqual([[1, 1, 4], [2, 6, 9], [3, 9, 12]]);
  });
});

describe('an item that fails', () => {
  it('goes back to the end of the queue, and succeeds at the last try', () => {
    // It comes back at 5, together with item 3, which set off after it.
    const r = run(ONE('', undefined, 'takes: 3, fails: { items: [1], tries: 1 }'));
    expect(work(r, 'review')).toEqual([[1, 1, 4], [1, 7, 10], [2, 4, 7], [3, 10, 13]]);
    expect(ended(r)).toEqual([[1, 'merged', 11], [2, 'merged', 8], [3, 'merged', 14]]);
    const failed = (clock: number) => r.at(clock).items.filter((i) => i.failed).map((i) => i.item);
    expect([failed(4), failed(4.5), failed(9), failed(10.5)]).toEqual([[], [1], [1], []]);
  });

  it('is given up at the end named for it once every try has failed', () => {
    const r = run(ONE('', undefined, 'takes: 3, fails: { items: [1], tries: 1, then: dropped }').replace('{ id: merged }', '{ id: merged }, { id: dropped }'));
    expect(ended(r)).toEqual([[1, 'dropped', 11], [2, 'merged', 8], [3, 'merged', 14]]);
    expect(r.at(20).items[0]!.failed).toBe(true);
    expect(r.at(20).done).toEqual({ merged: 2, dropped: 1 });
  });

  it('is every so many that the station takes on', () => {
    const r = run(ONE('', 'every: 1, count: 5', 'takes: 1, workers: 3, fails: { every: 2 }'));
    expect(new Set(work(r, 'review').map(([item]) => item).filter((item, i, all) => all.indexOf(item) !== i))).toEqual(new Set([2, 4]));
  });

  it('can go back to an earlier station', () => {
    const r = run(`
clock: { length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: 1 }]
stations: [{ id: write, takes: 2 }, { id: review, takes: 1, fails: { items: [1], back: write } }]
ends: [{ id: merged }]
connections: [{ from: changes, to: write }, { from: write, to: review }, { from: review, to: merged }]`);
    expect(work(r, 'write')).toEqual([[1, 1, 3], [1, 6, 8]]);
    expect(ended(r)).toEqual([[1, 'merged', 11]]);
  });

  it('always finds room, so that no loop locks up', () => {
    const r = run(ONE('', 'every: 1, count: 6', 'takes: 1, room: 1, fails: { every: 1, tries: 2 }').replace('length: 20', 'length: 60'));
    expect(r.at(60).done.merged).toBe(6);
  });
});

describe('a free worker', () => {
  it('takes an item on without room for it to wait, however long the way', () => {
    // Two an hour could be done, and one comes: nobody ever waits.
    const r = run(`
clock: { length: 40, speed: 4, travel: 2 }
sources: [{ id: s, every: 1 }]
stations: [{ id: write, takes: 1, workers: 2 }, { id: review, takes: 1, workers: 2, room: 1 }]
ends: [{ id: e }]
connections: [{ from: s, to: write }, { from: write, to: review }, { from: review, to: e }]`);
    for (let clock = 0; clock <= 40; clock += 0.5) expect(r.at(clock).waiting).toEqual({ s: 0, write: 0, review: 0 });
  });

  it('lets a burst in: one for each of them, and as many as there is room for', () => {
    const r = run(`
clock: { length: 20, speed: 4 }
sources: [{ id: s, count: 9 }]
stations: [{ id: a, takes: 5, workers: 4, room: 2 }]
ends: [{ id: e }]
connections: [{ from: s, to: a }, { from: a, to: e }]`);
    expect(r.at(3).waiting).toEqual({ s: 3, a: 2 });
  });
});

describe('several ways out', () => {
  const split = (sends: string, count = 6) =>
    run(`
clock: { length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: ${count} }]
stations:
  - { id: triage, takes: 0.5, sends: ${sends} }
  - { id: review, takes: 1 }
  - { id: bot, takes: 1 }
ends: [{ id: merged }]
connections: [{ from: changes, to: triage }, { from: triage, to: review }, { from: triage, to: bot }, { from: review, to: merged }, { from: bot, to: merged }]
events: [{ at: 20, station: triage, sends: { review: 0, bot: 1 } }]`);
  const by = (r: Run, station: string) => work(r, station).map(([item]) => item);

  it('take items in turn, or by exact shares that are evenly spread', () => {
    expect(by(split('in-turn'), 'review')).toEqual([1, 3, 5]);
    expect(by(split('{ review: 2, bot: 1 }'), 'bot')).toEqual([3, 6]);
    // 3 to 2: ten of them are six and four, never more than two after each other.
    expect(by(split('{ review: 3, bot: 2 }', 10), 'bot')).toEqual([2, 5, 7, 10]);
  });

  it('take a copy of each item down each way, under one number', () => {
    const r = split('copies', 3);
    expect(by(r, 'review')).toEqual([1, 2, 3]);
    expect(by(r, 'bot')).toEqual([1, 2, 3]);
    expect(r.at(40).done.merged).toBe(6);
    expect(r.items).toBe(3);
  });

  it('do not count copies as items of their own where every so many fails', () => {
    const r = run(`
clock: { length: 40, speed: 4 }
sources: [{ id: s, every: 2, count: 6 }]
stations: [{ id: a, takes: 0.5, sends: copies, fails: { every: 3 } }, { id: b, takes: 0.5 }]
ends: [{ id: e }]
connections: [{ from: s, to: a }, { from: a, to: b }, { from: a, to: e }, { from: b, to: e }]`);
    expect([...new Set(r.tokens.filter((t) => t.steps.some((s) => s.failed)).map((t) => t.item))]).toEqual([3, 6]);
  });

  it('are closed by a share of 0, and opened again, at a time of the clock', () => {
    const late = run(`
clock: { length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: 30, sends: { a: 1, b: 0 } }]
stations: [{ id: a, takes: 1 }, { id: b, takes: 1 }]
ends: [{ id: merged }]
connections: [{ from: changes, to: a }, { from: changes, to: b }, { from: a, to: merged }, { from: b, to: merged }]
events: [{ at: 10, source: changes, sends: in-turn }]`);
    // Item 11 sets off at 10, when both are open: a, b, a, b ...
    expect(by(late, 'b')).toEqual([12, 14, 16, 18, 20, 22, 24, 26, 28, 30]);
  });
});

describe('the most items there can be', () => {
  const many = (count: number, sends: string) => () =>
    run(`
clock: { length: 40, speed: 4 }
sources: [{ id: s, count: ${count} }]
stations: [{ id: a, takes: 0.01, workers: 12, sends: ${sends} }, { id: b, takes: 1 }]
ends: [{ id: e }]
connections: [{ from: s, to: a }, { from: a, to: b }, { from: a, to: e }, { from: b, to: e }]`);

  it('are 400, copies included', () => {
    expect(many(400, 'in-turn')().items).toBe(400);
    expect(many(401, 'in-turn')).toThrow('more than 400 items');
    expect(many(200, 'copies')().items).toBe(200);
    expect(many(201, 'copies')).toThrow('more than 400 items');
  });
});

describe('what is written about it', () => {
  it.each(['README.md', 'plugins/flow/DIRECTOR.md'])('is right: the Model in %s runs, and reaches its ends', (file) => {
    const text = readFileSync(join(import.meta.dirname, '..', file), 'utf8');
    const [, yaml] = /```yaml\ntype: flow\/flow\n([^]*?)```/.exec(text)!;
    const r = run(yaml!);
    expect(Object.values(r.at(r.flow.clock.length).done).every((done) => done > 0)).toBe(true);
  });
});

describe('at every moment of every flow', () => {
  const flows: Record<string, string> = {};
  for (const sends of ['in-turn', 'copies', '{ review: 5, bot: 2 }'])
    for (const room of ['', 'room: 2, '])
      for (const fails of ['', 'fails: { every: 3, tries: 2, then: dropped }, ', 'fails: { items: [1, 5], tries: 1, back: write }, '])
        flows[`${sends} ${room}${fails}`] = `
clock: { length: 60, speed: 4, travel: 0.7 }
sources: [{ id: steady, every: 0.9, count: 18 }, { id: rush, at: 9, count: 12 }]
stations:
  - { id: write, takes: 1.3, workers: 2, ${room}sends: ${sends} }
  - { id: review, takes: 3.1, ${room}${fails}workers: 1 }
  - { id: bot, takes: 0.4, ${room}workers: 1 }
ends: [{ id: merged }, { id: dropped }]
connections:
  - { from: steady, to: write }
  - { from: rush, to: write }
  - { from: write, to: review }
  - { from: write, to: bot }
  - { from: bot, to: merged }
  - { from: review, to: merged }
  - { from: bot, to: dropped }
events: [{ at: 14, station: review, do: halt }, { at: 15, station: write, workers: 1 }, { at: 22, station: review, do: resume }, { at: 25, station: review, workers: 3 }]`.replace('  - { from: bot, to: dropped }\n', fails.includes('dropped') ? '' : '  - { from: review, to: dropped }\n').replace('id: review, takes: 3.1, ', `id: review, takes: 3.1, ${fails.includes('dropped') ? '' : 'sends: { merged: 9, dropped: 1 }, '}`);

  it.each(Object.keys(flows))('no item is lost or in two places: %s', (name) => {
    const r = run(flows[name]!);
    const copies = name.startsWith('copies');
    const room = name.includes('room');
    let before = 0;
    for (let clock = 0; clock <= 60; clock += 0.05) {
      const { items, waiting, done } = r.at(clock);
      const numbers = new Set(items.map((i) => i.item));
      // Everyone who ever set off is somewhere, in the order of their numbers.
      expect([...numbers]).toEqual(Array.from({ length: numbers.size }, (_, i) => i + 1));
      expect(numbers.size).toBeGreaterThanOrEqual(before);
      before = numbers.size;
      if (!copies) expect(items).toHaveLength(numbers.size);
      const workers = items.filter((i) => i.place === 'work').map((i) => `${i.id} ${i.worker}`);
      expect(new Set(workers).size).toBe(workers.length);
      expect(items.filter((i) => i.place === 'queue')).toHaveLength(waiting.write! + waiting.review! + waiting.bot!);
      expect(items.filter((i) => i.place === 'end')).toHaveLength(done.merged! + done.dropped!);
      if (room) expect(Math.max(waiting.write!, waiting.bot!)).toBeLessThanOrEqual(2);
    }
    // One stay follows the other without a gap.
    for (const { steps } of r.tokens) for (const [i, step] of steps.entries()) expect(step.from).toBe(i === 0 ? step.from : steps[i - 1]!.to);
  });
});
