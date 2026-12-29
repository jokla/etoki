/** The flow Plugin through the frame function: what one moment of a flow looks like, and that nothing jumps between two. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { FlowModel } from '../plugins/flow/src/model.ts';
import { simulate } from '../plugins/flow/src/simulate.ts';
import { loadProject } from '../src/project/load.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { flowProject, type FlowProject } from './support/flow.ts';
import { attr, boxOf, frames } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-flow-line-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;
const script = (options: FlowProject) => flowProject(join(work, `p${counter++}`), options);

/** Everything a flow can do, in 40 hours that last 10 s: two ways, a burst, a halt, failures, a hired worker. */
const BUSY = `
clock: { unit: hour, length: 40, speed: 4 }
sources: [{ id: changes, every: 2, count: 8 }]
stations:
  - { id: write, takes: 1.5, workers: 3, sends: { review: 1, bot: 0 } }
  - { id: review, takes: 1, room: 10, fails: { items: [5], then: dropped, back: write } }
  - { id: bot, takes: 1, workers: 2, fails: { every: 6, tries: 1 } }
ends: [{ id: merged }, { id: dropped }]
connections: [{ from: changes, to: write }, { from: write, to: review }, { from: write, to: bot }, { from: review, to: merged }, { from: bot, to: merged }]
events:
  - { at: 9, source: changes, burst: 24 }
  - { at: 14, station: review, do: halt }
  - { at: 18, station: review, do: resume }
  - { at: 20, station: write, sends: in-turn }
  - { at: 24, station: review, workers: 3 }
  - { at: 32, station: review, workers: 1 }
marks: { jam: 13, stopped: 17, open: 26, late: 36 }
`;
/** Copies, and a queue that is longer than there is room to draw. */
const LONG = `
clock: { unit: hour, length: 40, speed: 4, travel: 2 }
sources: [{ id: changes, count: 200, sends: copies }]
stations: [{ id: review, takes: 0.8, workers: 4 }, { id: test, takes: 1.6, workers: 4 }]
ends: [{ id: merged }]
connections: [{ from: changes, to: review }, { from: changes, to: test }, { from: review, to: merged }, { from: test, to: merged }]
marks: { jam: 4, later: 20 }
`;
const PLAY = ['{ id: run, duration: 11s, say: "{line play end} It runs." }'];

const played = (model: string, options: Omit<FlowProject, 'model'> = {}) => {
  const project = loadProject(script({ beats: PLAY, ...options, model }));
  const frame = frames(project);
  return { project, frame, at: (clock: number) => frame(clock / 4) };
};
const element = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="line.${id}"]`)!;
const figure = (doc: Document, id: string) => element(doc, id).querySelector('[data-etoki-role="figure"]')!;
const figureOf = (doc: Document, id: string) => Number(figure(doc, id).textContent);
const roles = (doc: Document, id: string, role: string) => [...element(doc, id).querySelectorAll(`[data-etoki-role="${role}"]`)];

/** Where each drawn item is and how well it is seen, by its number and copy. */
function itemsIn(doc: Document): Map<string, { x: number; y: number; opacity: number }> {
  const found = new Map<string, { x: number; y: number; opacity: number }>();
  for (const ellipse of doc.querySelectorAll('[data-etoki-role="item"]')) {
    let opacity = 1;
    let id = '';
    for (let el: Element | null = ellipse; el !== null && id === ''; el = el.parentElement) {
      opacity *= Number(el.getAttribute('opacity') ?? 1);
      id = el.getAttribute('data-etoki-id') ?? '';
    }
    const copy = [...found.keys()].filter((k) => k.startsWith(`${id} `)).length;
    found.set(`${id} ${copy}`, { x: Number(ellipse.getAttribute('cx')), y: Number(ellipse.getAttribute('cy')), opacity });
  }
  return found;
}

describe('a moment of a flow', () => {
  const { project, at, frame } = played(BUSY);
  const run = simulate(FlowModel.parse(parse(BUSY)));

  it('counts what the simulator counts, wherever the clock stands', () => {
    for (let clock = 0.3; clock < 40; clock += 1.7) {
      const [doc, moment] = [at(clock), run.at(clock)];
      for (const id of ['write', 'review', 'bot']) expect(figureOf(doc, `${id}-queue`), `${id} at ${clock}`).toBe(moment.waiting[id]);
      for (const id of ['merged', 'dropped']) expect(figureOf(doc, id), `${id} at ${clock}`).toBe(moment.done[id]);
    }
  });

  it('has as many dots as it counts: in the queues, with the workers and on the ways', () => {
    for (const clock of [5.4, 12.7, 17.3, 26.4, 36.4]) {
      const seen = [...itemsIn(at(clock)).values()].filter((i) => i.opacity > 0.5).length;
      const there = run.at(clock).items.filter((i) => i.place !== 'end').length;
      // One that sets off or arrives just then is only half seen.
      expect(Math.abs(seen - there), `at ${clock}`).toBeLessThanOrEqual(1);
    }
  });

  it('looks the same in whatever order it is asked for', () => {
    const times = [0, 2.2, 4.3, 6.1, 9.9];
    const draw = frameRenderer(project.scene, project.components);
    const forwards = times.map((t) => draw(t));
    const again = frameRenderer(project.scene, project.components);
    const backwards = [...times].reverse().map((t) => again(t)).reverse();
    expect(backwards).toEqual(forwards);
  });

  it('says that a station is halted with a sign and a word, not only with a colour', () => {
    expect(roles(at(13), 'review', 'halted')).toHaveLength(0);
    expect(roles(at(17), 'review', 'halted')[0]!.textContent).toBe('Halted');
    expect(roles(at(17), 'write', 'halted')).toHaveLength(0);
    expect(roles(at(20), 'review', 'halted')).toHaveLength(0);
  });

  it('keeps that sign until the resume', () => {
    const whole = (clock: number) => Number(roles(at(clock), 'review', 'halted')[0]?.getAttribute('opacity') ?? (roles(at(clock), 'review', 'halted').length > 0 ? 1 : 0));
    expect(whole(14)).toBe(0);
    for (const clock of [14.4, 16, 17.9, 18]) expect(whole(clock), `at ${clock}`).toBeGreaterThan(0.99);
  });

  it('marks a failed item with a cross, until it succeeds', () => {
    const crosses = (clock: number) => [...element(at(clock), 'item-5').querySelectorAll('path')].length;
    const failed = run.tokens.find((t) => t.item === 5)!.steps.find((s) => s.failed)!;
    expect(crosses(failed.from - 0.1)).toBe(0);
    expect(crosses(failed.from + 1.5)).toBe(1);
  });

  it('has a place for each worker, and one more when one is hired', () => {
    expect(roles(at(20), 'review', 'worker')).toHaveLength(1);
    expect(roles(at(24.5), 'review', 'worker')).toHaveLength(3);
    expect(roles(at(39), 'review', 'worker')).toHaveLength(1);
  });

  it('shows how much room a queue has', () => {
    expect(roles(at(1), 'review-queue', 'seat')).toHaveLength(10);
    expect(roles(at(1), 'write-queue', 'seat')).toHaveLength(0);
  });

  it('draws parallel ways beneath each other, between what they leave and where they meet', () => {
    const doc = at(26);
    const box = (id: string) => boxOf(doc, `line.${id}`);
    const middle = (id: string) => box(id)[0] + box(id)[2] / 2;
    expect(middle('review')).toBeCloseTo(middle('bot'), 0);
    expect(box('review')[1] + box('review')[3]).toBeLessThan(box('bot')[1]);
    expect(middle('write')).toBeLessThan(middle('review'));
    expect(middle('merged')).toBeGreaterThan(middle('review'));
  });

  it('holds every figure and thing in its place while the numbers change', () => {
    const places = (clock: number) =>
      ['write-queue', 'review-queue', 'bot-queue', 'merged', 'dropped'].map((id) => [figure(at(clock), id).getAttribute('x'), figure(at(clock), id).getAttribute('y')]);
    const boxes = (clock: number) => ['write', 'review', 'bot', 'changes', 'review-queue'].map((id) => attr(at(clock), `line.${id}`, 'box'));
    for (const clock of [8, 13, 26, 39]) {
      expect(places(clock)).toEqual(places(0));
      expect(boxes(clock)).toEqual(boxes(0));
    }
  });

  it('stands still when nothing plays', () => {
    expect(frame(10.4).querySelector('[data-etoki-id="line"]')!.outerHTML).toBe(frame(10.9).querySelector('[data-etoki-id="line"]')!.outerHTML);
  });
});

describe('between two frames', () => {
  it.each<[string, string, FlowProject['style']]>([
    ['a busy line', BUSY, undefined],
    ['a busy line of Transit, whose lines go round corners', BUSY, 'transit'],
    ['copies and a queue that is too long', LONG, undefined],
  ])('no item jumps: %s', (_, model, style) => {
    const { project } = played(model, { ...(style !== undefined ? { style } : {}) });
    const frame = frames(project);
    let before = itemsIn(frame(0));
    let furthest: [number, string] = [0, ''];
    let faintest: [number, string] = [0, ''];
    for (let n = 1; n <= 60 * 10.2; n += 1) {
      const time = n / 60;
      const now = itemsIn(frame(time));
      for (const [id, { x, y, opacity }] of now) {
        const was = before.get(id);
        if (was === undefined) {
          expect(opacity, `${id} appears at ${time}`).toBeLessThan(0.35);
          continue;
        }
        if (Math.max(opacity, was.opacity) < 0.05) continue;
        const [far, faint] = [Math.hypot(x - was.x, y - was.y), Math.abs(opacity - was.opacity)];
        if (far > furthest[0]) furthest = [far, `${id} at ${time * 4}`];
        if (faint > faintest[0]) faintest = [faint, `${id} at ${time * 4}`];
      }
      before = now;
    }
    // The longest way, back from review to write, is some 1600 px in 0.25 s: 107 px in a frame.
    expect(furthest[0], furthest[1]).toBeLessThan(115);
    expect(faintest[0], faintest[1]).toBeLessThan(0.55);
  }, 60_000);
});

describe('at every Mark', () => {
  // Marks all over the clock: at moments when things happen, just after them, and in between.
  const clocks = [1, 2.05, 3, 4.6, 7, 9.1, 9.5, 10, 10.02, 11, 11.5, 12, 13, 14, 14.1, 16.3, 18, 18.1, 19, 20, 21.55, 22, 23, 24, 24.1, 26, 27.7, 29, 30.05, 32, 32.1, 34, 36.6, 39];
  const marked = (model: string) => `${model.slice(0, model.indexOf('marks:'))}marks: { ${clocks.map((c, i) => `m${i}: ${c}`).join(', ')} }`;

  /** The dots that stand in a queue, by where they are drawn, and the number it says it does not draw. */
  function standing(doc: Document, id: string): { dots: number; more: number; said: number } {
    const [x, y, width, height] = boxOf(doc, `line.${id}-queue`);
    const dots = [...itemsIn(doc).values()].filter((i) => i.opacity > 0 && i.x > x - 12 && i.x < x + width && i.y > y && i.y < y + height).length;
    return { dots, more: Number(roles(doc, `${id}-queue`, 'not-drawn')[0]?.textContent?.slice(1) ?? 0), said: figureOf(doc, `${id}-queue`) };
  }

  it.each<[string, string, string[], string | undefined, string]>([
    ['played to', BUSY, ['write', 'review', 'bot'], undefined, '1s'],
    ['jumped to', BUSY, ['write', 'review', 'bot'], undefined, '0s'],
    ['played to, in Blueprint', BUSY, ['write', 'review', 'bot'], 'blueprint', '3s'],
    ['played to, with copies and more than there is room for', LONG, ['review', 'test'], undefined, '1s'],
  ])('%s, the dots in a queue and those it says it does not draw are as many as its number', (_, model, queues, style, length) => {
    const area = model === LONG ? { area: '{ x: 0.05, y: 0, width: 0.65, height: 1 }' } : {};
    const { project, frame } = played(marked(model), { ...area, ...(style !== undefined ? { style } : {}), beats: clocks.map((_, i) => `{ id: b${i}, duration: 4s, say: "{line play m${i} ${length}} It is there." }`) });
    let most = 0;
    project.timeline.chapters[0]!.beats.forEach((beat, i) => {
      const doc = frame(beat.end - 0.01);
      for (const id of queues) {
        const { dots, more, said } = standing(doc, id);
        expect(dots + more, `${id} at ${clocks[i]}`).toBe(said);
        most = Math.max(most, more);
      }
    });
    if (model === LONG) expect(most).toBeGreaterThan(20);
  });
});

describe('the clock', () => {
  const beats = (...say: string[]) => say.map((s, i) => `{ id: b${i}, duration: 6s, say: ${JSON.stringify(s)} }`);
  const shows = (say: string[], time: number, model = BUSY) => element(played(model, { beats: beats(...say) }).frame(time), 'clock').textContent;

  it('starts at 0, runs to a Mark at the Model\'s speed, and stands there', () => {
    const say = ['{line play jam} It runs.'];
    expect(shows(say, 0)).toBe('Hour 0');
    expect(shows(say, 2)).toBe('Hour 8');
    expect(shows(say, 3.3)).toBe('Hour 13');
    expect(shows(say, 5.9)).toBe('Hour 13');
  });

  it('takes as long as the Cue says, and jumps with 0s, also back', () => {
    expect(shows(['{line play open 2s} It runs.'], 1)).toBe('Hour 13');
    expect(shows(['{line play open 2s} It runs.', '{line play start 0s} And again.'], 6.01)).toBe('Hour 0');
  });

  it('is only drawn when the Model names its unit', () => {
    const { frame } = played(BUSY.replace('unit: hour, ', ''));
    expect(element(frame(1), 'clock')).toBeNull();
  });
});

describe('one item', () => {
  const beats = (say: string) => [`{ id: b0, duration: 9s, say: ${JSON.stringify(`{line play jam 2s} The line runs for a while now, and there it goes on and on, ${say} and it is there.`)} }`];
  const { frame } = played(BUSY, { beats: beats('{item-9 highlight}') });

  it('carries its number while it is highlighted, larger than the others and on top of them', () => {
    const doc = frame(8.9);
    const nine = element(doc, 'item-9');
    expect(nine.textContent).toBe('9');
    expect(element(doc, 'item-10').textContent).toBe('');
    const radius = (id: string) => Number(roles(doc, id, 'item')[0]!.getAttribute('rx'));
    expect(radius('item-9')).toBeGreaterThan(radius('item-10') * 1.2);
    const order = [...doc.querySelectorAll('[data-etoki-id^="line.item-"]')].map((e) => e.getAttribute('data-etoki-id'));
    expect(order.at(-1)).toBe('line.item-9');
    expect(order.length).toBeGreaterThan(20);
  });

  it('is one Element with all its copies', () => {
    const doc = played(LONG).at(1);
    expect(roles(doc, 'item-3', 'item')).toHaveLength(2);
    expect(doc.querySelectorAll('[data-etoki-id="line.item-3"]')).toHaveLength(1);
  });

  it('is followed by the camera, from queue to worker to end', () => {
    const { frame: followed } = played(BUSY, {
      beats: [`{ id: b0, duration: 5s, say: "{line play jam 2s} The line runs for a while now, and there it goes, {item-9 focus} on." }`, `{ id: b1, duration: 7s, say: "{line play open 5s} So it goes on." }`],
    });
    const places = new Set<string>();
    for (let time = 5; time < 11.8; time += 0.25) {
      const doc = followed(time);
      const [x, y, w, h] = boxOf(doc, 'line.item-9');
      const [left, top, width, height] = doc.querySelector('svg svg')!.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number];
      expect(width).toBeLessThan(1100);
      // Held in the middle half of the picture all the way.
      expect(Math.abs((x + w / 2 - left) / width - 0.5), `at ${time}`).toBeLessThan(0.25);
      expect(Math.abs((y + h / 2 - top) / height - 0.5), `at ${time}`).toBeLessThan(0.25);
      places.add(`${Math.round(left / 100)}`);
    }
    // It has been somewhere.
    expect(places.size).toBeGreaterThan(3);
  });
});

describe('how many get through', () => {
  it('is said at each end, on average over the time the Script asks for', () => {
    // One every hour from 5 on: 1 for the first way, 1 for the work, 1 for the last way ...
    const steady = `
clock: { unit: hour, length: 40, speed: 4 }
sources: [{ id: changes, every: 1 }]
stations: [{ id: review, takes: 1 }]
ends: [{ id: merged }]
connections: [{ from: changes, to: review }, { from: review, to: merged }]`;
    const { at } = played(steady, { params: '{ throughput: 10 }' });
    expect(roles(at(30.5), 'merged', 'throughput')[0]!.textContent).toBe('1.0 per hour');
    expect(roles(played(steady).at(30.5), 'merged', 'throughput')).toHaveLength(0);
  });
});

describe('in every Style', () => {
  const MARKS = ['jam 0s', 'stopped 0s', 'open 0s', 'late 0s', 'end 0s'];
  const beats = (marks: string[], extra = '') => marks.map((m, i) => `{ id: b${i}, duration: 5s, say: "{line play ${m}} It is there now, as ever${i === 0 ? extra : ''}." }`);

  it.each([undefined, ...STYLE_NAMES])('it is readable in every state: %s', (style) => {
    const options = style === undefined ? {} : { style };
    const quiet = (advice: readonly string[]) => advice.filter((a) => !a.includes('outside the project folder'));
    expect(quiet(played(BUSY, { ...options, beats: beats(MARKS, ' {item-5 highlight}'), params: '{ throughput: 10 }' }).project.advice)).toEqual([]);
    expect(quiet(played(LONG, { ...options, beats: beats(['jam 0s', 'later 0s']) }).project.advice)).toEqual([]);
  });
});

describe('two hundred items', () => {
  it('are drawn fast enough for 60 frames a second', () => {
    const { project } = played(LONG);
    const draw = frameRenderer(project.scene, project.components);
    for (let t = 0; t < 1; t += 0.05) draw(t);
    // The best of a few tries: other programs run on this machine as well.
    const tries = Array.from({ length: 5 }, (_, k) => {
      const start = performance.now();
      for (let n = 0; n < 12; n++) draw(1 + k + n / 60);
      return (performance.now() - start) / 12;
    });
    expect(Math.min(...tries)).toBeLessThan(1000 / 60);
  });
});
