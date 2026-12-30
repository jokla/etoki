/** Versions of a diagram, moved between by `show` (ADR 0016), through the frame function and as reported problems. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import { captionBand } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { directorNotes } from '../src/project/notes.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { boxOf, frames, overlap, problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-graph-versions-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;
const STYLES = [undefined, ...STYLE_NAMES];

interface Options {
  say?: string[];
  style?: string | undefined;
  more?: string;
  hold?: string;
  settings?: string;
  files?: Record<string, string>;
  component?: string;
  models?: string;
}
const write = (params: string, { say = ['Look at this.'], style, more = 'visible: true,', hold = '3s', settings = '', files = {}, component = 'graph', models = '' }: Options = {}) =>
  writeProject(join(work, `p${counter++}`), {
    settings: `${style === undefined ? '' : `theme: { style: ${style} }\n`}${settings}`,
    files,
    script: `etoki: 1
title: Versions
${models}stage:
  - { id: tree, component: ${component}, ${more} params: ${params} }
chapters:
  - id: one
    beats:
${say.map((text, i) => `      - { id: b${i}, say: ${JSON.stringify(text)}, hold: ${hold} }`).join('\n')}
`,
  });
const load = (params: string, options?: Options) => {
  const project = loadProject(write(params, options));
  const beats = project.timeline.chapters.flatMap((c) => c.beats);
  const cue = (n: number) => beats.flatMap((b) => b.cues)[n]!.time;
  return { project, at: frames(project), cue, settled: beats.map((b) => b.end - 0.02) };
};

/** Two retries on the way to a service, or one limiter; with icons, lanes and a direction as asked. */
const tree = ({ icons = false, lanes = false, direction = 'right', versions = 'before, after' } = {}) => {
  const node = (id: string, icon: string, lane: string, rest: string) => `{ id: ${id}, ${icons ? `icon: ${icon}, ` : ''}${lanes ? `lane: ${lane}, ` : ''}${rest} }`;
  return `{ direction: ${direction}, versions: [${versions}], nodes: [
    ${node('request', 'camera', '{ before: front, after: back }', 'label: Request')},
    ${node('retry-a', 'clock', 'front', 'label: Retry 1, in: before')},
    ${node('retry-b', 'clock', 'back', 'label: Retry 2, in: before')},
    ${node('limiter', 'filter', 'back', 'label: Limiter, in: after')},
    ${node('orders', '{ before: cloud, after: server }', 'front', 'label: Orders, tone: { before: 4, after: 2 }, note: { before: overloaded, after: steady }')},
    ${node('store', 'database', 'front', 'label: Store')}
  ], connections: [
    { from: request, to: retry-a, in: before }, { from: request, to: retry-b, in: before },
    { from: retry-a, to: orders, in: before }, { from: retry-b, to: orders, in: before },
    { from: request, to: limiter, in: after }, { from: limiter, to: orders, in: after },
    { from: orders, to: store, label: { before: 90 a second, after: 30 a second } }
  ] }`.replace(/\n */g, ' ');
};
const ONLY_BEFORE = ['retry-a', 'retry-b', 'request-retry-a', 'request-retry-b', 'retry-a-orders', 'retry-b-orders'];
const ONLY_AFTER = ['limiter', 'request-limiter', 'limiter-orders'];
const STAY = ['request', 'orders', 'store', 'orders-store'];
const CHANGE = ['Now {tree show after} it changes.'];
/** Seconds a `show` takes at a diagram by itself. */
const LENGTH = 1.8;
const STEP = 1 / 30;

const el = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="tree.${id}"]`);
/** How much of an element is seen: 0 when it is not drawn at all. */
const seen = (doc: Document, id: string) => (el(doc, id) === null ? 0 : Number(el(doc, id)!.getAttribute('opacity') ?? 1));
const box = (doc: Document, id: string) => boxOf(doc, `tree.${id}`);
const centre = (doc: Document, id: string) => {
  const [x, y, w, h] = box(doc, id);
  return [x + w / 2, y + h / 2] as const;
};
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
/** The words of an element, with how much of each is seen. */
const words = (doc: Document, id: string) =>
  [...el(doc, id)!.querySelectorAll('text')].map((text) => {
    let opacity = 1;
    for (let node: Element | null = text; node !== null && node !== el(doc, id); node = node.parentElement) opacity *= Number(node.getAttribute('opacity') ?? 1);
    return { said: text.textContent!, opacity, size: Number(text.getAttribute('font-size')) };
  });

const KINDS = [
  ['boxes', tree()],
  ['boxes that run down', tree({ direction: 'down' })],
  ['lanes', tree({ lanes: true })],
  ['lanes that run down, with icons', tree({ lanes: true, icons: true, direction: 'down' })],
  ['emblems', tree({ icons: true })],
  ['emblems that run down', tree({ icons: true, direction: 'down' })],
] as const;

describe.each(KINDS)('a diagram of %s with Versions', (_, params) => {
  it('shows the first, moves to the one a Cue names, and can go back', () => {
    const { at, cue, settled } = load(params, { say: [...CHANGE, 'And {tree show before} back.'] });
    const start = at(cue(0));
    for (const id of [...ONLY_BEFORE, ...STAY]) expect(seen(start, id), id).toBe(1);
    for (const id of ONLY_AFTER) expect(seen(start, id), id).toBe(0);
    const end = at(settled[0]!);
    for (const id of [...ONLY_AFTER, ...STAY]) expect(seen(end, id), id).toBe(1);
    for (const id of ONLY_BEFORE) expect(seen(end, id), id).toBe(0);
    expect(words(end, 'orders').map(({ said }) => said).join(' ')).toMatch(/Orders.*steady/);
    const back = at(settled[1]!);
    for (const id of [...ONLY_BEFORE, ...STAY]) {
      expect(seen(back, id), id).toBe(1);
      expect(box(back, id), id).toEqual(box(start, id));
    }
  });

  describe.each([['there', 0, ONLY_BEFORE, ONLY_AFTER], ['back', 1, ONLY_AFTER, ONLY_BEFORE]] as const)('on the way %s', (_, n, old, fresh) => {
    const moments = () => {
      const { at, cue } = load(params, { say: [...CHANGE, 'And {tree show before} back.'] });
      const start = cue(n);
      return Array.from({ length: Math.round(LENGTH / STEP) + 1 }, (_, i) => at(start + i * STEP));
    };

    it('takes away what is old, then moves what stays, then brings what is new', () => {
      const docs = moments();
      const half = (done: (doc: Document) => boolean) => docs.findIndex(done);
      const gone = half((doc) => old.every((id) => seen(doc, id) < 0.5));
      const come = half((doc) => fresh.every((id) => seen(doc, id) > 0.5));
      const farthest = ['request', 'orders', 'store'].reduce((a, b) => (apart(centre(docs[0]!, a), centre(docs.at(-1)!, a)) > apart(centre(docs[0]!, b), centre(docs.at(-1)!, b)) ? a : b));
      const way = apart(centre(docs[0]!, farthest), centre(docs.at(-1)!, farthest));
      const moved = half((doc) => apart(centre(docs[0]!, farthest), centre(doc, farthest)) > way / 2);
      expect(gone).toBeGreaterThan(0);
      expect(come).toBeGreaterThan(gone);
      // In some of these diagrams nothing has to move.
      if (way < 40) return;
      expect(moved).toBeGreaterThan(gone);
      expect(come).toBeGreaterThan(moved);
    });

    it('never has old and new over each other, nor their words', () => {
      moments().forEach((doc, i) => {
        const most = (ids: readonly string[]) => Math.max(...ids.flatMap((id) => [seen(doc, id), ...(seen(doc, id) === 0 ? [] : words(doc, id).map(({ opacity }) => opacity * seen(doc, id)))]));
        expect(Math.min(most(old), most(fresh)), `frame ${i}`).toBeLessThan(0.1);
      });
    });

    it('never waits: something goes, moves or comes all the time', () => {
      const docs = moments();
      const WINDOW = 6;
      const way = STAY.map((id) => apart(centre(docs[0]!, id), centre(docs.at(-1)!, id)));
      for (let i = 0; i + WINDOW < docs.length; i++) {
        const [a, b] = [docs[i]!, docs[i + WINDOW]!];
        const faded = Math.max(...[...old, ...fresh].map((id) => Math.abs(seen(a, id) - seen(b, id))));
        const moved = Math.max(...STAY.map((id, k) => (way[k]! < 40 ? 0 : apart(centre(a, id), centre(b, id)) / way[k]!)));
        expect(Math.max(faded, moved), `from frame ${i}`).toBeGreaterThan(0.05);
      }
    });

    it('always shows what stays, somewhere between its two places', () => {
      const docs = moments();
      docs.forEach((doc, i) => {
        for (const id of STAY) expect(seen(doc, id), `${id} in frame ${i}`).toBe(1);
        for (const id of ['request', 'orders', 'store']) {
          const [a, m, b] = [docs[0]!, doc, docs.at(-1)!].map((one) => centre(one, id));
          expect(Math.abs(apart(a!, m!) + apart(m!, b!) - apart(a!, b!)), `${id} in frame ${i}`).toBeLessThan(0.5);
        }
      });
    });
  });

  it('takes 1.8 s, or as long as the Cue says', () => {
    const end = (say: string) => {
      const { at, cue } = load(params, { say: [say], hold: '4s' });
      return (after: number) => seen(at(cue(0) + after), 'limiter');
    };
    expect(end(CHANGE[0]!)(1.79)).toBeLessThan(1);
    expect(end(CHANGE[0]!)(LENGTH)).toBe(1);
    expect(end('Now {tree show after 3s} slowly.')(2.9)).toBeLessThan(1);
    expect(end('Now {tree show after 3s} slowly.')(3)).toBe(1);
    expect(end('Now {tree show after 0s} at once.')(0)).toBe(1);
    expect(end('Now {tree show after 0.3s} quickly.')(0.28)).toBeLessThan(1);
    expect(end('Now {tree show after 0.3s} quickly.')(0.3)).toBe(1);
  });

  it('keeps its words one size, and puts the arrows of what stays at their nodes throughout', () => {
    const { at, cue } = load(params, { say: CHANGE });
    const sizes = new Set<number>();
    for (let after = 0; after <= LENGTH; after += 0.05) {
      const doc = at(cue(0) + after);
      for (const { size } of words(doc, 'request')) sizes.add(size);
      const [link, from, to] = ['orders-store', 'orders', 'store'].map((id) => box(doc, id));
      const near = (node: readonly number[]) => Math.max(0, node[0]! - (link![0] + link![2]), link![0] - (node[0]! + node[2]!), node[1]! - (link![1] + link![3]), link![1] - (node[1]! + node[3]!));
      for (const node of [from!, to!]) expect(near(node), `at ${after}`).toBeLessThan(75);
    }
    expect(sizes.size).toBe(1);
  });

  it('writes a changed text in the place of the old one, and never leaves two to be read at once', () => {
    const { at, cue } = load(params, { say: CHANGE });
    const notes = (after: number) => Object.fromEntries(words(at(cue(0) + after), 'orders').filter(({ said }) => /overloaded|steady/i.test(said)).map(({ said, opacity }) => [said.toLowerCase(), opacity]));
    expect(notes(0)).toEqual({ overloaded: 1 });
    expect(notes(LENGTH)).toEqual({ steady: 1 });
    for (let after = 0; after <= LENGTH; after += 0.05) expect(Object.values(notes(after)).filter((opacity) => opacity > 0.5).length).toBeLessThan(2);
  });

  it('draws a moment the same whichever was drawn before it', () => {
    const path = write(params, { say: CHANGE });
    const [one, other] = [loadProject(path), loadProject(path)].map((project) => frameRenderer(project.scene, project.components));
    const start = loadProject(path).timeline.chapters[0]!.beats[0]!.cues[0]!.time;
    const times = [0, 0.1, 0.3, 0.6, 0.9, 1.2, 1.5, LENGTH, 2.4].map((after) => start + after);
    const forwards = times.map((time) => one!(time));
    const backwards = [...times].reverse().map((time) => other!(time)).reverse();
    expect(backwards).toEqual(forwards);
  });
});

describe('the movement in every Style', () => {
  describe.each(STYLES)('%s', (style) => {
    it.each(KINDS)('has no problem or suggestion and no jump: %s', (_, params) => {
      const { project, at, cue, settled } = load(params, { say: [...CHANGE, 'And {tree show before} back.'], style });
      expect(project.advice).toEqual([]);
      for (const time of settled) {
        const doc = at(time);
        const there = [...ONLY_BEFORE, ...ONLY_AFTER, ...STAY].filter((id) => !id.includes('-') || id.startsWith('retry-') && id.length === 7).filter((id) => seen(doc, id) === 1);
        there.forEach((id, i) => {
          expect(box(doc, id)[1] + box(doc, id)[3]).toBeLessThanOrEqual(captionBand(project.scene.output).y);
          there.slice(i + 1).forEach((other) => expect(overlap(box(doc, id), box(doc, other)), `${id} and ${other}`).toBe(false));
        });
      }
      // From frame to frame nothing moves or fades by more than a part of its way.
      for (const n of [0, 1]) {
        let before = at(cue(n) - STEP);
        const travel = STAY.map((id) => apart(centre(before, id), centre(at(cue(n) + LENGTH), id)));
        for (let time = cue(n); time <= cue(n) + LENGTH + 0.1; time += STEP) {
          const doc = at(time);
          STAY.forEach((id, i) => expect(apart(centre(before, id), centre(doc, id)), `${id} at ${time - cue(n)}`).toBeLessThan(6 + travel[i]! * 0.14));
          for (const id of [...ONLY_BEFORE, ...ONLY_AFTER]) expect(Math.abs(seen(before, id) - seen(doc, id)), id).toBeLessThan(0.2);
          before = doc;
        }
      }
    });
  });
});

describe('Cues at a diagram with Versions', () => {
  it('leave out of a Version what a Cue of its own hides', () => {
    const { at, settled } = load(tree(), { say: ['Now {tree show after} {limiter hide} but for one.', 'And {limiter appear} now.'] });
    expect(seen(at(settled[0]!), 'limiter')).toBe(0);
    expect(seen(at(settled[0]!), 'request-limiter')).toBe(1);
    expect(seen(at(settled[1]!), 'limiter')).toBe(1);
  });

  it('build the first Version node by node, then bring what is new with the change', () => {
    const { at, cue, settled } = load(tree(), { more: '', say: ['A {request appear} request, {orders appear} orders, {store appear} a store {orders-store appear}.', ...CHANGE] });
    const start = at(settled[0]!);
    expect(['request', 'orders', 'store', 'orders-store'].map((id) => seen(start, id))).toEqual([1, 1, 1, 1]);
    expect(seen(start, 'retry-a')).toBe(0);
    for (const id of ONLY_AFTER) expect(seen(at(settled[1]!), id), id).toBe(1);
    expect(seen(at(cue(4) + 1.4), 'limiter')).toBeLessThan(0.9);
  });

  it('bring what is new while the diagram is off the stage for a while, but not before it ever was on it', () => {
    const { at, settled } = load(tree(), { more: '', say: ['A {request appear} b {orders appear} c.', 'Gone {tree hide} for {tree show after 0s} now, back {request appear} again.'] });
    expect(['request', 'orders', 'limiter', 'request-limiter'].map((id) => seen(at(settled[1]!), id))).toEqual([1, 1, 1, 1]);
    const first = load(tree(), { more: '', say: ['First {tree show after 0s} so, {request appear} then.'] });
    expect(['request', 'limiter'].map((id) => seen(first.at(first.settled[0]!), id))).toEqual([1, 0]);
  });

  it('keep a diagram that is built in part as it is through a clearing, by an element that is there', () => {
    const { at, cue, settled } = load(tree(), { more: '', say: ['A {request appear} b {orders appear} c.', 'Now {all hide} {request appear} on.'] });
    for (const time of [cue(2) + 0.1, cue(2) + 0.3, settled[1]!]) expect(['request', 'orders', 'store', 'retry-a'].map((id) => seen(at(time), id))).toEqual([1, 1, 0, 0]);
    expect(Number(at(cue(2) + 0.2).querySelector('[data-etoki-id="tree"]')!.getAttribute('opacity') ?? 1)).toBe(1);
  });

  it('point at what is new from the word it comes with, and carry a token along it', () => {
    const { at, cue } = load(tree(), { say: ['Now {tree show after} it {limiter highlight} is {request-limiter flow 1s} fine.'] });
    expect(el(at(cue(1) + 0.6), 'limiter')!.getAttribute('data-etoki-emphasis')).toBe('highlighted');
    expect(at(cue(2) + 0.5).querySelector('[data-etoki-role="flow-token"]')).not.toBeNull();
  });

  it('keep the camera where it looks when that node leaves', () => {
    const { at, cue } = load(tree(), { say: ['See {retry-a focus} this.', 'Now {tree show after} it goes.'] });
    const view = (time: number) => at(time).querySelector('[data-etoki-role="stage"]')!.getAttribute('viewBox');
    expect(view(cue(1) + 0.1)).toBe(view(cue(1) - 0.05));
    expect(view(cue(1) + 1.5)).toBe(view(cue(1) - 0.05));
  });

  it('go through three Versions, in any order', () => {
    const three = `{ versions: [a, b, c], nodes: [{ id: x }, { id: y, in: [b, c] }, { id: z, in: c }], connections: [{ from: x, to: y, in: [b, c] }, { from: y, to: z, in: c }] }`;
    const { at, settled } = load(three, { say: ['To {tree show c} all.', 'To {tree show b} two.', 'To {tree show a} one.'] });
    expect(settled.map((time) => ['x', 'y', 'z', 'x-y', 'y-z'].filter((id) => seen(at(time), id) === 1))).toEqual([['x', 'y', 'z', 'x-y', 'y-z'], ['x', 'y', 'x-y'], ['x']]);
  });

  it.each(['', 'icon: server, ', 'lane: main, '])('go past a Version whose nodes are in neither of the two (%s)', (face) => {
    const past = `{ versions: [a, b, c], nodes: [{ ${face}id: x }, { ${face}id: y, in: b }, { ${face}id: w, in: b }, { ${face}id: z, in: c }], connections: [{ from: x, to: y, in: b }, { from: y, to: w, in: b }, { from: x, to: z, in: c }] }`;
    const { at, cue } = load(past, { say: ['To {tree show c} the last.'] });
    for (const after of [0.2, 0.6, 1, 1.4, 1.9]) expect(['y', 'w', 'x-y', 'y-w'].map((id) => seen(at(cue(0) + after), id))).toEqual([0, 0, 0, 0]);
  });

  it('take one Version away before they bring another that has none of its nodes', () => {
    const swap = '{ versions: [a, b], nodes: [{ id: x, in: a }, { id: y, in: b }] }';
    const { at, cue } = load(swap, { say: ['Now {tree show b} it swaps.'] });
    for (let after = 0; after <= LENGTH; after += STEP) {
      const doc = at(cue(0) + after);
      expect(Math.min(seen(doc, 'x'), seen(doc, 'y')), `at ${after}`).toBeLessThan(0.1);
    }
    expect(seen(at(cue(0) + LENGTH * 0.25), 'x')).toBeCloseTo(0.5, 1);
    expect(seen(at(cue(0) + LENGTH * 0.7), 'y')).toBeGreaterThan(0.4);
  });

  /** The first moment, in seconds after the Cue, at which something holds. */
  const firstly = (params: string, holds: (doc: Document) => boolean) => {
    const { at, cue } = load(params, { say: CHANGE });
    for (let after = 0; after <= LENGTH; after += STEP) if (holds(at(cue(0) + after))) return after;
    return Infinity;
  };

  it.each(['', 'icon: server, ', 'lane: main, '])('bring what is new sooner the less has to move first (%s)', (face) => {
    // One node becomes another in its place, or a long way shorter.
    const chain = (extra: number) => {
      const more = Array.from({ length: extra }, (_, i) => `p${i}`);
      const old = ['a', ...more, 'm', 'z'];
      const link = (ids: string[], version: string) => ids.slice(1).map((id, i) => `{ id: ${version}-${id}, from: ${ids[i]}, to: ${id}, in: ${version} }`).join(', ');
      return `{ versions: [before, after], nodes: [{ ${face}id: a }, ${[...more, 'm'].map((id) => `{ ${face}id: ${id}, in: before }`).join(', ')}, { ${face}id: n, in: after }, { ${face}id: z }], connections: [${link(old, 'before')}, ${link(['a', 'n', 'z'], 'after')}] }`;
    };
    const coming = (params: string) => firstly(params, (doc) => seen(doc, 'n') > 0.1);
    const leaving = (params: string) => firstly(params, (doc) => seen(doc, 'm') < 0.1);
    expect(coming(chain(0))).toBeLessThan(coming(chain(3)) - 0.1);
    for (const extra of [0, 3]) expect(coming(chain(extra))).toBeGreaterThanOrEqual(leaving(chain(extra)));
  });

  it('start at once when nothing leaves, and do not linger when nothing is new', () => {
    const nodes = '{ versions: [before, after], nodes: [{ id: a }, { id: b, in: VERSION }], connections: [{ from: a, to: b, in: VERSION }] }';
    const [adds, removes] = ['after', 'before'].map((version) => nodes.replaceAll('VERSION', version)) as [string, string];
    const start = load(adds, { say: CHANGE });
    const [from, soon] = [0, 0.4].map((after) => centre(start.at(start.cue(0) + after), 'a'));
    expect(apart(from!, soon!)).toBeGreaterThan(10);
    const end = load(removes, { say: CHANGE });
    const [late, there] = [LENGTH - 0.4, LENGTH].map((after) => centre(end.at(end.cue(0) + after), 'a'));
    expect(apart(late!, there!)).toBeGreaterThan(10);
    // With nothing to move or take away either, what is new does not keep one waiting.
    const beside = '{ versions: [before, after], nodes: [{ id: a }, { id: b }, { id: c }], connections: [{ from: a, to: b }, { from: b, to: c }, { id: again, from: a, to: b, in: after }] }';
    const still = load(beside, { say: CHANGE });
    for (const id of ['a', 'b', 'c']) expect(apart(centre(still.at(still.cue(0)), id), centre(still.at(still.cue(0) + LENGTH), id)), id).toBeLessThan(1);
    expect(firstly(beside, (doc) => seen(doc, 'again') > 0.05)).toBeLessThan(0.35);
  });

  it('do not let an emblem that stays arrive again', () => {
    const { at, cue } = load(tree({ icons: true }), { say: CHANGE, style: 'diorama' });
    for (let after = 0; after < LENGTH; after += 0.1) expect(seen(at(cue(0) + after), 'request')).toBe(1);
    const inner = (time: number) => el(at(time), 'store')!.querySelectorAll('path').length;
    expect(inner(cue(0) + 0.6)).toBe(inner(cue(0)));
  });
});

describe('nothing jumps', () => {
  /** The largest step from frame to frame: how far an element moves, and how much of it comes or goes. */
  const steps = (doc: (time: number) => Document, from: number, to: number, ids: readonly string[]) => {
    let [far, faded] = [0, 0];
    let before = doc(from);
    for (let time = from + STEP; time <= to; time += STEP) {
      const now = doc(time);
      for (const id of ids) {
        far = Math.max(far, apart(centre(before, id), centre(now, id)));
        faded = Math.max(faded, Math.abs(seen(before, id) - seen(now, id)));
      }
      before = now;
    }
    return { far, faded };
  };
  const view = (doc: Document) => doc.querySelector('[data-etoki-role="stage"]')!.getAttribute('viewBox')!.split(' ').map(Number);
  const cameraSteps = (at: (time: number) => Document, from: number, to: number) => {
    let most = 0;
    let before = view(at(from));
    for (let time = from + STEP; time <= to; time += STEP) {
      const now = view(at(time));
      most = Math.max(most, ...now.map((n, i) => Math.abs(n - before[i]!)));
      before = now;
    }
    return most;
  };

  it('when the diagram appears on the word that changes it', () => {
    const { at, cue } = load(tree(), { more: '', say: ['Now {tree appear} {tree show after} there.'] });
    const { far, faded } = steps(at, cue(0) - 0.1, cue(0) + LENGTH + 0.1, ['request', 'store', 'limiter']);
    expect(far).toBeLessThan(30);
    // An appearing takes 0.4 s, so it goes faster.
    expect(faded).toBeLessThan(0.25);
  });

  it('when what stays is hidden half way', () => {
    const { at, cue } = load(tree(), { say: ['Now {tree show after 2s} {request hide +0.5s} {orders hide +0.5s} {store hide +0.5s} there.'] });
    expect(steps(at, cue(0) - 0.1, cue(0) + 2.1, ['retry-a', 'limiter']).faded).toBeLessThan(0.2);
  });

  it.each([['boxes', tree()], ['emblems', tree({ icons: true })], ['lanes', tree({ lanes: true })]])('for a camera on a connection that leaves, in %s', (_, params) => {
    const { at, cue } = load(params, { say: ['See {retry-a-orders focus} this.', 'Now {tree show after} it goes.'] });
    expect(cameraSteps(at, cue(1) - 0.1, cue(1) + LENGTH + 0.1)).toBeLessThan(25);
  });

  it.each(['icon: server, ', '', 'lane: main, '])('for a camera on a connection that takes another way (%s)', (face) => {
    const turned = `{ versions: [a, b], nodes: [{ ${face}id: x }, { ${face}id: y }, { ${face}id: m, in: b }], connections: [{ from: x, to: y }, { from: y, to: m, in: b }, { from: m, to: x, in: b }] }`;
    const { at, cue } = load(turned, { say: ['See {x-y focus} this.', 'Now {tree show b} it turns.'] });
    expect(cameraSteps(at, cue(1) - 0.1, cue(1) + LENGTH + 0.1)).toBeLessThan(120);
  });
});

it('draws a connection between lanes anew where it runs another way, at right angles throughout', () => {
  const turned = '{ versions: [before, after], nodes: [{ id: a, lane: one }, { id: b, lane: two }, { id: m, lane: one, in: after }], connections: [{ from: a, to: b }, { from: b, to: m, in: after }, { from: m, to: a, in: after }] }';
  const { at, cue } = load(turned, { say: CHANGE });
  for (let after = 0.1; after < LENGTH; after += 0.1) {
    for (const line of [...el(at(cue(0) + after), 'a-b')!.querySelectorAll('path, polyline')].map((shape) => (shape.getAttribute('d') ?? shape.getAttribute('points'))!)) {
      const points = [...line.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const);
      if (points.length < 4) continue;
      points.slice(1).forEach(([x, y], i) => expect(Math.min(Math.abs(x - points[i]![0]), Math.abs(y - points[i]![1])), `${line} at ${after}`).toBeLessThan(0.6));
    }
  }
});

describe('where Versions come from', () => {
  const plain = `versions: [before, after]\nnodes: [{ id: a }, { id: b, in: after }]\nconnections: [{ from: a, to: b, in: after }]\n`;

  it('a Model', () => {
    const { at, settled } = load('{}', { say: CHANGE, models: 'models: { two: ../models/two.yaml }\n', more: 'model: two, visible: true,', files: { 'models/two.yaml': plain } });
    expect(seen(at(0), 'b')).toBe(0);
    expect(seen(at(settled[0]!), 'b')).toBe(1);
  });

  it('a Plugin that draws with the core graph and hands its hooks on', () => {
    const plugin = `import { defineComponent, definePlugin, graph, GRAPH_ACTIONS, z } from 'etoki';
const params = { direction: 'right', versions: ['before', 'after'], nodes: [{ id: 'a' }, { id: 'b', in: 'after' }], connections: [{ from: 'a', to: 'b', in: 'after' }] };
const own = (context) => ({ ...context, params });
const map = defineComponent({
  type: 'map',
  params: z.object({}),
  actions: GRAPH_ACTIONS.instance,
  elements: (given) => graph.elements(own(given)),
  checkCue: (cue) => graph.checkCue(own(cue)),
  cueLength: (cue) => graph.cueLength(own(cue)),
  brings: (cue) => graph.brings(own(cue)),
  check: (given) => graph.check(own(given)),
  draw: (context) => graph.draw(own(context)),
});
export default definePlugin({ name: 'maps', components: [map] });
`;
    const options = { settings: 'plugins: [./plugins/maps]', component: 'maps/map', files: { 'plugins/maps/package.json': '{ "name": "maps", "etoki": {} }', 'plugins/maps/plugin.ts': plugin, 'plugins/maps/DIRECTOR.md': '# maps\n' } };
    const { at, cue, settled } = load('{}', { say: CHANGE, ...options });
    expect(seen(at(cue(0) + 1.4), 'b')).toBeGreaterThan(0);
    expect(seen(at(cue(0) + LENGTH - 0.05), 'b')).toBeLessThan(1);
    expect(seen(at(settled[0]!), 'b')).toBe(1);
    expect(problemsOf(write('{}', { say: ['Now {tree show aftr}.'], ...options })).join()).toMatch(/did you mean "after"/);
  });
});

it.each([tree(), tree({ icons: true }), tree({ lanes: true })])('exports the Version shown to Excalidraw, as shapes that can be edited', (params) => {
  const { project, settled } = load(params, { say: CHANGE });
  const { elements } = JSON.parse(excalidrawSnapshot(project.scene, settled[0]!)) as { elements: { id: string; type: string; text?: string }[] };
  const said = elements.filter(({ type }) => type === 'text').map(({ text }) => text).join(' ');
  expect(said).toMatch(/Limiter/);
  expect(said).toMatch(/steady/);
  expect(said).not.toMatch(/Retry|overloaded/);
  expect(elements.filter(({ type }) => type === 'arrow')).toHaveLength(3);
});

describe('etoki check', () => {
  const nodes = '{ id: a }, { id: b, in: after }';
  const graph = (more: string) => `{ versions: [before, after], ${more} }`;
  const OK = graph(`nodes: [${nodes}]`);
  it.each<[string, string, string[], RegExp]>([
    ['an unknown Version in a Cue', OK, ['Now {tree show aftr}.'], /there is no Version "aftr"; did you mean "after"\? \(Versions: before, after\)/],
    ['an unknown Version in "in"', graph('nodes: [{ id: a }, { id: b, in: aftr }]'), ['x'], /there is no Version "aftr"; did you mean "after"\?/],
    ['an unknown Version in a map', graph('nodes: [{ id: a, label: { before: A, aftr: B } }]'), ['x'], /there is no Version "aftr"; did you mean "after"\?/],
    ['a map that lacks one', graph('nodes: [{ id: a, tone: { before: 2 } }]'), ['x'], /the tone of "a" has no value for the Version "after"/],
    ['a map without a list of Versions', '{ nodes: [{ id: a, label: { one: A, two: B } }] }', ['x'], /list the names of the graph's Versions first.*versions: \[one, two\]/],
    ['"in" without a list of Versions', '{ nodes: [{ id: a }, { id: b, in: after }] }', ['x'], /list the names of the graph's Versions first/],
    ['a connection whose node is not there', graph(`nodes: [${nodes}], connections: [{ from: a, to: b }]`), ['x'], /connection "a-b" is in the Version "before", but its node "b" is not; give the connection in: after/],
    ['a Version without nodes', graph('nodes: [{ id: a, in: before }]'), ['x'], /no node is in the Version "after"/],
    ['two Versions that are the same', graph('nodes: [{ id: a }]'), ['x'], /the Versions "before" and "after" are the same/],
    ['only one Version', '{ versions: [only], nodes: [{ id: a }] }', ['x'], /name at least two Versions/],
    ['a node written twice', graph('nodes: [{ id: a, in: before }, { id: a, in: after }]'), ['x'], /node id "a" is used twice; write a node once/],
    ['show on a graph without Versions', '{ nodes: [{ id: a }] }', ['Now {tree show after}.'], /no Versions to show|has Versions to show/],
    ['show on a node', OK, ['Now {a show after}.'], /show/],
    ['a Cue at a node of another Version', graph(`nodes: [${nodes}]`), ['See {b highlight} it.'], /"b", which is not in the Version "before" shown then \(only in after\).*\{tree show after\}/],
    ['a show that cuts another short', OK, ['Now {tree show after} and {tree show before} back.'], /starts before \{tree show after\} has ended/],
  ])('finds %s', (_, params, say, message) => {
    const problems = problemsOf(write(params, { say }));
    expect(problems.join('\n')).toMatch(message);
    expect(problems).toHaveLength(1);
  });

  it('suggests to end a dim whose clear element leaves', () => {
    const { project } = load(tree(), { say: ['Look {retry-a dim} here.', ...CHANGE] });
    expect(project.advice.join()).toMatch(/after \{tree show after\} everything shown is still dimmed.*put \{tree dim\} before it/);
    expect(load(tree(), { say: ['Look {retry-a dim} here.', 'So {tree dim} now {tree show after} it changes.'] }).project.advice).toEqual([]);
  });

  it('finds a show that is still moving when its Beat settles', () => {
    expect(problemsOf(write(OK, { say: ['Now {tree show after 5s}.'], hold: '0.5s' })).join('\n')).toMatch(/\{tree show after 5s\} is still moving when the Beat settles/);
  });
});

it('etoki notes tells the Director how a diagram changes', () => {
  const notes = directorNotes(write(tree()));
  expect(notes).toContain('versions: [before, after]');
  expect(notes).toMatch(/`\{<instance> show after\}` goes to another Version/);
});
