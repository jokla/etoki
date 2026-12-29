/** Infographics and graphs with icons, through the frame function: nothing is placed by hand, so nothing may collide. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { captionBand } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { attr, boxOf, frames, overlap, problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-infographic-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

const instance = (component: string, params: string, say: string, more: string) => `etoki: 1
title: Infographic
stage:
  - { id: info, component: ${component}, ${more} params: ${params} }
chapters:
  - id: one
    beats:
      - { id: b, say: ${JSON.stringify(say)}, hold: 2s }
`;
const write = (component: string, params: string, { say = 'Look at this.', style, more = 'visible: true,' }: { say?: string; style?: string; more?: string } = {}) =>
  writeProject(join(work, `p${counter++}`), { script: instance(component, params, say, more), settings: style === undefined ? '' : `theme: { style: ${style} }` });
const STYLES = [undefined, ...STYLE_NAMES];

const TEXT = 'The camera sends a picture sixty times a second.';
const items = (count: number, more: (i: number) => string = () => '') => `[${Array.from({ length: count }, (_, i) => `{ id: i${i}, label: Point ${i + 1}, icon: camera, text: ${TEXT}${more(i)} }`).join(', ')}]`;
const LAYOUTS: Record<string, string> = {
  steps: `{ layout: steps, title: How it works, items: ${items(4)} }`,
  cards: `{ layout: cards, items: ${items(5)} }`,
  list: `{ layout: list, title: Three things, items: ${items(3)} }`,
  figures: `{ layout: figures, items: ${items(3, (i) => `, value: "${i + 1}23 ms"`)} }`,
  compare: `{ layout: compare, left: Before, right: After, items: ${items(6, (i) => `, side: ${i < 3 ? 'left' : 'right'}`)} }`,
};

describe.each(Object.entries(LAYOUTS))('the layout %s', (_, params) => {
  it.each(STYLES)('keeps its items apart and above the captions, in the Style %s', (style) => {
    const project = loadProject(write('infographic', params, { style }));
    const doc = frames(project)(project.timeline.duration - 0.1);
    const count = params.match(/id: i\d/g)!.length;
    const boxes = Array.from({ length: count }, (_, i) => boxOf(doc, `info.i${i}`));
    boxes.forEach((box, i) => {
      expect(box[0]).toBeGreaterThanOrEqual(0);
      expect(box[1]).toBeGreaterThanOrEqual(0);
      expect(box[0] + box[2]).toBeLessThanOrEqual(1920);
      expect(box[1] + box[3]).toBeLessThanOrEqual(captionBand(project.scene.output).y);
      boxes.slice(i + 1).forEach((other, j) => expect(overlap(box, other), `i${i} and i${i + 1 + j}`).toBe(false));
    });
    expect(doc.querySelectorAll('svg text').length).toBeGreaterThanOrEqual(count);
  });
});

describe('an infographic', () => {
  it('shows an item when its Cue says so, and holds its place before', () => {
    const project = loadProject(write('infographic', LAYOUTS.steps!, { say: 'One {i0 appear} and two {i1 appear} {i1 highlight} come up.', more: '', style: 'papercut' }));
    const at = frames(project);
    expect(['info.i0', 'info.i1', 'info.i2'].map((id) => attr(at(0), id, 'visibility'))).toEqual(['hidden', 'hidden', 'hidden']);
    const end = at(project.timeline.duration - 0.1);
    expect(['info.i0', 'info.i1', 'info.i2'].map((id) => attr(end, id, 'visibility'))).toEqual(['visible', 'visible', 'hidden']);
    expect(attr(end, 'info.i1', 'emphasis')).toBe('highlighted');
  });

  it.each([
    ['{ layout: figures, items: [{ id: a, label: A }] }', /"a" has no value; in "figures" every item is a number/],
    ['{ layout: cards, items: [{ id: a, label: A, value: "3" }] }', /only the layout "figures" shows values/],
    ['{ layout: compare, items: [{ id: a, label: A }, { id: b, label: B, side: right }] }', /in "compare" every item is on a side; give "a" side: left or side: right/],
    ['{ layout: compare, items: [{ id: b, label: B, side: right }] }', /nothing is on the left side/],
    ['{ layout: cards, left: Before, items: [{ id: a, label: A }] }', /only the layout "compare" has sides/],
    ['{ layout: cards, items: [{ id: a, label: A }, { id: a, label: B }] }', /item id "a" is used twice/],
    [`{ layout: steps, items: ${items(7)} }`, /7 items are too many to read in "steps" \(at most 6\)/],
    ['{ layout: cards, items: [{ id: a, label: A, icon: camra }] }', /there is no icon "camra"; did you mean "camera"\?/],
    ['{ layout: cards, items: [{ id: a, label: A, tone: 6 }] }', /tone/],
  ])('%s is a problem with a way out', (params, message) => {
    expect(problemsOf(write('infographic', params))).toContainEqual(expect.stringMatching(message));
  });

  it('says so when its texts do not fit, or can hardly be read', () => {
    const wordy = (times: number, area = '{ width: 0.5, height: 0.5 }') =>
      write('infographic', `{ layout: steps, items: [${Array.from({ length: 6 }, (_, i) => `{ id: i${i}, label: Point ${i}, icon: camera, text: ${`${TEXT} `.repeat(times)} }`).join(', ')}] }`, { more: `visible: true, area: ${area},` });
    expect(problemsOf(wordy(14))).toContainEqual(expect.stringMatching(/stage "info": what is in it does not fit its area even with small text; shorten the texts/));
    expect(loadProject(wordy(5, '{ width: 0.9, height: 0.8 }')).advice).toEqual([expect.stringMatching(/stage "info": its text is only 2\d pixels high on a frame of 1080, .*; shorten the texts/)]);
    expect(loadProject(write('infographic', LAYOUTS.steps!)).advice).toEqual([]);
  });
});

describe('a graph with icons', () => {
  const NODES = '{ id: camera, label: Camera, icon: camera }, { id: router, label: Frame router, icon: router }, { id: detector, label: Detector, icon: target, tone: 2 }, { id: store, label: Store, icon: database, note: keeps a week }, { id: phone, label: Phone, icon: phone }';
  const LINKS = '{ from: camera, to: router, label: 60 a second }, { from: router, to: detector, label: 30 a second }, { from: router, to: store }, { from: detector, to: phone, label: alarms }, { from: store, to: phone }';
  const IDS = ['camera', 'router', 'detector', 'store', 'phone'];

  it.each(STYLES.flatMap((style) => (['right', 'down'] as const).map((direction) => [style, direction] as const)))('has every node apart from the others, in the Style %s, going %s', (style, direction) => {
    const project = loadProject(write('graph', `{ direction: ${direction}, nodes: [${NODES}], connections: [${LINKS}] }`, { style }));
    const doc = frames(project)(project.timeline.duration - 0.1);
    const boxes = IDS.map((id) => boxOf(doc, `info.${id}`));
    boxes.forEach((box, i) => {
      expect(box[1] + box[3]).toBeLessThanOrEqual(captionBand(project.scene.output).y);
      boxes.slice(i + 1).forEach((other, j) => expect(overlap(box, other), `${IDS[i]} and ${IDS[i + 1 + j]}`).toBe(false));
    });
    // It runs the way it was asked to, and fills most of the stage that way.
    const axis = direction === 'right' ? 0 : 1;
    const [first, last] = [boxes[0]!, boxes[4]!];
    expect(last[axis]).toBeGreaterThan(first[axis] + first[axis + 2]!);
    if (direction === 'right') expect(last[0] + last[2] - first[0]).toBeGreaterThan(1300);
  });

  it.each(STYLES)('leaves the words on a link clear of the icons it joins, in the Style %s', (style) => {
    const nodes = ['camera', 'router', 'detector'].map((id) => `{ id: ${id}, label: ${id}, icon: ${id === 'detector' ? 'target' : id} }`);
    const project = loadProject(write('graph', `{ nodes: [${nodes.join(', ')}, { id: a, label: A, icon: phone }, { id: b, label: B, icon: trash }], connections: [{ from: camera, to: router, label: light }, { from: router, to: detector, label: 30 a second }, { from: detector, to: a, label: a person }, { from: detector, to: b }] }`, { style }));
    const doc = frames(project)(project.timeline.duration - 0.1);
    const label = [...doc.querySelector('[data-etoki-id="info.router-detector"]')!.querySelectorAll('text')].find((t) => t.textContent!.toLowerCase().includes('30 a second'))!;
    const half = (Number(label.getAttribute('font-size')) * 0.5 * '30 a second'.length) / 2;
    const [x, y] = [Number(label.getAttribute('x')), Number(label.getAttribute('y'))];
    for (const id of ['router', 'detector']) {
      // The node's icon is as wide as it is high, in the middle of the node's box.
      const [left, top, width, height] = boxOf(doc, `info.${id}`);
      const size = Math.min(width, height * 0.75);
      const middle = left + width / 2;
      if (y > top && y < top + size) expect(Math.abs(x - middle), id).toBeGreaterThan(size / 2 + half - 12);
    }
  });

  it('lays out one that goes back to where it came from', () => {
    const project = loadProject(write('graph', '{ nodes: [{ id: a, label: Ask, icon: search }, { id: b, label: Answer, icon: check }], connections: [{ from: a, to: b }, { from: b, to: a, label: again }] }', { style: 'transit' }));
    const doc = frames(project)(project.timeline.duration - 0.1);
    expect(attr(doc, 'info.b-a', 'visibility')).toBe('visible');
    expect(boxOf(doc, 'info.b-a')[1]).toBeGreaterThanOrEqual(0);
  });

  it('keeps its lanes, with the icons inside the boxes', () => {
    const project = loadProject(write('graph', '{ nodes: [{ id: a, label: Ask, icon: search, lane: us }, { id: b, label: Answer, icon: check, lane: them }], connections: [{ from: a, to: b }] }', { style: 'plain' }));
    const doc = frames(project)(project.timeline.duration - 0.1);
    for (const [node, lane] of [['a', 'us'], ['b', 'them']] as const) {
      const [inner, outer] = [boxOf(doc, `info.${node}`), boxOf(doc, `info.${lane}`)];
      expect(inner[0]).toBeGreaterThanOrEqual(outer[0]);
      expect(inner[1] + inner[3]).toBeLessThanOrEqual(outer[1] + outer[3]);
    }
  });
});
