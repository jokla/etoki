/** The core chart: amounts drawn to scale as bars or in a gauge, through the frame function. */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { animationEnds, frameRenderer } from '../src/frame/frame.ts';
import { captionBand } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { load, number, parts, STYLES, values, work, write } from './support/chart.ts';
import { boxOf, frames, overlap, problemsOf, writeProject, type Rect } from './support/project.ts';

let counter = 0;
const heights = (doc: Document, id: string, role = 'bar') => parts(doc, id, role).map((el) => number(el, 'height'));
const height = (doc: Document, id: string) => heights(doc, id)[0] ?? 0;

const FRAMES = '{ id: frame-0, label: Frame 0, value: { together: 28, staggered: 14 } }, { id: frame-1, label: Frame 1, value: { together: 0, staggered: 7 } }, { id: frame-2, label: Frame 2, value: 21 }';
const BARS = `{ layout: bars, title: GPU work per frame, suffix: " ms", items: [${FRAMES}] }`;

describe('bars', () => {
  it('are as high as their values, from zero', () => {
    const doc = load(BARS).at(0);
    expect(values(doc, 'load')).toEqual(['28 ms', '0 ms', '21 ms']);
    expect(height(doc, 'frame-2') / height(doc, 'frame-0')).toBeCloseTo(21 / 28);
    expect(height(doc, 'frame-1')).toBe(0);
    for (const said of ['GPU work per frame', 'Frame 0', 'Frame 1', 'Frame 2']) expect(doc.querySelector('[data-etoki-id="load"]')!.textContent).toContain(said);
  });

  it('move to another Version with their values, all of them or one, on a scale that stays', () => {
    const { at, cue, end } = load(BARS, { say: ['Now {load show staggered 1s} all move.', 'And {frame-0 show together} one goes back.'] });
    const full = height(at(0), 'frame-0');
    const half = at(cue(0) + 0.5);
    expect(['frame-0', 'frame-1', 'frame-2'].map((id) => values(half, id)[0])).toEqual(['21 ms', '4 ms', '21 ms']);
    expect(height(half, 'frame-0')).toBeCloseTo(full * 0.75);
    const after = at(cue(0) + 1);
    expect(['frame-0', 'frame-1', 'frame-2'].map((id) => height(after, id) / full)).toEqual([expect.closeTo(0.5), expect.closeTo(0.25), expect.closeTo(0.75)]);
    expect(['frame-0', 'frame-1', 'frame-2'].map((id) => values(at(end), id)[0])).toEqual(['28 ms', '7 ms', '21 ms']);
    expect(height(at(end), 'frame-0')).toBeCloseTo(full);
  });

  it('grow from zero on reveal, and are there finished without it', () => {
    const { at, cue, end } = load(BARS, { more: '', say: ['See {frame-0 appear} {frame-0 reveal 1s} this and {frame-2 appear} that.', 'Then {load hide 0.1s} all {load appear} {load reveal 1s} again.'] });
    const full = height(at(end), 'frame-0');
    expect(height(at(cue(0) + 0.01), 'frame-0')).toBeLessThan(full * 0.01);
    expect(height(at(cue(0) + 0.5), 'frame-0')).toBeCloseTo(full / 2);
    expect(values(at(cue(0) + 0.5), 'frame-0')).toEqual(['14 ms']);
    expect(height(at(cue(2) + 0.01), 'frame-2')).toBeCloseTo(full * 0.75);
    expect(['frame-0', 'frame-2'].map((id) => height(at(cue(4) + 0.5), id) / full)).toEqual([expect.closeTo(0.5), expect.closeTo(0.375)]);
  });

  it('grow past a number that ends in the bar: it waits on the zero line until the bar has room for it', () => {
    const { at, cue, end } = load('{ layout: bars, items: [{ id: a, label: A, value: 14 }], limits: [{ id: top, label: Top, value: 14.5 }] }', { more: '', say: ['See {load appear} {load reveal 1s} this.'] });
    const seen = (time: number) => ({ y: number(parts(at(time), 'a', 'value')[0]!, 'y'), top: side(parts(at(time), 'a', 'bar')[0]!).top });
    const [waiting, settled] = [seen(cue(0)).y, seen(end)];
    expect(settled.y).toBeGreaterThan(settled.top);
    for (let t = 0; t <= 1; t += 0.05) {
      const { y, top } = seen(cue(0) + t);
      expect(y).toBeCloseTo(Math.min(waiting, top + settled.y - settled.top), 1);
    }
  });

  it('give their Beat until they have moved, and draw the same frame whichever order times are asked in', () => {
    const say = ['Look {load appear} {load reveal 0.5s} here.', 'Now {load show staggered} it moves.', 'And {frame-0 show together} back.'];
    const { project, cue } = load(BARS, { more: '', say });
    expect(animationEnds(project.scene).get('b1')).toBeCloseTo(cue(2) + 1.2);
    const times = Array.from({ length: 30 }, (_, i) => (i / 30) * project.timeline.duration);
    const [forwards, backwards] = [frameRenderer(project.scene), frameRenderer(loadProject(write(BARS, { more: '', say })).scene)];
    const there = times.map((t) => forwards(t));
    expect([...times].reverse().map((t) => backwards(t)).reverse()).toEqual(there);
  });
});

const SERIES = 'series: [{ id: gpu, label: GPU }, { id: cpu, label: CPU }]';
const LOADS = `${SERIES}, items: [{ id: detect, label: Detection, values: { gpu: { before: 14, after: 6 }, cpu: 2 } }, { id: track, label: Tracking, values: { gpu: { before: 4, after: 4 }, cpu: { before: 6, after: 3 } } }]`;
const GROUPED = `{ layout: bars, ${LOADS} }`;
const STACKED = `{ layout: bars, stacked: true, ${LOADS} }`;
const side = (el: Element) => ({ left: number(el, 'x'), right: number(el, 'x') + number(el, 'width'), top: number(el, 'y'), bottom: number(el, 'y') + number(el, 'height') });

describe('bars with series', () => {
  it('stand side by side, one of each series for every item, named in a key', () => {
    const { at, cue, end } = load(GROUPED, { say: ['The {gpu show after 1s} work moves.'] });
    expect([values(at(0), 'gpu'), values(at(0), 'cpu')]).toEqual([['14', '4'], ['2', '6']]);
    const [gpu, cpu] = ['gpu', 'cpu'].map((id) => parts(at(0), id, 'bar').map(side));
    expect(gpu![0]!.right).toBeLessThan(cpu![0]!.left);
    expect(cpu![0]!.right).toBeLessThan(gpu![1]!.left);
    expect([values(at(end), 'gpu'), values(at(end), 'cpu')]).toEqual([['6', '4'], ['2', '6']]);
    expect(heights(at(cue(0) + 0.5), 'gpu')[0]! / heights(at(0), 'gpu')[0]!).toBeCloseTo(10 / 14);
    for (const [id, name] of [['gpu', 'GPU'], ['cpu', 'CPU']] as const) expect(at(0).querySelector(`[data-etoki-id="load.${id}"]`)!.textContent).toContain(name);
  });

  it('stand on each other when stacked, with their total above, and stay there while one moves', () => {
    const { at, cue, end } = load(STACKED, { say: ['The {gpu show after 1s} work moves.'] });
    for (const time of [0, cue(0) + 0.3, cue(0) + 0.5, end]) {
      const [gpu, cpu] = ['gpu', 'cpu'].map((id) => parts(at(time), id, 'bar').map(side));
      gpu!.forEach((bar, i) => expect(Math.abs(cpu![i]!.bottom - bar.top)).toBeLessThan(6));
    }
    const totals = (doc: Document) => [...doc.querySelectorAll('[data-etoki-role="total"]')].map((el) => el.textContent);
    expect(totals(at(0))).toEqual(['16', '10']);
    expect(totals(at(cue(0) + 0.5))).toEqual(['12', '10']);
    expect(totals(at(end))).toEqual(['8', '10']);
  });

  it('are stacked from the series that are there, whichever comes first', () => {
    const { at, settled } = load(STACKED, { more: '', say: ['First {cpu appear} this.', 'Then {gpu appear} that.'] });
    const totals = (doc: Document) => [...doc.querySelectorAll('[data-etoki-role="total"]')].map((el) => el.textContent);
    expect(totals(at(settled[0]!))).toEqual(['2', '6']);
    expect(totals(at(settled[1]!))).toEqual(['16', '10']);
    const floor = side(parts(at(settled[1]!), 'gpu', 'bar')[0]!).bottom;
    expect(side(parts(at(settled[0]!), 'cpu', 'bar')[0]!).bottom).toBeCloseTo(floor);
  });
});

const GAUGE = '{ layout: gauge, title: Frame budget, total: 40, suffix: " ms", items: [{ id: detector, label: Detector, value: { before: 20, after: 8 } }, { id: segmenter, label: Segmentation, value: 10 }] }';

describe('a number beside a limit', () => {
  const bar = (after: number) => `{ layout: bars, limits: [{ id: budget, label: Budget, value: 16.7 }], items: [{ id: a, label: A, value: { before: 28, after: ${after} } }] }`;
  const inside = (doc: Document) => number(parts(doc, 'a', 'value')[0]!, 'y') > side(parts(doc, 'a', 'bar')[0]!).top;

  it('stays in the bar throughout, where one Version needs it there and all have room for it', () => {
    const { at, cue, end } = load(bar(14), { say: ['Now {a show after 1s} it shrinks.'] });
    expect([0, 0.2, 0.4, 0.5, 0.6, 0.8, 1].map((time) => inside(at(cue(0) + time)))).not.toContain(false);
    expect([inside(at(0)), inside(at(end))]).toEqual([true, true]);
  });

  it('is above the bar where no Version needs it in there, or one has too little room', () => {
    expect(inside(load(bar(21)).at(0))).toBe(false);
    expect(inside(load(bar(0)).at(0))).toBe(false);
  });
});

describe('a number wider than its bar', () => {
  it.each([
    ['a long suffix', '{ layout: bars, suffix: " requests", items: [{ id: a, label: A, value: 12500 }] }', '12,500 requests'],
    ['a prefix and a suffix', '{ layout: bars, prefix: "about ", suffix: " ms", items: [{ id: a, label: A, value: 12500 }] }', 'about 12,500 ms'],
  ])('is written above it where there is room, with %s', (_, params, written) => {
    expect(problemsOf(write(params))).toEqual([]);
    const doc = load(params).at(0);
    expect(values(doc, 'a')).toEqual([written]);
    expect(number(parts(doc, 'a', 'value')[0]!, 'y')).toBeLessThan(side(parts(doc, 'a', 'bar')[0]!).top);
  });

  it('stays out of the bar, and goes over a limit that would push it in', () => {
    const params = '{ layout: bars, suffix: " requests", limits: [{ id: top, label: Most, value: 12800 }], items: [{ id: a, label: A, value: 12500 }] }';
    const doc = load(params).at(0);
    const level = Number(parts(doc, 'top', 'limit')[0]!.getAttribute('points')!.split(/[ ,]/)[1]);
    expect(number(parts(doc, 'a', 'value')[0]!, 'y')).toBeLessThan(level);
  });
});

describe('a gauge', () => {
  it('is a track as long as its total, filled by its items one after the other', () => {
    const { at, cue, end } = load(GAUGE, { say: ['It {detector show after 1s} gets less.'] });
    const share = (doc: Document) => {
      const track = side(parts(doc, 'load', 'track')[0]!);
      return ['detector', 'segmenter'].map((id) => {
        const { left, right } = side(parts(doc, id, 'fill')[0]!);
        return [(left - track.left) / (track.right - track.left), (right - track.left) / (track.right - track.left)];
      });
    };
    const about = (shares: number[][]) => shares.map((pair) => pair.map((n) => expect.closeTo(n, 1)));
    expect(share(at(0))).toEqual(about([[0, 0.5], [0.5, 0.75]]));
    expect(share(at(cue(0) + 0.5))).toEqual(about([[0, 0.35], [0.35, 0.6]]));
    expect(share(at(end))).toEqual(about([[0, 0.2], [0.2, 0.45]]));
    expect([values(at(end), 'detector'), values(at(end), 'segmenter')]).toEqual([['8 ms'], ['10 ms']]);
    for (const said of ['Frame budget', '40 ms', 'Detector', 'Segmentation']) expect(at(end).querySelector('[data-etoki-id="load"]')!.textContent).toContain(said);
  });

  it('fills from zero on reveal', () => {
    const { at, cue, end } = load(GAUGE, { more: '', say: ['It {load appear} {load reveal 1s} fills.'] });
    const wide = (doc: Document) => number(parts(doc, 'detector', 'fill')[0]!, 'width');
    expect(wide(at(cue(0) + 0.5)) / wide(at(end))).toBeCloseTo(0.5, 1);
    expect(values(at(cue(0) + 0.5), 'detector')).toEqual(['10 ms']);
  });
});

describe('a limit', () => {
  const LIMITED = BARS.replace('items:', 'limits: [{ id: budget, label: Frame budget, value: 16.7 }], items:');
  const level = (doc: Document, id: string) => parts(doc, id, 'limit')[0]!.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number)) as [number, number][];

  it('lies across all bars at its value, named with it', () => {
    const doc = load(LIMITED).at(0);
    const bars = ['frame-0', 'frame-2'].map((id) => side(parts(doc, id, 'bar')[0]!));
    const [from, to] = level(doc, 'budget');
    expect(from![0]).toBeLessThan(bars[0]!.left);
    expect(to![0]).toBeGreaterThan(bars[1]!.right);
    expect((bars[0]!.bottom - from![1]) / (bars[0]!.bottom - bars[0]!.top)).toBeCloseTo(16.7 / 28);
    expect(doc.querySelector('[data-etoki-id="load.budget"]')!.textContent).toMatch(/Frame budget\s*16.7 ms/);
  });

  it('comes on its Cue, can be highlighted, and does not move with the bars', () => {
    const { at, cue, settled } = load(LIMITED, { more: '', say: ['Bars {load appear} here {load.budget hide 0s}.', 'A {budget appear} limit {load show staggered}.', 'This {budget highlight} one.'] });
    const seen = (time: number) => at(time).querySelector('[data-etoki-id="load.budget"]')!;
    expect(seen(settled[0]!).getAttribute('data-etoki-visibility')).toBe('hidden');
    expect(seen(settled[1]!).getAttribute('data-etoki-visibility')).toBe('visible');
    expect(level(at(settled[1]!), 'budget')).toEqual(level(at(cue(2) + 0.1), 'budget'));
    expect(seen(settled[2]!).innerHTML).not.toBe(seen(settled[1]!).innerHTML);
  });

  it('is on the scale even above every bar, and so is "max"', () => {
    const at = (more: string) => height(load(`{ layout: bars, ${more} items: [{ id: a, label: A, value: 10 }] }`).at(0), 'a');
    expect(at('limits: [{ id: top, label: Top, value: 20 }],') / at('')).toBeCloseTo(0.5);
    expect(at('max: 40,') / at('')).toBeCloseTo(0.25);
  });
});

describe('the trace', () => {
  const trace = (doc: Document, id: string) => parts(doc, id, 'trace').map((el) => ({ ...side(el), dash: el.getAttribute('stroke-dasharray'), fill: el.getAttribute('fill'), opacity: el.getAttribute('opacity') }));

  it('is a dashed outline of the bar where it started, once it is in another Version', () => {
    const { at, cue, settled } = load(BARS, { say: ['Now {load show staggered 1s} all move.', 'And {load show together 1s} back.'] });
    const [before, after, back] = [at(cue(0) - 0.01), at(settled[0]!), at(settled[1]!)];
    expect(trace(before, 'frame-0')).toEqual([]);
    const [outline] = trace(after, 'frame-0');
    expect(outline).toMatchObject({ fill: 'none', opacity: null, dash: expect.stringMatching(/\d/) });
    expect(Math.abs(outline!.top - side(parts(before, 'frame-0', 'bar')[0]!).top)).toBeLessThan(4);
    // It started at nothing, and a fixed one did not move.
    expect(trace(after, 'frame-1')).toEqual([]);
    expect(trace(after, 'frame-2')).toEqual([]);
    expect(trace(back, 'frame-0')).toEqual([]);
  });

  it.each([['grouped', GROUPED, 0], ['stacked', STACKED, 1], ['a gauge', GAUGE, 1]])('is there in %s, for what has changed, and left out when told to', (_, params, pushed) => {
    const id = params === GAUGE ? 'detector' : 'gpu';
    // It stays as much as it was, but where they stand on each other it was elsewhere.
    const other = params === GAUGE ? 'segmenter' : 'cpu';
    const say = [`Now {${id} show after} it moves.`];
    const shown = load(params, { say });
    expect(trace(shown.at(0), id)).toEqual([]);
    expect(trace(shown.at(shown.end), id)).toHaveLength(1);
    expect(trace(shown.at(shown.end), other)).toHaveLength(pushed);
    const without = load(params.replace('{ layout', '{ trace: false, layout'), { say });
    expect([...trace(without.at(without.end), id), ...trace(without.at(without.end), other)]).toEqual([]);
  });

  it('is of a whole stack where any of it has changed, so that it shows what they added up to', () => {
    const { at, end } = load(STACKED, { say: ['Now {load show after} it moves.'] });
    const stacks = ['gpu', 'cpu'].map((id) => ({ bars: parts(at(0), id, 'bar').map(side), traces: trace(at(end), id) }));
    // Detection had 14 and 2, of which only the first changed; Tracking 4 and 6, of which only the second did.
    for (const { bars, traces } of stacks) {
      expect(traces).toHaveLength(2);
      traces.forEach(({ top, bottom }, i) => {
        expect(Math.abs(top - bars[i]!.top)).toBeLessThan(4);
        expect(Math.abs(bottom - bars[i]!.bottom)).toBeLessThan(4);
      });
    }
  });

  it('eases in and out where another Version is as much as the first', () => {
    const say = ['Now {load show y 1s} down.', 'Then {load show z 1s} back.', 'And {load show y 1s} again.'];
    for (const params of ['{ layout: bars, items: [{ id: a, label: A, value: { x: 10, y: 4, z: 10 } }] }', '{ layout: gauge, total: 12, items: [{ id: a, label: A, value: { x: 10, y: 4, z: 10 } }] }']) {
      const { at, cue, settled } = load(params, { say });
      const seen = (time: number) => trace(at(time), 'a').map((outline) => Number(outline.opacity ?? 1));
      expect(seen(settled[0]!)).toEqual([1]);
      expect(seen(cue(1))).toEqual([1]);
      expect(seen(cue(1) + 0.5)).toEqual([0.5]);
      expect(seen(settled[1]!)).toEqual([]);
      expect(seen(cue(2))).toEqual([]);
      expect(seen(cue(2) + 0.5)).toEqual([0.5]);
      // Asked for out of order, a moment looks the same.
      expect(seen(cue(1) + 0.5)).toEqual([0.5]);
    }
  });

  it('is of all that filled a gauge, where any of it has changed', () => {
    const { at, end } = load(GAUGE, { say: ['Now {load show after} it moves.'] });
    for (const id of ['detector', 'segmenter']) {
      const [before] = parts(at(0), id, 'fill').map(side);
      const [now] = trace(at(end), id);
      expect(Math.abs(now!.left - before!.left)).toBeLessThan(4);
      expect(Math.abs(now!.right - before!.right)).toBeLessThan(4);
    }
  });
});

const long = (n: number, value: (i: number) => string) => Array.from({ length: n }, (_, i) => `{ id: i${i}, label: Frame ${i}, ${value(i)} }`).join(', ');
const LIMITS = 'limits: [{ id: budget, label: Frame budget, value: 16.7 }, { id: hard, label: Hard limit, value: 18 }]';
const THREE = 'series: [{ id: gpu, label: GPU }, { id: cpu, label: CPU }, { id: disk, label: Waiting for disk }], items: [{ id: i1, label: Detection, values: { gpu: { before: 14, after: 6 }, cpu: { before: 2, after: 3 }, disk: { before: 5, after: 1 } } }, { id: i2, label: Tracking, values: { gpu: { before: 4, after: 8 }, cpu: { before: 6, after: 3 }, disk: { before: 3, after: 4 } } }, { id: i3, label: Counting the objects, values: { gpu: { before: 17, after: 9 }, cpu: 3, disk: 2 } }]';
/** Charts with what is hard to keep apart: limits near bars and near each other, traces just above and just below the bars, long names. */
const CHARTS: Record<string, string> = {
  'few bars': `{ layout: bars, title: Review rounds, limits: [{ id: good, label: Good enough, value: 1.5 }], items: [{ id: a, label: Rounds for each change, value: { before: 2.08, after: 1.32 } }, { id: b, label: First-round pass, value: { before: 1.1, after: 2.4 } }] }`,
  'grouped bars': `{ layout: bars, title: Work by stage, suffix: " ms", limits: [{ id: budget, label: Frame budget, value: 13 }], ${LOADS} }`,
  'stacked bars': `{ layout: bars, stacked: true, title: Work by stage, ${LIMITS}, ${THREE} }`,
  'stacked bars without limits': `{ layout: bars, stacked: true, suffix: " ms", ${THREE} }`,
  'a gauge': '{ layout: gauge, title: Frame budget, total: 33.3, suffix: " ms", items: [{ id: d, label: Detector, value: { before: 14, after: 8 } }, { id: s, label: Segmentation, value: { before: 12, after: 9 } }, { id: t, label: Tracking of all objects, value: 4 }] }',
  'a gauge of one': '{ layout: gauge, total: 32, suffix: " GB", items: [{ id: d, label: Used, value: { before: 24, after: 10 } }] }',
};
/** Too much for half of the stage. */
const WIDE: Record<string, string> = {
  'three series side by side': `{ layout: bars, title: Work by stage, ${LIMITS}, ${THREE} }`,
  'near bars': `{ layout: bars, suffix: " ms", ${LIMITS}, items: [${[[28, 16], [16, 17], [1, 2], [2, 1], [15, 15.5]].map(([a, b], i) => `{ id: i${i}, label: Frame ${i}, value: { before: ${a}, after: ${b} } }`).join(', ')}] }`,
  'many bars': `{ layout: bars, title: GPU work per frame, limits: [{ id: budget, label: Frame budget, value: 16.7 }], items: [${long(10, (i) => `value: { before: ${3 * i}, after: ${20 - i} }`)}] }`,
};

interface Drawn { type: string; strokeStyle: string; x: number; y: number; width: number; height: number; points?: [number, number][]; text?: string; fontSize?: number; containerId?: string | null }

describe.each(Object.entries({ ...CHARTS, ...WIDE }))('%s', (name, params) => {
  const areas = name in WIDE ? ['visible: true,'] : ['visible: true,', 'visible: true, area: { x: 0.5, width: 0.5 },'];

  it.each(STYLES)('are free of problems and suggestions, above the captions, in the Style %s', (style) => {
    for (const more of areas) {
      const { project, at, settled } = load(params, { say: ['Look at this.', 'Now {load show after} it moves.'], style, more });
      expect(project.advice).toEqual([]);
      for (const time of settled) {
        const [, y, , height] = boxOf(at(time), 'load');
        expect(y + height).toBeLessThanOrEqual(captionBand(project.scene.output).y);
      }
    }
  });

  it.each(STYLES)('export as shapes and text that touch no limit, no outline and no other text, in the Style %s', (style) => {
    for (const more of areas) {
      const { project, settled } = load(params, { say: ['Look at this.', 'Now {load show after} it moves.'], style, more });
      settled.forEach((time, version) => {
        const { elements } = JSON.parse(excalidrawSnapshot(project.scene, time)) as { elements: Drawn[] };
        const texts = elements.filter((el) => el.type === 'text');
        // Where the letters are, by the size they are written in.
        const inks = texts.map(({ x, y, width, height, fontSize }): Rect => [x, y + fontSize! * 0.06, width, height - fontSize! * 0.3]);
        const lines = elements.flatMap(({ type, strokeStyle, x, y, width, height, points = [] }): Rect[] => {
          if (type === 'line') return points.slice(1).map(([px, py], i) => [x + points[i]![0], y + Math.min(py, points[i]![1]), px - points[i]![0], Math.abs(py - points[i]![1])]);
          return strokeStyle === 'dashed' ? [[x, y, width, 0], [x, y + height, width, 0], [x, y, 0, height], [x + width, y, 0, height]] : [];
        });
        expect(elements.some((el) => el.strokeStyle === 'dashed')).toBe(version === 1);
        expect(elements.some((el) => el.type === 'rectangle')).toBe(true);
        inks.forEach((ink, i) => {
          expect(texts[i]!.containerId, texts[i]!.text).toBeNull();
          for (const [x, y, width, height] of lines) expect(overlap(ink, [x - 3, y - 3, width + 6, height + 6]), `${texts[i]!.text} at ${ink} and a line at ${x},${y} ${width} ${height}`).toBe(false);
          inks.slice(i + 1).forEach((other, j) => expect(overlap(ink, other), `${texts[i]!.text} and ${texts[i + 1 + j]!.text}`).toBe(false));
        });
      });
    }
  });
});

describe('a chart from a Model', () => {
  const MODEL = 'layout: bars\ntitle: GPU work\nitems:\n  - { id: a, label: A, value: { before: 4, after: 2 } }\n';

  it('draws the same as from params, and takes the same Cues', () => {
    const say = ['Now {a show after} it moves.'];
    const [fromModel, fromParams] = [load('{}', { model: MODEL, say }), load('{ layout: bars, title: GPU work, items: [{ id: a, label: A, value: { before: 4, after: 2 } }] }', { say })];
    for (const time of [0, 1, fromModel.end]) expect(fromModel.at(time).toString()).toBe(fromParams.at(time).toString());
    expect(values(fromModel.at(fromModel.end), 'a')).toEqual(['2']);
  });

  it('is reported when params give data too, or neither does', () => {
    expect(problemsOf(write('{ layout: bars, items: [{ id: a, label: A, value: 3 }] }', { model: MODEL }))).toEqual([expect.stringMatching(/stage\[0\] \("load"\): params: "layout" and "items" are given here and by the Model; the data comes from one of them, so leave them out here, or take "model" from the stage/)]);
    expect(problemsOf(write('{}'))).toEqual([expect.stringMatching(/params: there is nothing to draw; give "layout" and "items" here, or name a "model" in the stage that has them/)]);
  });

  it('is reported by field, as params are', () => {
    expect(problemsOf(write('{}', { model: MODEL.replace('before: 4', 'before: -4') }))).toEqual([expect.stringMatching(/Model.items.0.value: "a" is negative/)]);
  });

  it('can still be told by its instance to leave the trace out', () => {
    const { at, end } = load('{ trace: false }', { model: MODEL, say: ['Now {a show after} it moves.'] });
    expect(values(at(end), 'a')).toEqual(['2']);
    expect(parts(at(end), 'a', 'trace')).toEqual([]);
  });
});

describe('etoki check', () => {
  const one = (value: string, more = '') => `{ layout: bars, ${more} items: [{ id: a, label: A, ${value} }] }`;
  const many = (n: number, value = 'value: 3') => Array.from({ length: n }, (_, i) => `{ id: i${i}, label: I, ${value} }`).join(', ');
  const series = (n: number) => `series: [${Array.from({ length: n }, (_, i) => `{ id: s${i}, label: S${i} }`).join(', ')}]`;
  const each = (n: number) => `values: { ${Array.from({ length: n }, (_, i) => `s${i}: 1`).join(', ')} }`;

  it.each([
    ['an unknown Version', BARS, '{frame-0 show stagered}', /beat "b0": Cue \{frame-0 show\}: there is no Version "stagered"; did you mean "staggered"\?/],
    ['show on a fixed value', BARS, '{frame-2 show staggered}', /"frame-2" has no Versions to show; write its value as a number for each, e.g. value: \{ before: 28, after: 14 \}/],
    ['show on a limit', one('value: 3', 'limits: [{ id: top, label: Top, value: 4 }],'), '{top show after}', /"load.top" does not support "show"/],
    ['reveal on a limit', one('value: 3', 'limits: [{ id: top, label: Top, value: 4 }],'), '{top reveal}', /"load.top" does not support "reveal"/],
    ['a Cue at one bar of a chart with series', GROUPED, '{detect highlight}', /no element "detect" on the stage \(ids: load, load.gpu, load.cpu\)/],
  ])('reports %s', (_, params, cue, message) => {
    expect(problemsOf(write(params, { say: [`Look ${cue} here.`] }))).toContainEqual(expect.stringMatching(message));
  });

  it.each([
    ['a missing Version', `{ layout: bars, ${LOADS.replace('after: 3', 'aftr: 3')} }`, /params.items.1.values.cpu: "cpu of track" has no Version "after"; did you mean that by "aftr"\?/],
    ['a text', one('value: 3 ms'), /params.items.0.value: write a number, or one for each Version such as \{ before: 28, after: 14 \}/],
    ['a layout that does not exist', '{ layout: bar, items: [{ id: a, label: A, value: 3 }] }', /params.layout/],
    ['an item without a value', one('tone: 2'), /params.items.0.value: "a" has no value; say how much it is/],
    ['values without series', one('values: { gpu: 3 }'), /params.items.0.values: "a" has "values", but the chart has no "series"; name them there, or give it one "value"/],
    ['a value next to series', `{ layout: bars, ${SERIES}, items: [{ id: a, label: A, value: 3 }] }`, /params.items.0.value: the chart has "series", so "a" needs "values" with a number for each: gpu, cpu/],
    ['a series that an item lacks', `{ layout: bars, ${SERIES}, items: [{ id: a, label: A, values: { gpu: 3 } }] }`, /params.items.0.values: "a" has no value for the series "cpu"; write 0 if it has none/],
    ['a series that does not exist', `{ layout: bars, ${SERIES}, items: [{ id: a, label: A, values: { gpu: 3, cpus: 1, cpu: 2 } }] }`, /params.items.0.values.cpus: there is no series "cpus"; did you mean "cpu"\? \(series: gpu, cpu\)/],
    ['an id that is used twice', one('value: 3', 'limits: [{ id: a, label: Top, value: 4 }],'), /params.limits.0.id: id "a" is used twice; items, series and limits need different ids/],
    ['a negative bar', one('value: { before: 3, after: -2 }'), /params.items.0.value: "a" is negative \(-2 in the Version "after"\); bars start at zero, so write only what is zero or more/],
    ['a negative limit', one('value: 3', 'limits: [{ id: low, label: Low, value: -1 }],'), /params.limits.0.value: "low" is negative \(-1\)/],
    ['a "max" below a value', one('value: { before: 3, after: 12 }', 'max: 10,'), /params.max: "a" goes up to 12, past the end of the scale; make "max" at least 12, or leave it out/],
    ['a "max" below a limit', one('value: 3', 'max: 10, limits: [{ id: top, label: Top, value: 11 }],'), /params.max: "top" goes up to 11/],
    ['a "max" below a stack', `{ layout: bars, stacked: true, max: 15, ${LOADS} }`, /params.max: "detect" goes up to 16/],
    ['stacked without series', one('value: 3', 'stacked: true,'), /params.stacked: only a chart with "series" can be stacked/],
    ['a total of bars', one('value: 3', 'total: 5,'), /params.total: only the layout "gauge" has a total/],
    ['a gauge without a total', '{ layout: gauge, items: [{ id: a, label: A, value: 3 }] }', /params.total: say how much fills the gauge, e.g. total: 100/],
    ['a gauge past its total', GAUGE.replace('before: 20', 'before: 31'), /params.items: in the Version "before" the items add up to 41 ms, past the total of 40 ms; make "total" larger, or a value smaller/],
    ['a gauge of fixed values past its total', '{ layout: gauge, total: 4, items: [{ id: a, label: A, value: 3 }, { id: b, label: B, value: 2 }] }', /params.items: the items add up to 5, past the total of 4/],
    ['limits of a gauge', GAUGE.replace('items:', 'limits: [{ id: top, label: Top, value: 4 }], items:'), /params.limits: a gauge has no limits, only the layouts "bars" and "lines"/],
    ['series of a gauge', `{ layout: gauge, total: 50, ${LOADS} }`, /params.series: a gauge has no series, only the layouts "bars" and "lines"/],
    ['a "max" of a gauge', GAUGE.replace('total: 40', 'total: 40, max: 50'), /params.max: a gauge ends at its "total"/],
    ['too many bars', `{ layout: bars, items: [${many(13)}] }`, /params.items: 13 items are too many to read as bars \(at most 12\); leave out 1, or split them over two charts/],
    ['too many series', `{ layout: bars, ${series(6)}, items: [${many(1, each(6))}] }`, /params.series: 6 series are too many to tell apart \(at most 5\); leave out 1/],
    ['too many bars in groups', `{ layout: bars, ${series(4)}, items: [${many(5, each(4))}] }`, /params.items: 5 items with 4 series each are 20 bars, too many to read \(at most 16\); leave out items or series, or set "stacked: true"/],
    ['too many limits', one('value: 3', `limits: [${many(4)}],`), /params.limits: 4 limits are too many to read \(at most 3\); leave out 1/],
    ['too many items of a gauge', `{ layout: gauge, total: 50, items: [${many(6)}] }`, /params.items: 6 items are too many to read in a gauge \(at most 5\); leave out 1/],
  ])('reports %s', (_, params, message) => {
    expect(problemsOf(write(params))).toContainEqual(expect.stringMatching(message));
  });

  it('reports what cannot be read in its area, and says what to leave out', () => {
    const problems = problemsOf(write(`{ layout: bars, suffix: " ms", items: [${many(11, 'value: 12345')}] }`, { more: 'visible: true, area: { width: 0.4 },' }));
    expect(problems).toContainEqual(expect.stringMatching(/stage "load": what is in it does not fit its area even with small text; show fewer items, series or limits, shorten their labels, or give it a larger "area"/));
  });

  it('reports parts that Cues of their own bring past the total, or above the scale', () => {
    const cross = 'value: { before: 30, after: 5 } }, { id: b, label: B, value: { before: 5, after: 30 }';
    const gauge = `{ layout: gauge, total: 40, items: [{ id: a, label: A, ${cross} }] }`;
    expect(problemsOf(write(gauge, { say: ['Now {load show after} all.'] }))).toEqual([]);
    expect(problemsOf(write(gauge, { say: ['Now {a show after 0.2s} then two three {b show after} all.'] }))).toEqual([]);
    expect(problemsOf(write(gauge, { say: ['Now {b show after} it.'] }))).toEqual([expect.stringMatching(/beat "b0": "load": after \{load.b show after\} the items add up to 60, past the total of 40; show the others in that Version first, or make "total" at least 60/)]);
    const stack = 'layout: bars, stacked: true, series: [{ id: a, label: A }, { id: b, label: B }], items: [{ id: i, label: I, values: { a: { before: 30, after: 5 }, b: { before: 5, after: 30 } } }]';
    expect(problemsOf(write(`{ ${stack} }`, { say: ['Now {b show after} it.'] }))).toContainEqual(expect.stringMatching(/after \{load.b show after\} "i" adds up to 60, past the end of the scale at 35; show the others in that Version first, or set "max" to at least 60/));
    expect(problemsOf(write(`{ max: 60, ${stack} }`, { say: ['Now {b show after} it.'] }))).toEqual([]);
  });

  it('reports parts that leave the scale in the middle of a movement, with a size that is enough', () => {
    const gauge = (total: number) => `{ layout: gauge, total: ${total}, items: [{ id: a, label: A, value: { x: 10, y: 0 } }, { id: b, label: B, value: { x: 0, y: 10 } }] }`;
    const say = ['Now {b show y 1s} {a show y 1.2s} they swap.'];
    const [problem] = problemsOf(write(gauge(10.2), { say }));
    expect(problem).toMatch(/beat "b0": "load": during \{load.a show y 1.2s\} the items add up to [\d.]+, past the total of 10.2; .* or make "total" at least [\d.]+$/);
    const enough = Number(problem!.match(/at least ([\d.]+)$/)![1]);
    expect(problemsOf(write(gauge(enough), { say }))).toEqual([]);
    expect(problemsOf(write(gauge(Math.round((enough - 0.02) * 100) / 100), { say }))).toHaveLength(1);
    // All of the instance, or parts alike, are never more than in one of the Versions.
    expect(problemsOf(write(gauge(10), { say: ['Now {load show y 1s} they swap.'] }))).toEqual([]);
    expect(problemsOf(write(gauge(10), { say: ['Now {a show y 1s} {b show y 1s} they swap.'] }))).toEqual([]);
  });

  it('reports a change that is cut short, still moving, or of what is already seen', () => {
    expect(problemsOf(write(BARS, { say: ['Look at this {load show staggered}'], hold: '0.5s' }))).toEqual([expect.stringMatching(/\{load show staggered\} is still moving when the Beat settles/)]);
    expect(problemsOf(write(BARS, { say: ['One {frame-0 show staggered 2s} two {load show together} three.'] }))).toEqual([expect.stringMatching(/\{load show together\} starts before \{load.frame-0 show staggered 2s\} has ended .* both change "frame-0"/)]);
    expect(problemsOf(write(BARS, { say: ['One two {frame-0 reveal} three.'] }))).toEqual([expect.stringMatching(/\{load.frame-0 reveal\} comes when "frame-0" is already on screen/)]);
  });
});

describe('a Component of a Plugin', () => {
  it('computes data and draws it with the chart, which takes its Cues and checks them', () => {
    const plugin = `import { chart, CHART_ACTIONS, defineComponent, definePlugin, z, type ChartData } from 'etoki';
const computed = new WeakMap<object, ChartData>();
function load(model: any): ChartData {
  let data = computed.get(model);
  if (data === undefined) computed.set(model, (data = { layout: 'bars', suffix: ' ms', items: model.rates.map((rate: number, i: number) => ({ id: \`m\${i}\`, label: \`Model \${i}\`, value: { slow: 10 * rate, fast: 5 * rate } })), limits: [{ id: 'budget', label: 'Budget', value: 16.7 }] }));
  return data;
}
const params = {};
export default definePlugin({ name: 'rates', components: [defineComponent({
  type: 'load',
  params: z.object({}).strict(),
  actions: CHART_ACTIONS.instance,
  elements: ({ model }) => chart.elements!({ params, model: load(model) }),
  checkCue: (cue) => chart.checkCue!({ ...cue, params, model: load(cue.model) }),
  cueLength: (cue) => chart.cueLength!({ ...cue, params, model: load(cue.model) }),
  check: ({ at, ...input }) => chart.check!({ ...input, params, model: load(input.model), at: (time) => ({ ...at(time), params, model: load(input.model) }) }),
  draw: (context) => chart.draw({ ...context, params, model: load(context.model) }),
})] });
`;
    const project = (cue: string) =>
      writeProject(join(work, `rates${counter++}`), {
        settings: 'plugins: [./rates]',
        files: { 'rates/package.json': '{ "name": "rates", "etoki": {} }', 'rates/plugin.ts': plugin, 'rates/DIRECTOR.md': '# Rates\n', 'models/data.yaml': 'rates: [1, 2]\n' },
        script: `etoki: 1\ntitle: Rates\nmodels: { data: ../models/data.yaml }\nstage:\n  - { id: load, component: rates/load, model: data, visible: true }\nchapters:\n  - id: one\n    beats:\n      - { id: b0, say: "Now ${cue} it moves.", hold: 2s }\n`,
      });
    const loaded = loadProject(project('{m1 show fast}'));
    const doc = frames(loaded)(loaded.timeline.duration - 0.05);
    expect([values(doc, 'm0'), values(doc, 'm1')]).toEqual([['10 ms'], ['10 ms']]);
    expect(parts(doc, 'm1', 'trace')).toHaveLength(1);
    expect(problemsOf(project('{m1 show fas}'))).toEqual([expect.stringMatching(/there is no Version "fas"; did you mean "fast"\?/)]);
  });
});
