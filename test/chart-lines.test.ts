/** The core chart's lines, from measured points and from named shapes, through the frame function. */
import { describe, expect, it } from 'vitest';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import { captionBand } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { load, parts, STYLES, write } from './support/chart.ts';
import { boxOf, overlap, problemsOf, type Rect } from './support/project.ts';

type Point = [number, number];
/** Where a line of an Element goes. */
const course = (doc: Document, id: string, role = 'line'): Point[] => {
  const d = parts(doc, id, role)[0]?.getAttribute('d') ?? '';
  return [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
};
const texts = (doc: Document, role: string) => parts(doc, 'load', role).map((el) => el.textContent);

const ROUNDS = '{ id: rounds, label: Rounds, points: { before: [[1, 2], [2, 4], [3, 3], [5, 4]], after: [[1, 2], [2, 1], [3, 1], [5, 0]] } }';
const POINTS = `{ layout: lines, title: Review rounds, x: Week, y: Rounds, series: [${ROUNDS}, { id: goal, label: Goal, points: [[1, 1], [5, 1]] }] }`;

describe('a line through points', () => {
  it('goes through each of them, on axes that have their numbers', () => {
    const doc = load(POINTS).at(0);
    const [a, b, c, d] = course(doc, 'rounds') as [Point, Point, Point, Point];
    expect(course(doc, 'rounds')).toHaveLength(4);
    // Across by x, up by y.
    expect((b[0] - a[0]) / (d[0] - a[0])).toBeCloseTo(1 / 4);
    expect((c[0] - a[0]) / (d[0] - a[0])).toBeCloseTo(2 / 4);
    expect((a[1] - b[1]) / (a[1] - c[1])).toBeCloseTo(2);
    expect(d[1]).toBeCloseTo(b[1]);
    expect(texts(doc, 'number-up')).toEqual(['0', '1', '2', '3', '4']);
    expect(texts(doc, 'number-across')).toEqual(['1', '2', '3', '5']);
    expect(parts(doc, 'rounds', 'point')).toHaveLength(4);
    const said = doc.querySelector('[data-etoki-id="load"]')!.textContent;
    for (const word of ['Review rounds', 'Week', 'Rounds', 'Goal']) expect(said).toContain(word);
  });
});

const WAVE = '{ id: calm, label: Rounds, shape: wave, level: { before: 2.4, after: 1.4 }, height: { before: 1.1, after: 0.9 }, damping: { before: 0, after: 5 }, noise: 0.4, cycles: 7 }';
const TRUST = '{ id: trust, label: Trust, shape: fall, from: 3, to: { before: 3, after: 0.3 }, steepness: 22 }';
const SHAPED = `{ layout: lines, title: It settles, x: Time, y: How much, limits: [{ id: cap, label: Too much, value: 3.2 }], series: [${WAVE}, ${TRUST}] }`;
const spread = (line: Point[]) => Math.max(...line.map(([, y]) => y)) - Math.min(...line.map(([, y]) => y));
const MOVE = { say: ['Look at this.', 'Now {load show after 1s} it moves.'] };

describe('a line that is a shape', () => {
  it('is drawn on axes without a single number, whatever stands around it', () => {
    const doc = load(SHAPED.replace('{ layout', '{ min: -1, max: 40, layout')).at(0);
    const said = doc.querySelector('[data-etoki-id="load"]')!.textContent!;
    for (const word of ['It settles', 'Time', 'How much', 'Too much', 'Rounds', 'Trust']) expect(said).toContain(word);
    expect(said).not.toMatch(/\d/);
    expect(parts(doc, 'load', 'axis')).toHaveLength(2);
    expect(parts(doc, 'load', 'point')).toEqual([]);
  });

  it('swings, then settles, while a level collapses', () => {
    const { at, settled } = load(SHAPED, MOVE);
    const [before, after] = settled.map((time) => at(time));
    const end = (doc: Document, id: string) => course(doc, id).slice(-60);
    expect(spread(end(after!, 'calm'))).toBeLessThan(spread(end(before!, 'calm')) / 20);
    expect(spread(course(before!, 'trust'))).toBe(0);
    expect(spread(course(after!, 'trust'))).toBeGreaterThan(300);
  });

  it('has the same noise in every render, and another where its Element has another id', () => {
    const line = (params: string) => course(load(params).at(0), params.includes('calm') ? 'calm' : 'other');
    expect(line(SHAPED)).toEqual(line(SHAPED));
    // Nothing but the id counts: not its place, its name or its colour.
    expect(line(`{ layout: lines, title: It settles, x: Time, y: How much, limits: [{ id: cap, label: Too much, value: 3.2 }], series: [${TRUST.replace('trust', 'first')}, ${WAVE.replace('label: Rounds', 'label: Counts, tone: 4')}] }`)).toEqual(line(SHAPED));
    expect(line(SHAPED.replace('id: calm', 'id: other'))).not.toEqual(line(SHAPED));
  });

  it('stays a smooth line on the way, between where it was and where it goes', () => {
    const { at, cue } = load(SHAPED, MOVE);
    const lines = [0, 0.3, 0.5, 0.7, 1].map((time) => course(at(cue(0) + time), 'calm'));
    const ends = lines.map((line) => spread(line.slice(-60)));
    expect([...ends].sort((a, b) => b - a)).toEqual(ends);
    for (const line of lines) {
      expect(line.length).toBe(lines[0]!.length);
      expect(line.map(([x]) => x)).toEqual(lines[0]!.map(([x]) => x));
      line.slice(1).forEach(([, y], i) => expect(Math.abs(y - line[i]![1])).toBeLessThan(40));
    }
  });
});

describe('the axes of measured lines', () => {
  const one = (points: string, more = '') => load(`{ layout: lines, ${more} series: [{ id: a, label: A, points: ${points} }] }`).at(0);

  it('start at zero where that is near, and elsewhere with their numbers', () => {
    expect(texts(one('[[1, 20], [2, 95]]'), 'number-up')).toEqual(['0', '20', '40', '60', '80', '100']);
    const high = one('[[1, 97.2], [2, 96.1]]', 'suffix: "%",');
    expect(texts(high, 'number-up')).toEqual(['96.0%', '96.2%', '96.4%', '96.6%', '96.8%', '97.0%', '97.2%']);
    expect(parts(high, 'load', 'zero')).toEqual([]);
    expect(texts(one('[[1, 97.2], [2, 96.1]]', 'min: 0,'), 'number-up')[0]).toBe('0');
  });

  it('go below zero, and write numbers as their author asked', () => {
    const doc = one('[[2019, 1200], [2020, -1500]]', 'prefix: "$",');
    expect(texts(doc, 'number-up')).toEqual(['-$1,500', '-$1,000', '-$500', '$0', '$500', '$1,000', '$1,500']);
    expect(texts(doc, 'number-across')).toEqual(['2019', '2020']);
    const zero = Number(parts(doc, 'load', 'zero')[0]!.getAttribute('points')!.split(/[ ,]/)[1]);
    const [from, to] = course(doc, 'a') as [Point, Point];
    expect(from[1]).toBeLessThan(zero);
    expect((zero - from[1]) / (to[1] - zero)).toBeCloseTo(1200 / 1500);
    expect(texts(one('[[1, 1], [2, 3]]', 'decimals: 1,'), 'number-up')[1]).toMatch(/^\d\.\d$/);
    // No number is rounded to what it is not.
    expect(texts(one('[[1, 0.1], [2, 0.4]]', 'decimals: 0,'), 'number-up')).toEqual(['0', '1']);
  });

  it('hold every Version and limit, and are widened by "min" and "max"', () => {
    const params = `{ layout: lines, limits: [{ id: top, label: Top, value: 8 }], series: [${ROUNDS}] }`;
    const { at, cue, end } = load(params, MOVE);
    const axes = (doc: Document) => ['number-up', 'number-across', 'grid', 'zero'].map((role) => parts(doc, 'load', role).map((el) => el.outerHTML));
    expect(texts(at(0), 'number-up').at(-1)).toBe('8');
    for (const time of [cue(0) + 0.5, end]) expect(axes(at(time))).toEqual(axes(at(0)));
    const wide = texts(load(params.replace('{ layout', '{ min: -10, max: 30, layout')).at(0), 'number-up');
    expect([wide[0], wide.at(-1)]).toEqual(['-10', '30']);
  });

  it('tell apart values that are large and close together', () => {
    const doc = one('[[1, 1000000000001], [2, 1000000000002]]');
    expect(doc.documentElement.outerHTML).not.toContain('NaN');
    const [from, to] = course(doc, 'a') as [Point, Point];
    expect(from[1]).toBeGreaterThan(to[1]);
    expect(texts(doc, 'number-up').slice(0, 2)).toEqual(['1,000,000,000,001.0', '1,000,000,000,001.2']);
  });

  it('have round numbers across where those that were measured have no room', () => {
    const doc = one(`[${Array.from({ length: 61 }, (_, i) => `[${i}, ${i % 7}]`).join(', ')}]`);
    expect(texts(doc, 'number-across')).toEqual(['0', '10', '20', '30', '40', '50', '60']);
    expect(parts(doc, 'a', 'point')).toEqual([]);
  });
});

describe('show and reveal', () => {
  it('move all lines or one, and nothing without a Cue', () => {
    const two = `{ layout: lines, series: [${ROUNDS}, ${ROUNDS.replace('id: rounds', 'id: other')}] }`;
    const { at, cue, end } = load(two, { say: ['Look at this.', 'Now {rounds show after 1s} one moves.', 'Then {load show after 1s} all.'] });
    const [start, before] = [course(at(0), 'rounds'), course(at(cue(0) - 0.05), 'rounds')];
    expect(before).toEqual(start);
    const [half, one] = [course(at(cue(0) + 0.5), 'rounds'), course(at(cue(0) + 1), 'rounds')];
    half.forEach(([x, y], i) => {
      expect(x).toBe(start[i]![0]);
      expect(y).toBeCloseTo((start[i]![1] + one[i]![1]) / 2, 0);
    });
    expect(course(at(cue(0) + 1), 'other')).toEqual(start);
    expect(course(at(end), 'other')).toEqual(one);
    expect(course(at(end), 'rounds')).toEqual(one);
  });

  it('draw a line from left to right, its name last and its trace with it', () => {
    const { at, cue, end } = load(POINTS, { more: '', say: ['Look {load appear} {load reveal 1s} at this.', 'Now {rounds show after 0.2s} {rounds hide 0.2s} then we {rounds appear} {rounds reveal 1s} again.'] });
    const [doc, whole] = [at(cue(0) + 0.5), course(at(cue(2) - 0.05), 'rounds')];
    const [first, last] = [whole[0]!, whole.at(-1)!];
    expect(course(doc, 'rounds').at(-1)![0]).toBeCloseTo((first[0] + last[0]) / 2, 0);
    // What is drawn is where it stays.
    expect(course(doc, 'rounds').slice(0, 3)).toEqual(whole.slice(0, 3));
    const name = (time: number) => Number(parts(at(time), 'rounds', 'name')[0]!.getAttribute('opacity') ?? 1);
    expect([name(cue(0) + 0.5), name(cue(0) + 1)]).toEqual([0, 1]);
    const again = at(cue(4) + 0.5);
    expect(course(again, 'rounds', 'trace').at(-1)![0]).toBe(course(again, 'rounds').at(-1)![0]);
    expect(course(at(end), 'rounds', 'trace')).toEqual(whole);
    expect(course(at(cue(4)), 'rounds')).toEqual([]);
  });

  it('ease the trace in and out where another Version is the same as the first', () => {
    const points = 'points: { x: [[1, 2], [2, 4]], y: [[1, 2], [2, 1]], z: [[1, 2], [2, 4]] }';
    const { at, cue, settled } = load(`{ layout: lines, series: [{ id: a, label: A, ${points} }] }`, { say: ['Now {load show y 1s} down.', 'Then {load show z 1s} back.', 'And {load show y 1s} again.'] });
    const seen = (time: number) => parts(at(time), 'a', 'trace').map((path) => Number(path.getAttribute('opacity')));
    const full = seen(settled[0]!)[0]!;
    expect(seen(cue(1) + 0.5)[0]! / full).toBeCloseTo(0.5);
    expect(seen(settled[1]!)).toEqual([]);
    expect(seen(cue(2) + 0.5)[0]! / full).toBeCloseTo(0.5);
  });

  it('draw the same frame whichever order times are asked in', () => {
    const options = { more: '', say: ['Look {load appear} {load reveal 0.5s} here.', 'Now {calm show after} it {trust show after} moves.', 'And {load show before} back.'] };
    const { project } = load(SHAPED, options);
    const times = Array.from({ length: 25 }, (_, i) => (i / 25) * project.timeline.duration);
    const [forwards, backwards] = [frameRenderer(project.scene), frameRenderer(loadProject(write(SHAPED, options)).scene)];
    const there = times.map((t) => forwards(t));
    expect([...times].reverse().map((t) => backwards(t)).reverse()).toEqual(there);
  });

  it('let names glide, also where lines cross and move at different times', () => {
    const say = ['Look at this.', 'Now {a show after 2s} it {b show after 2s} moves and then goes on for a while.'];
    const line = (id: string, from: number, to: number) => `{ id: ${id}, label: ${id}, points: { before: [[0, 5], [1, ${from}]], after: [[0, 5], [1, ${to}]] } }`;
    const { at, cue } = load(`{ layout: lines, series: [${line('a', 9, 1)}, ${line('b', 8.8, 1.2)}, ${line('c', 5, 5)}] }`, { say, hold: '3s' });
    const heights = Array.from({ length: 90 }, (_, i) => ['a', 'b', 'c'].map((id) => Number(parts(at(cue(0) + i / 30), id, 'name')[0]!.getAttribute('y'))));
    heights.slice(1).forEach((now, i) => now.forEach((y, j) => expect(Math.abs(y - heights[i]![j]!), `${'abc'[j]} at ${i}`).toBeLessThan(45)));
  });
});

describe('a limit across lines', () => {
  it('lies at its value, named with it beside points and without beside shapes', () => {
    const doc = load(POINTS.replace('series:', 'limits: [{ id: top, label: Enough, value: 3 }], series:')).at(0);
    const level = Number(parts(doc, 'top', 'limit')[0]!.getAttribute('points')!.split(/[ ,]/)[1]);
    expect(level).toBeCloseTo(course(doc, 'rounds')[2]![1]);
    expect(doc.querySelector('[data-etoki-id="load.top"]')!.textContent).toMatch(/Enough\s*3/);
    expect(load(SHAPED).at(0).querySelector('[data-etoki-id="load.cap"]')!.textContent).toBe('Too much');
  });
});

describe('the names of lines', () => {
  const lines = (n: number, end = 9) => Array.from({ length: n }, (_, i) => `{ id: s${i}, label: Series ${'abcde'[i]}, points: [[1, ${i}], [${i === 0 ? end : 9}, ${i / 5}]] }`).join(', ');

  it('stand at their ends', () => {
    const doc = load(`{ layout: lines, series: [${lines(3)}] }`).at(0);
    for (const id of ['s0', 's1', 's2']) expect(Number(parts(doc, id, 'name')[0]!.getAttribute('x'))).toBeGreaterThan(course(doc, id).at(-1)![0]);
    expect(parts(doc, 'load', 'key')).toEqual([]);
  });

  it('are in a key where they have no room there, or a line ends before the others', () => {
    for (const doc of [load(`{ layout: lines, title: Five, series: [${lines(5)}] }`, { more: 'visible: true, area: { height: 0.4 },' }).at(0), load(`{ layout: lines, series: [${lines(2, 5)}] }`).at(0)]) {
      expect(parts(doc, 's1', 'key')).toHaveLength(1);
      expect(parts(doc, 'load', 'name')).toEqual([]);
      expect(doc.querySelector('[data-etoki-id="load.s1"]')!.textContent).toBe('Series b');
    }
  });
});

describe('the trace of a line', () => {
  it('is the old line, faint and behind the new one, once it is in another Version', () => {
    const { at, settled, cue } = load(POINTS, { say: ['Now {load show after 1s} it moves.', 'And {load show before 1s} back.'] });
    const start = at(cue(0) - 0.01);
    expect(parts(start, 'load', 'trace')).toEqual([]);
    const after = at(settled[0]!);
    expect(course(after, 'rounds', 'trace')).toEqual(course(start, 'rounds'));
    const trace = parts(after, 'rounds', 'trace')[0]!;
    expect(Number(trace.getAttribute('opacity'))).toBeLessThan(0.6);
    expect(trace.parentElement!.lastElementChild).not.toBe(trace);
    expect(trace.parentElement!.firstElementChild).toBe(trace);
    // What did not move leaves none, nor does what came back.
    expect(parts(after, 'goal', 'trace')).toEqual([]);
    expect(parts(at(settled[1]!), 'load', 'trace')).toEqual([]);
    const without = load(POINTS.replace('{ layout', '{ trace: false, layout'), MOVE);
    expect(parts(without.at(without.end), 'load', 'trace')).toEqual([]);
  });
});

/** What is hard to keep apart: lines and limits that end close together, long names, much noise, high and negative values. */
const LINES: Record<string, string> = {
  'a wave that settles': SHAPED,
  'one measured line': `{ layout: lines, title: Review rounds, x: Week, y: Rounds for each change, limits: [{ id: good, label: Good enough, value: 1.5 }], series: [{ id: r, label: Rounds, points: { before: [[1, 2.1], [2, 2.4], [3, 2.0], [4, 2.6]], after: [[1, 2.1], [2, 1.8], [3, 1.4], [4, 1.32]] } }] }`,
  'lines that end close together': `{ layout: lines, title: Latency by region, suffix: " ms", x: Hour, limits: [{ id: slo, label: Promised to customers, value: 150 }], series: [{ id: a, label: Europe, points: { before: [[0, 120], [12, 190], [24, 150]], after: [[0, 120], [12, 95], [24, 82]] } }, { id: b, label: North America, points: { before: [[0, 100], [12, 120], [24, 152]], after: [[0, 100], [12, 100], [24, 80]] } }, { id: c, label: Asia and the Pacific, points: [[0, 160], [12, 130], [24, 84]] }] }`,
  'an axis that starts elsewhere': `{ layout: lines, suffix: "%", x: Release, limits: [{ id: t, label: Wanted, value: 99 }], series: [{ id: p, label: Pass rate, points: { before: [[1, 97.2], [2, 96.8], [3, 96.1]], after: [[1, 97.2], [2, 98.1], [3, 99.4]] } }] }`,
  'negative values': `{ layout: lines, title: Money left at the end of the month, prefix: "$", y: Balance on the last day, series: [{ id: m, label: Balance, points: { before: [[2019, 1200], [2020, -800], [2021, -1500]], after: [[2019, 1200], [2020, 400], [2021, 2100]] } }] }`,
  'five shapes and long names': `{ layout: lines, title: How things settle, x: The time since the first release of the product, limits: [{ id: l, label: More than anybody can take on, value: 5 }, { id: w, label: Wanted, value: 1.5 }], series: [${['Platform', 'Mobile applications', 'Data', 'Search', 'Work from outside the team'].map((label, i) => `{ id: s${i}, label: ${label}, shape: wave, level: { before: 3, after: ${1 + i / 5} }, height: { before: ${1 + i / 4}, after: 0.6 }, cycles: ${i + 2}, damping: { before: 0, after: 4 }, noise: 0.3 }`).join(', ')}] }`,
};

interface Drawn { type: string; x: number; y: number; width: number; height: number; points?: Point[]; text?: string; fontSize?: number; containerId?: string | null; opacity: number }

/** Whether a straight stretch comes into a box: some of it is left when it is cut at all four sides. */
function crosses([x, y, width, height]: Rect, [x0, y0]: Point, [x1, y1]: Point): boolean {
  let [from, to] = [0, 1];
  for (const [start, step, low, high] of [[x0, x1 - x0, x, x + width], [y0, y1 - y0, y, y + height]] as const) {
    if (Math.abs(step) < 1e-9) {
      if (start < low || start > high) return false;
      continue;
    }
    const [a, b] = [(low - start) / step, (high - start) / step].sort((p, q) => p - q) as Point;
    [from, to] = [Math.max(from, a), Math.min(to, b)];
  }
  return from < to;
}

describe.each(Object.entries(LINES))('%s', (_, params) => {
  const areas = ['visible: true,', 'visible: true, area: { x: 0.5, width: 0.5 },'];

  it.each(STYLES)('is free of problems and suggestions, above the captions, in the Style %s', (style) => {
    for (const more of areas) {
      const { project, at, settled } = load(params, { ...MOVE, style, more });
      expect(project.advice).toEqual([]);
      for (const time of settled) {
        const [, y, , height] = boxOf(at(time), 'load');
        expect(y + height).toBeLessThanOrEqual(captionBand(project.scene.output).y);
      }
    }
  });

  it.each(STYLES)('exports as lines and text that touch no line and no other text, in the Style %s', (style) => {
    for (const more of areas) {
      const { project, settled } = load(params, { ...MOVE, style, more });
      settled.forEach((time, version) => {
        const { elements } = JSON.parse(excalidrawSnapshot(project.scene, time)) as { elements: Drawn[] };
        const written = elements.filter((el) => el.type === 'text');
        const inks = written.map(({ x, y, width, height, fontSize }): Rect => [x, y + fontSize! * 0.06, width, height - fontSize! * 0.3]);
        const stretches = elements.flatMap(({ type, x, y, points = [] }) => (type === 'line' || type === 'arrow' ? points.slice(1).map((to, i): [Point, Point] => [[x + points[i]![0], y + points[i]![1]], [x + to[0], y + to[1]]]) : []));
        expect(elements.some(({ type, opacity }) => type === 'line' && opacity === 45)).toBe(version === 1);
        inks.forEach((ink, i) => {
          expect(written[i]!.containerId, written[i]!.text).toBeNull();
          for (const [from, to] of stretches) expect(crosses(ink, from, to), `${written[i]!.text} at ${ink} and a line from ${from} to ${to}`).toBe(false);
          inks.slice(i + 1).forEach((other, j) => expect(overlap(ink, other), `${written[i]!.text} and ${written[i + 1 + j]!.text}`).toBe(false));
        });
      });
    }
  });
});

describe('an exported line', () => {
  it('goes where it is drawn, as one line with its points', () => {
    const { project, at } = load(POINTS);
    const { elements } = JSON.parse(excalidrawSnapshot(project.scene, 0)) as { elements: (Drawn & { id: string })[] };
    const line = elements.find(({ id }) => id === 'load.rounds~line')!;
    expect(line.points!.map(([x, y]) => [x + line.x, y + line.y])).toEqual(course(at(0), 'rounds').map(([x, y]) => [expect.closeTo(x, 1), expect.closeTo(y, 1)]));
    expect(elements.filter(({ type }) => type === 'text').map(({ text }) => text)).toEqual(expect.arrayContaining(['Review rounds', 'Week', 'Rounds', 'Goal', '4']));
  });
});

describe('lines from a Model', () => {
  it('are drawn as from params', () => {
    const model = 'layout: lines\nseries:\n  - { id: a, label: A, points: { before: [[1, 2], [2, 3]], after: [[1, 1], [2, 1]] } }\n';
    const say = ['Now {a show after} it moves.'];
    const [fromModel, fromParams] = [load('{}', { model, say }), load('{ layout: lines, series: [{ id: a, label: A, points: { before: [[1, 2], [2, 3]], after: [[1, 1], [2, 1]] } }] }', { say })];
    for (const time of [0, fromModel.end]) expect(fromModel.at(time).toString()).toBe(fromParams.at(time).toString());
  });
});

describe('etoki check', () => {
  const one = (line: string, more = '') => `{ layout: lines, ${more} series: [{ id: a, label: A, ${line} }] }`;
  const LIST = 'points: [[1, 2], [2, 3]]';
  it.each([
    ['different x values between Versions', one('points: { before: [[1, 2], [2, 3]], after: [[1, 2], [3, 3]] }'), /params.series.0.points: "a" has other x values in the Version "after" than in "before" \(3 instead of 2\); a line can only move between points with the same x values/],
    ['a different number of points between Versions', one('points: { before: [[1, 2], [2, 3]], after: [[1, 2], [2, 3], [3, 3]] }'), /params.series.0.points: "a" has 3 points in the Version "after" and 2 in "before"; a line can only move between points with the same x values/],
    ['shapes and points in one chart', `{ layout: lines, series: [{ id: a, label: A, ${LIST} }, { id: b, label: B, shape: wave }] }`, /params.series.1.shape: "b" is a shape and "a" has points; what is measured and what is made up do not go into one chart, so draw them in two/],
    ['a line of both kinds', one(`${LIST}, shape: wave`), /params.series.0.shape: "a" has "points" and a "shape"; a line is one or the other/],
    ['a line of neither kind', one('tone: 1'), /params.series.0: "a" has nothing to draw; give it its "points", or a "shape" \(wave, rise, fall\) if it is only an illustration/],
    ['no lines at all', '{ layout: lines, title: Hm }', /params.series: say what to draw/],
    ['one point', one('points: [[1, 2]]'), /params.series.0.points: "a" needs at least two points/],
    ['points out of order', one('points: { x: [[1, 2], [3, 3], [2, 4]], y: [[1, 2], [3, 3], [2, 4]] }'), /params.series.0.points: "a" goes from x = 3 to 2 in the Version "x"; write its points from left to right, one for each x/],
    ['points that are none', one('points: [1, 2, 3]'), /params.series.0.points: write its points as \[x, y\], such as \[\[1, 2.1\], \[2, 1.8\]\], or such a list for each Version/],
    ['a missing Version', `{ layout: lines, series: [{ id: a, label: A, points: { before: [[1, 2], [2, 3]], after: [[1, 2], [2, 3]] } }, { id: b, label: B, points: { before: [[1, 2], [2, 3]], aftr: [[1, 2], [2, 3]] } }] }`, /params.series.1.points: "b" has no Version "after"; did you mean that by "aftr"\?/],
    ['a missing Version of a shape', one('shape: wave, height: { before: 1, after: 0.2 }, damping: { before: 0 }'), /params.series.0.damping: "damping of a" has no Version "after"/],
    ['a "max" below a point', one(LIST, 'max: 2.5,'), /params.max: "a" goes up to 3, past the end of the scale; make "max" at least 3, or leave it out/],
    ['a "max" below a limit', one(LIST, 'max: 4, limits: [{ id: top, label: Top, value: 5 }],'), /params.max: "top" goes up to 5/],
    ['a "min" above a point', one('points: { before: [[1, 2], [2, 3]], after: [[1, -2], [2, 3]] }', 'min: 0,'), /params.min: "a" goes down to -2, below the start of the scale; make "min" at most -2, or leave it out/],
    ['a "max" below a shape', one('shape: wave, level: 2, height: { before: 0.5, after: 1 }', 'max: 2.5,'), /params.max: "a" goes up to 3, past/],
    ['a number out of the range of its shape', one('shape: wave, noise: { before: 0.2, after: 3 }'), /params.series.0.noise: the noise of "a" is 3 in the Version "after"; it goes from 0 to 1/],
    ['a negative height', one('shape: wave, height: -1'), /params.series.0.height: the height of "a" is -1; it is 0 or more/],
    ['a number of another shape', one('shape: fall, height: 3'), /params.series.0.height: a fall has no "height"; its numbers are "from", "to" and "steepness"/],
    ['a number of a shape without one', one(`${LIST}, height: 3`), /params.series.0.height: "height" belongs to a "shape", and "a" has points/],
    ['a shape that does not exist', one('shape: sine'), /params.series.0.shape/],
    ['a fall that rises', one('shape: fall, from: 1, to: { before: 0, after: 2 }'), /params.series.0.shape: "a" goes up from 1 to 2 in the Version "after"; use shape: rise/],
    ['a rise that falls', one('shape: rise, from: 1, to: 0'), /params.series.0.shape: "a" goes down from 1 to 0; use shape: fall/],
    ['a suffix with shapes', one('shape: wave', 'suffix: " ms",'), /params.suffix: a chart with shapes is an illustration and carries no numbers; leave "suffix" out/],
    ['a prefix with shapes', one('shape: wave', 'prefix: "$",'), /params.prefix: a chart with shapes/],
    ['decimals with shapes', one('shape: wave', 'decimals: 1,'), /params.decimals: a chart with shapes/],
    ['a number in the label of a limit with shapes', one('shape: wave', 'limits: [{ id: top, label: Budget 16.7 ms, value: 1 }],'), /params.limits.0.label: a chart with shapes is an illustration and carries no numbers; say "Budget 16.7 ms" in words/],
    ['a number in the name of an axis with shapes', one('shape: wave', 'x: 12 weeks,'), /params.x: a chart with shapes is an illustration and carries no numbers; say "12 weeks" in words/],
    ['a number in the title over shapes', one('shape: fall', 'title: "Rounds: -40%",'), /params.title: a chart with shapes/],
    ['a Version without a name', one('points: {}'), /params.series.0.points: name at least one Version/],
    ['a number in the label of a shape', '{ layout: lines, series: [{ id: a, label: "-40 %", shape: fall }] }', /params.series.0.label: a chart with shapes/],
    ['a number written after letters with shapes', one('shape: wave', 'title: "USD30000",'), /params.title: a chart with shapes is an illustration and carries no numbers/],
    ['a number written into a word with shapes', one('shape: wave', 'title: "about16",'), /params.title: a chart with shapes is an illustration and carries no numbers/],
    ['a number written in fullwidth digits with shapes', one('shape: wave', 'title: "１６ ms",'), /params.title: a chart with shapes is an illustration and carries no numbers/],
    ['a number written as a fraction with shapes', one('shape: wave', 'title: "½ of it",'), /params.title: a chart with shapes is an illustration and carries no numbers/],
    ['a number written in other digits with shapes', one('shape: wave', 'title: "٣ rounds",'), /params.title: a chart with shapes is an illustration and carries no numbers/],
    ['a number written into a short word with shapes', one('shape: wave', 'title: "Q123",'), /params.title: a chart with shapes is an illustration and carries no numbers/],
    ['too many series', `{ layout: lines, series: [${Array.from({ length: 6 }, (_, i) => `{ id: s${i}, label: S${i}, ${LIST} }`).join(', ')}] }`, /params.series: 6 series are too many to tell apart \(at most 5\); leave out 1/],
    ['too many limits', one(LIST, `limits: [${Array.from({ length: 4 }, (_, i) => `{ id: l${i}, label: L, value: 2 }`).join(', ')}],`), /params.limits: 4 limits are too many to read \(at most 3\); leave out 1/],
    ['items', one(LIST, 'items: [{ id: i, label: I, value: 3 }],'), /params.items: the layout "lines" has "series" instead of items/],
    ['a total', one(LIST, 'total: 3,'), /params.total: only the layout "gauge" has a total/],
    ['stacked', one(LIST, 'stacked: true,'), /params.stacked: only the layout "bars" can be stacked/],
    ['points in bars', '{ layout: bars, series: [{ id: a, label: A, points: [[1, 2], [2, 3]] }], items: [{ id: i, label: I, values: { a: 1 } }] }', /params.series.0.points: only the layout "lines" draws "points"/],
    ['a "min" of bars', '{ layout: bars, min: 2, items: [{ id: i, label: I, value: 3 }] }', /params.min: bars start at zero; leave "min" out/],
    ['a named axis of a gauge', '{ layout: gauge, x: Time, total: 5, items: [{ id: i, label: I, value: 3 }] }', /params.x: only the layout "lines" has named axes/],
    ['bars without items', '{ layout: bars, title: Hm }', /params.items: say what to draw/],
  ])('reports %s', (_, params, message) => {
    expect(problemsOf(write(params))).toContainEqual(expect.stringMatching(message));
  });

  it.each([
    ['a name with a digit in it', one('shape: wave', 'limits: [{ id: top, label: The p99 of v2 in Q3, value: 1 }],')],
    ['a level that has not fallen yet', one('shape: fall, from: 1, to: { before: 1, after: 0.1 }')],
    ['a wider scale for shapes', one('shape: wave', 'min: -3, max: 3,')],
    ['negative values and limits', one('points: [[-3, -2], [0, -7]]', 'max: 0, limits: [{ id: low, label: Low, value: -5 }],')],
  ])('allows %s', (_, params) => {
    expect(problemsOf(write(params))).toEqual([]);
  });

  it.each([
    ['an unknown Version', POINTS, '{rounds show aftr}', /there is no Version "aftr"; did you mean "after"\?/],
    ['show on fixed points', POINTS, '{goal show after}', /"goal" has no Versions to show; write its points as a list for each, e.g. points: \{ before: \[\[1, 2.1\], \[2, 1.8\]\], after: \[\[1, 1.4\], \[2, 0.9\]\] \}/],
    ['show on a fixed shape', one('shape: wave'), '{a show after}', /"a" has no Versions to show; write one of its numbers for each, e.g. height: \{ before: 1, after: 0.2 \}/],
  ])('reports %s', (_, params, cue, message) => {
    expect(problemsOf(write(params, { say: [`Look ${cue} here.`] }))).toContainEqual(expect.stringMatching(message));
  });
});
