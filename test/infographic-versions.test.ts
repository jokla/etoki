/** Figures that count between their Versions and switches that flip, through the frame function. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { animationEnds, frameRenderer } from '../src/frame/frame.ts';
import { captionBand } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { contrast, lch } from '../src/styles/colour.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { boxOf, frames, overlap, problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-versions-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;
const STYLES = [undefined, ...STYLE_NAMES];

interface Options {
  /** The narration of each Beat. */
  say?: string[];
  style?: string | undefined;
  more?: string;
  hold?: string;
}
const write = (params: string, { say = ['Look at this.'], style, more = 'visible: true,', hold = '2s' }: Options = {}) =>
  writeProject(join(work, `p${counter++}`), {
    settings: style === undefined ? '' : `theme: { style: ${style} }`,
    script: `etoki: 1
title: Versions
stage:
  - { id: info, component: infographic, ${more} params: ${params} }
chapters:
  - id: one
    beats:
${say.map((text, i) => `      - { id: b${i}, say: ${JSON.stringify(text)}, hold: ${hold} }`).join('\n')}
`,
  });

const ROUNDS = '{ id: rounds, label: Review rounds, value: { before: 2.08, after: 1.32 } }';
const PASS = '{ id: first-pass, label: First-round pass, value: { before: 65, after: 78 }, suffix: "%" }';
const FIGURES = `{ layout: figures, items: [${ROUNDS}, ${PASS}] }`;

/** What an item's figure and trace say. */
const figure = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="info.${id}"] [data-etoki-role="figure"]`)?.textContent;
const trace = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="info.${id}"] [data-etoki-role="trace"]`);
const load = (params: string, options?: Options) => {
  const project = loadProject(write(params, options));
  const beats = project.timeline.chapters.flatMap((c) => c.beats);
  const cue = (n: number) => beats.flatMap((b) => b.cues)[n]!.time;
  return { project, at: frames(project), cue, end: project.timeline.duration - 0.05, settled: beats.map((b) => b.end - 0.02) };
};

describe('a figure with Versions', () => {
  it('counts from the first to the one a Cue names, and stays there', () => {
    const { at, cue, end } = load(FIGURES, { say: ['Rounds fell {rounds show after 1s} a lot.'] });
    expect(figure(at(0), 'rounds')).toBe('2.08');
    expect(figure(at(cue(0) + 0.5), 'rounds')).toBe('1.70');
    expect(figure(at(cue(0) + 1), 'rounds')).toBe('1.32');
    expect(figure(at(end), 'rounds')).toBe('1.32');
    expect(figure(at(end), 'first-pass')).toBe('65%');
  });

  it('counts on its own word, or with the whole instance; a fixed number stays', () => {
    const items = `[${ROUNDS}, ${PASS}, { id: teams, label: Teams, value: 3 }, { id: text, label: Latency, value: 23 ms }]`;
    const { at, cue, end } = load(`{ layout: figures, items: ${items} }`, { say: ['Now {info show after} everything {info appear} moves.', 'And {rounds show before 0.5s} back it goes.'] });
    // 1.2 seconds by default.
    expect(figure(at(cue(0) + 0.9), 'first-pass')).toBe('77%');
    const after = at(cue(0) + 1.2);
    expect(['rounds', 'first-pass', 'teams', 'text'].map((id) => figure(after, id))).toEqual(['1.32', '78%', '3', '23 ms']);
    expect(['rounds', 'first-pass', 'teams', 'text'].map((id) => figure(at(end), id))).toEqual(['2.08', '78%', '3', '23 ms']);
  });

  it('counts up from zero on reveal, and is there finished without it', () => {
    const { at, cue, end } = load(FIGURES, { more: '', say: ['Look {rounds appear} {rounds reveal 1s} here, and {first-pass appear} there.'] });
    expect(figure(at(cue(0) + 0.01), 'rounds')).toBe('0.00');
    expect(figure(at(cue(0) + 0.5), 'rounds')).toBe('1.04');
    expect(figure(at(end), 'rounds')).toBe('2.08');
    expect(figure(at(cue(2) + 0.01), 'first-pass')).toBe('65%');
  });

  it('grows to the Version it is in, all figures together with the instance', () => {
    const { at, cue, end } = load(FIGURES, { more: '', say: ['First {info show after 0s}, then {info appear} {info reveal 1s} look.'] });
    expect(['rounds', 'first-pass'].map((id) => figure(at(cue(1) + 0.5), id))).toEqual(['0.66', '39%']);
    expect(['rounds', 'first-pass'].map((id) => figure(at(end), id))).toEqual(['1.32', '78%']);
  });

  it('gives its Beat until it has ended, for the Presentation to settle there', () => {
    const { project, cue } = load(FIGURES, { say: ['Rounds {rounds show after} fell.', 'And {info show before 1.5s} back.'] });
    const ends = animationEnds(project.scene);
    expect(ends.get('b0')).toBeCloseTo(cue(0) + 1.2);
    expect(ends.get('b1')).toBeCloseTo(cue(1) + 1.5);
  });

  it('is the same at a time whichever order times are asked in', () => {
    const path = write(FIGURES, { more: '', say: ['Look {info appear} {info reveal 0.5s} here.', 'Rounds {rounds show after} fell.', 'And {info show before} back.'] });
    const project = loadProject(path);
    const times = Array.from({ length: 40 }, (_, i) => (i / 40) * project.timeline.duration);
    const draw = () => frameRenderer(loadProject(path).scene);
    const [forwards, backwards] = [draw(), draw()];
    const there = times.map((t) => forwards(t));
    const back = [...times].reverse().map((t) => backwards(t)).reverse();
    expect(back).toEqual(there);
  });

  it.each(STYLES)('moves nothing and keeps its size while it counts, in the Style %s', (style) => {
    const items = `[{ id: changes, label: Changes a day, value: { before: 2500, after: 31000 }, suffix: + }, { id: cost, label: Cost, text: For every review., value: { before: 9.5, after: -11 }, prefix: $ }, ${ROUNDS}]`;
    const { at, cue } = load(`{ layout: figures, title: What changed, items: ${items} }`, { say: ['All {info show after 1s} of it moves.'], style });
    const layout = (time: number) => {
      const doc = at(time);
      const texts = [...doc.querySelectorAll('[data-etoki-id="info"] text')].filter((t) => t.getAttribute('data-etoki-role') !== 'trace' && t.getAttribute('opacity') !== '0');
      // The figures' letters change; where they start, and all else, does not.
      return { boxes: ['changes', 'cost', 'rounds'].map((id) => boxOf(doc, `info.${id}`)), texts: texts.map((t) => ['x', 'y', 'font-size'].map((name) => t.getAttribute(name))) };
    };
    const start = layout(cue(0) - 0.01);
    for (const later of [0.1, 0.3, 0.5, 0.7, 0.9, 1, 1.5]) expect(layout(cue(0) + later)).toEqual(start);
  });

  it('says where it started once it is in another Version', () => {
    const { at, cue, settled } = load(FIGURES, { say: ['Rounds {rounds show after 1s} fell.', 'And {rounds show before 1s} back.'] });
    expect(trace(at(cue(0) - 0.01), 'rounds')).toBeNull();
    expect(trace(at(settled[0]!), 'rounds')!.textContent).toBe('from 2.08');
    expect(trace(at(settled[0]!), 'rounds')!.getAttribute('opacity')).toBeNull();
    expect(trace(at(settled[0]!), 'first-pass')).toBeNull();
    expect(trace(at(settled[1]!), 'rounds')).toBeNull();
  });

  it('says so with its unit, and leaves it out when told to', () => {
    const say = ['All {info show after} moves.'];
    const shown = load(FIGURES, { say });
    expect(trace(shown.at(shown.end), 'first-pass')!.textContent).toBe('from 65%');
    const without = load(FIGURES.replace('{ layout', '{ trace: false, layout'), { say });
    expect(figure(without.at(without.end), 'first-pass')).toBe('78%');
    expect(trace(without.at(without.end), 'first-pass')).toBeNull();
  });
});

const SWITCHES = '{ layout: switches, title: Rules, items: [{ id: cap, label: Three-round cap }, { id: diff-only, label: Review only the diff, on: true }, { id: tests, label: Tests come first, icon: check, text: Before any review. }] }';

/** How far to the right a switch's knob is on its track: 0 all the way left, 1 all the way right. */
const knob = (doc: Document, id: string) => {
  const part = (role: string) => doc.querySelector(`[data-etoki-id="info.${id}"] [data-etoki-role="${role}"]`)!;
  const number = (el: Element, name: string) => Number(el.getAttribute(name));
  const [track, dot] = [part('switch'), part('knob')];
  const [left, width, r] = [number(track, 'x'), number(track, 'width'), number(dot, 'rx')];
  const inset = number(track, 'height') / 2 - r;
  return (number(dot, 'cx') - r - inset - left) / (width - 2 * (r + inset));
};

describe('a switch', () => {
  it('is off, or on where the item says so, and flips on its Cues', () => {
    const { at, cue, settled } = load(SWITCHES, { say: ['A cap {cap show on 1s} helps.', 'Without {cap show off} it, no.', 'All {info show on} of them.'] });
    expect(['cap', 'diff-only', 'tests'].map((id) => knob(at(0), id))).toEqual([0, 1, 0]);
    expect(knob(at(cue(0) + 0.5), 'cap')).toBeCloseTo(0.5);
    expect(settled.map((t) => knob(at(t), 'cap'))).toEqual([1, 0, 1]);
    expect(['cap', 'diff-only', 'tests'].map((id) => knob(at(settled[2]!), id))).toEqual([1, 1, 1]);
    expect(at(settled[2]!).querySelector('[data-etoki-role="trace"]')).toBeNull();
  });

  it.each([undefined, 'plain', 'aurora'])('is seen to be highlighted without an icon, in the Style %s', (style) => {
    const drawn = (say: string) => {
      const { at, end } = load(SWITCHES, { say: [say], style });
      return at(end).querySelector('[data-etoki-id="info.cap"]')!.innerHTML;
    };
    expect(drawn('One {cap highlight} two three.')).not.toBe(drawn('One two three.'));
  });
});

const LAYOUTS: Record<string, [params: string, say: string]> = {
  figures: [`{ layout: figures, title: What the cap changed, items: [${ROUNDS}, ${PASS}, { id: changes, label: Changes a day, icon: camera, value: { before: 2500, after: 30000 }, suffix: + }] }`, 'All {info show after} of it moves.'],
  switches: ['{ layout: switches, title: Rules, items: [{ id: cap, label: Three-round cap, icon: camera }, { id: diff-only, label: Review only the diff, on: true }, { id: tests, label: Tests come first, text: Before anybody reads the code. }, { id: size, label: Small changes }] }', 'A cap {cap show on} helps.'],
};

describe.each(Object.entries(LAYOUTS))('the layout %s', (name, [params, say]) => {
  it.each(STYLES)('is free of problems and suggestions, with its items apart, in the Style %s', (style) => {
    for (const more of ['visible: true,', 'visible: true, area: { width: 0.5 },']) {
      const { project, at, settled } = load(params, { say: ['Look at this.', say], style, more });
      expect(project.advice).toEqual([]);
      const boxes = project.scene.stage[0]!.params.items as { id: string }[];
      settled.forEach((time) => {
        const doc = at(time);
        const all = boxes.map(({ id }) => boxOf(doc, `info.${id}`));
        all.forEach((box, i) => {
          expect(box[1] + box[3]).toBeLessThanOrEqual(captionBand(project.scene.output).y);
          all.slice(i + 1).forEach((other) => expect(overlap(box, other)).toBe(false));
        });
      });
    }
  });

  it.each([undefined, 'papercut', 'aurora'])('exports to Excalidraw as text and shapes that lie where they are drawn, in the Style %s', (style) => {
    const { project, settled } = load(params, { say: [say], style });
    const { elements } = JSON.parse(excalidrawSnapshot(project.scene, settled[0]!)) as { elements: { type: string; text?: string; x: number; y: number; width: number; height: number }[] };
    const texts = elements.filter((el) => el.type === 'text');
    const said = texts.map((el) => el.text);
    if (name === 'figures') expect(said).toEqual(expect.arrayContaining(['1.32', 'from 2.08', '78%', 'from 65%', '30,000+']));
    else expect(elements.filter((el) => el.type === 'ellipse')).toHaveLength(4);
    texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => expect(overlap([a.x, a.y + a.height * 0.2, a.width, a.height * 0.6], [b.x, b.y + b.height * 0.2, b.width, b.height * 0.6]), `${a.text} and ${b.text}`).toBe(false)));
  });
});

describe('etoki check', () => {
  const THREE = `{ layout: figures, items: [${ROUNDS}, ${PASS}, { id: teams, label: Teams, value: 3 }, { id: latency, label: Latency, value: 23 ms }] }`;
  const one = (value: string) => `{ layout: figures, items: [{ id: a, label: A, ${value} }] }`;
  const two = (a: string, b: string) => `{ layout: figures, items: [{ id: a, label: A, value: ${a} }, { id: b, label: B, value: ${b} }] }`;

  it.each([
    ['an unknown Version', THREE, '{rounds show aftr}', /beat "b0": Cue \{rounds show\}: there is no Version "aftr"; did you mean "after"\? \(Versions: before, after\)/],
    ['no Version', THREE, '{info show}', /beat "b0": Cue \{info show\}: say which Version to show \(before, after\), e.g. "show after 1s"/],
    ['more than a Version and a length', THREE, '{info show after fast}', /write the Version and, if wanted, how long it takes, e.g. "show after 1s"/],
    ['show on a fixed number', THREE, '{teams show after}', /Cue \{teams show\}: "teams" has no Versions to show; write the value of a figure as a number for each, e.g. value: \{ before: 2.08, after: 1.32 \}/],
    ['show on a text', THREE, '{latency show after}', /"latency" has no Versions to show/],
    ['show where nothing has Versions', '{ layout: figures, items: [{ id: teams, label: Teams, value: 3 }] }', '{info show after}', /Cue \{info show\}: nothing in it has Versions to show; write the value of a figure as a number for each/],
    ['show on another layout', '{ layout: cards, items: [{ id: a, label: A }] }', '{info show after}', /nothing in it has Versions/],
    ['an unknown Version of a switch', SWITCHES, '{cap show onn}', /there is no Version "onn"; did you mean "on"\? \(Versions: off, on\)/],
    ['reveal on a text', THREE, '{latency reveal}', /"latency" cannot grow from zero; .*as a number/],
    ['reveal on switches', SWITCHES, '{info reveal}', /nothing in it can grow from zero; .*"appear"/],
    ['reveal on a switch', SWITCHES, '{cap reveal}', /"info.cap" does not support "reveal"/],
    ['reveal with a Version', THREE, '{info reveal after}', /"reveal" takes only how long it lasts, e.g. "reveal 1s"/],
  ])('reports %s', (_, params, cue, message) => {
    expect(problemsOf(write(params, { say: [`Look ${cue} here.`], more: '' }))).toContainEqual(expect.stringMatching(message));
  });

  it.each([
    ['a Version that one value lacks', two('{ before: 1, after: 2 }', '{ before: 1 }'), /params.items.1.value: "b" has no Version "after", which others have; every value has the same Versions, or none/],
    ['a misspelt Version', two('{ before: 1, after: 2 }', '{ before: 1, aftr: 2 }'), /params.items.1.value: "b" has no Version "after"; did you mean that by "aftr"\?/],
    ['a Version that only one value has', two('{ before: 1, after: 2 }', '{ before: 1, after: 2, later: 3 }'), /"b" has a Version "later" that others lack/],
    ['no Versions at all', one('value: {}'), /params.items.0.value: name at least one Version/],
    ['texts for Versions', one('value: { before: 2 days, after: 1 day }'), /params.items.0.value: Version "before" is a text; .*"prefix" and "suffix"/],
    ['a Version with a wrong name', one('value: { Before: 2, after: 1 }'), /params.items.0.value: Version "Before": use lowercase letters/],
    ['a list', one('value: [1, 2]'), /params.items.0.value: write a number, one for each Version .* or a text/],
    ['a suffix of a text', one('value: 23, suffix: ms }, { id: b, label: B, value: 23 ms, suffix: ms'), /params.items.1.suffix: "b" has a text for its value, which is shown as it is/],
    ['on elsewhere', one('value: 3, on: true'), /params.items.0.on: only the layout "switches" has items that are on or off/],
    ['a value of a switch', '{ layout: switches, items: [{ id: a, label: A, value: 3 }] }', /only the layout "figures" shows values/],
    ['a trace elsewhere', '{ layout: switches, trace: false, items: [{ id: a, label: A }] }', /params.trace: only the layout "figures" shows where a value started/],
    ['too many switches', `{ layout: switches, items: [${Array.from({ length: 7 }, (_, i) => `{ id: s${i}, label: S }`).join(', ')}] }`, /7 items are too many to read in "switches" \(at most 6\)/],
  ])('reports %s', (_, params, message) => {
    expect(problemsOf(write(params))).toContainEqual(expect.stringMatching(message));
  });

  it('takes Versions in any order, and starts all values in the first that is written', () => {
    const { at } = load(two('{ before: 1, after: 2 }', '{ after: 4, before: 3 }'));
    expect(['a', 'b'].map((id) => figure(at(0), id))).toEqual(['1', '3']);
  });

  it('reports a change that is still moving when its Beat settles', () => {
    const problems = (cue: string, more = 'visible: true,') => problemsOf(write(FIGURES, { say: [`Look at this ${cue}`], hold: '0.5s', more }));
    expect(problems('{info show after}')).toEqual([expect.stringMatching(/beat "b0": "info": \{info show after\} is still moving when the Beat settles \(0.72s left\); add that much to the Beat's "hold" or make the Cue shorter/)]);
    expect(problems('{info.rounds show after 0.6s}')).toEqual([expect.stringMatching(/\{info.rounds show after 0.6s\} is still moving/)]);
    expect(problems('{info appear} {info reveal 1s}', '')).toEqual([expect.stringMatching(/\{info reveal 1s\} is still moving/)]);
    expect(problems('{info show after 0.4s}')).toEqual([]);
  });

  it('reports a change that starts before the last one of the same value has ended', () => {
    const problems = (say: string, more = 'visible: true,') => problemsOf(write(FIGURES, { say: [say], more }));
    const early = [expect.stringMatching(/beat "b0": "info": \{info show before\} starts before \{info.rounds show after 2s\} has ended \(\d.*s left\), and both change "rounds"; let that one finish, or make it shorter/)];
    expect(problems('One {rounds show after 2s} two {info show before} three.')).toEqual(early);
    expect(problems('One {info show after 2s} two {rounds show before} three.')).toEqual([expect.stringMatching(/both change "rounds"/)]);
    expect(problems('One {info appear} {info reveal} two {rounds show after} three.', '')).toEqual([expect.stringMatching(/\{info.rounds show after\} starts before \{info reveal\} has ended/)]);
    // Two values may move at once, and one after the other.
    expect(problems('One {rounds show after 2s} two {first-pass show after} three.')).toEqual([]);
    expect(problems('One {rounds show after 0.1s} two {info show before 0.1s} three.')).toEqual([]);
  });

  it('reports a reveal of what is already seen, which would jump back to nothing', () => {
    const problems = (say: string, more = '') => problemsOf(write(FIGURES, { say: [say], more }));
    expect(problems('One {rounds appear} two {rounds reveal} three.')).toEqual([expect.stringMatching(/beat "b0": "info": \{info.rounds reveal\} comes when "rounds" is already on screen, so it would jump back to nothing; put it on the word where it appears, or leave it out/)]);
    expect(problems('One {rounds appear} two {info appear} {info reveal} three.')).toEqual([expect.stringMatching(/\{info reveal\} comes when "rounds" is already on screen/)]);
    expect(problems('One two {info reveal} three.', 'visible: true,')).toEqual([expect.stringMatching(/already on screen/)]);
    // Seen from the very start, and grown from there; or gone and back.
    expect(problems('{info reveal} One two three.', 'visible: true,')).toEqual([]);
    expect(problems('One {info appear} two three {info hide 0.1s} four five {info appear} {info reveal} six.')).toEqual([]);
    expect(problems('One {info appear} {info reveal} two.')).toEqual([]);
  });
});

describe('an item that goes grey', () => {
  const colours = (doc: Document, id: string) => [...doc.querySelector(`[data-etoki-id="info.${id}"]`)!.outerHTML.matchAll(/#[0-9a-f]{6}/g)].map(([c]) => lch(c));
  const strongest = (doc: Document, id: string) => Math.max(...colours(doc, id).map(({ c }) => c));
  const STEPS = '{ layout: steps, items: [{ id: calm, label: Calm, icon: camera }, { id: tense, label: Tense, icon: camera }] }';

  it.each(STYLES)('loses its colour little by little, and keeps the others, in the Style %s', (style) => {
    const { at, cue, end } = load(STEPS, { say: ['Now {calm grey 1s} the next one.'], style });
    const [before, half, after] = [0, cue(0) + 0.5, end].map((t) => at(t)) as [Document, Document, Document];
    const drawn = (doc: Document) => doc.querySelector('[data-etoki-id="info.calm"]')!.innerHTML;
    expect(new Set([before, half, after].map(drawn)).size).toBe(3);
    // A blueprint has one colour for everything, so only its lines get weaker.
    if (style !== 'blueprint') expect(strongest(after, 'calm')).toBeLessThan(strongest(before, 'calm') * 0.6);
    expect(strongest(at(end), 'tense')).toBeCloseTo(strongest(at(0), 'tense'));
  });

  it('can still be read, and has its colour back when it is pointed at or switched on', () => {
    const { at, settled } = load(SWITCHES, { say: ['Off {diff-only show off} {diff-only grey} it goes.', 'And {diff-only show on} on.', 'All {cap grey} of {info show on} them.'], style: 'plain' });
    const text = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="info.${id}"] text`)!.getAttribute('fill')!;
    const [off, on, all] = settled.map((t) => at(t)) as [Document, Document, Document];
    expect(text(off, 'diff-only')).not.toBe(text(on, 'diff-only'));
    expect(contrast(text(off, 'diff-only'), '#ffffff')).toBeGreaterThan(4.5);
    expect(text(on, 'diff-only')).toBe(text(on, 'cap'));
    expect(text(all, 'cap')).toBe(text(all, 'diff-only'));
  });
});
