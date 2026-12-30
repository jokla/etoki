/** Clearing the stage for what comes next (`{all hide}`), through the frame function and as reported problems. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { animationEnds, frameRenderer, layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { soundRuns } from '../src/frame/sound.ts';
import { loadProject } from '../src/project/load.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject } from './support/assembly.ts';
import { pluginFlow } from './support/flow.ts';
import { attr, frames, problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-crossfade-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

/** Two cards side by side, a logo above them, all as given; the Beats are given. */
const cards = (beats: string, settings = '') =>
  writeProject(join(work, String(made++)), {
    settings,
    script: `etoki: 1
title: Crossfade
stage:
  - { id: a, component: callout, visible: true, area: { x: 0, y: 0.3, width: 0.5, height: 0.7 }, params: { text: Before } }
  - { id: b, component: callout, area: { x: 0.5, y: 0.3, width: 0.5, height: 0.7 }, params: { text: After } }
  - { id: logo, component: callout, visible: true, area: { x: 0.3, y: 0, width: 0.4, height: 0.25 }, params: { text: Logo } }
chapters:
  - id: c
    beats:
${beats}
`,
  });
/** One Beat of 4 s with these Cues, each at its offset. */
const beat = (cues: string) => `      - { id: go, duration: 4s, say: "${cues} Off." }`;

/** The opacity of an instance, or of an element as it is drawn inside its instance. */
const opacityIn = (doc: Document, id: string) => Number(doc.querySelector(`[data-etoki-id="${id}"]`)!.getAttribute('opacity') ?? 1);

/** A Script loaded once, asked for opacities at times. */
function seen(path: string) {
  const at = frames(loadProject(path));
  return (time: number, ...ids: string[]) => {
    const doc = at(time);
    return ids.map((id) => opacityIn(doc, id));
  };
}

describe('a crossfade', () => {
  it.each(['{all hide +1s} {b appear +1s}', '{b appear +1s} {all hide +1s}'])('takes away all but what appears on the same word: %s', (cues) => {
    const at = seen(cards(beat(cues)));
    expect(at(0.5, 'a', 'b', 'logo')).toEqual([1, 0, 1]);
    expect(at(1.2, 'a', 'b', 'logo')).toEqual([0.5, 0.5, 0.5]);
    expect(at(1.41, 'a', 'b', 'logo')).toEqual([0, 1, 0]);
  });

  it('is 0.4 s long by default, or as long as it says, and what comes in takes the same time', () => {
    const slow = seen(cards(beat('{all hide 1s +1s} {b appear +1s}')));
    expect(slow(1.5, 'a', 'b')).toEqual([0.5, 0.5]);
    expect(slow(2.01, 'a', 'b')).toEqual([0, 1]);
  });

  it('is a clean cut with 0s', () => {
    const at = seen(cards(beat('{all hide 0s +1s} {b appear +1s}')));
    expect(at(0.999, 'a', 'b', 'logo')).toEqual([1, 0, 1]);
    expect(at(1, 'a', 'b', 'logo')).toEqual([0, 1, 0]);
  });

  it('leaves what comes in its own time, if it has one', () => {
    const at = seen(cards(beat('{all hide +1s} {b appear 1s +1s}')));
    expect(at(1.5, 'a', 'b')).toEqual([0, 0.5]);
  });

  it('does not change what stays, in any frame', () => {
    const at = frames(loadProject(cards(beat('{all hide +1s} {logo appear +1s} {b appear +1s}'))));
    const logo = (time: number) => at(time).querySelector('[data-etoki-id="logo"]')!.outerHTML;
    for (let frame = 25; frame <= 45; frame++) expect(logo(frame / 30), `frame ${frame}`).toBe(logo(0.5));
  });

  it('takes away what is on its way in, and leaves to itself what is on its way out', () => {
    const coming = seen(cards(beat('{b appear +1s} {all hide +1.2s} {logo appear +1.2s}')));
    expect(coming(1.2, 'b')).toEqual([0.5]);
    expect(coming(1.3, 'b')[0]).toBeLessThan(0.5);
    expect(coming(1.61, 'b')).toEqual([0]);
    const going = seen(cards(beat('{a hide 2s +0.5s} {all hide +1s} {logo appear +1s}')));
    expect(going(1.5, 'a')).toEqual([0.5]);
  });

  it('works from one Chapter to the next', () => {
    const path = cards(`      - { id: one, duration: 2s }
  - id: d
    beats:
      - { id: two, duration: 2s, say: "{all hide} {b appear} After." }`);
    const at = seen(path);
    expect(at(1.9, 'a', 'b')).toEqual([1, 0]);
    expect(at(2.2, 'a', 'b')).toEqual([0.5, 0.5]);
    expect(at(2.5, 'a', 'b', 'logo')).toEqual([0, 1, 0]);
  });

  it('can follow another, and hides an instance again only if it has come back', () => {
    const at = seen(cards(beat('{all hide +0.5s} {b appear +0.5s} {all hide +1.5s} {a appear +1.5s}')));
    expect(at(1.7, 'a', 'b', 'logo')).toEqual([0.5, 0.5, 0]);
    expect(at(3, 'a', 'b', 'logo')).toEqual([1, 0, 0]);
  });

  it('is over before the Beat settles, without the time a Style takes for things to arrive', () => {
    const ends = (cues: string) => animationEnds(loadProject(cards(beat(cues), 'theme: { style: sketch }')).scene).get('go');
    expect(ends('{b appear +1s}')).toBeCloseTo(2.5, 6);
    expect(ends('{all hide +1s} {b appear +1s}')).toBeCloseTo(1.4, 6);
    expect(ends('{all hide 1s +1s} {logo appear +1s}')).toBeCloseTo(2, 6);
  });

  it('gives the same frames whatever order they are asked for in', () => {
    const path = cards(beat('{all hide +1s} {b appear +1s}'), 'theme: { style: sketch }');
    const times = [0.5, 1.1, 1.3, 3];
    const forward = times.map((t) => frameRenderer(loadProject(path).scene)(t));
    const frame = frameRenderer(loadProject(path).scene);
    expect([...times].reverse().map((t) => frame(t)).reverse()).toEqual(forward);
  });
});

/** A card, and a pipeline of pictures with a row of steps under it, which come in its place. */
const pictures = (cues: string, style: string | undefined) =>
  writeProject(join(work, String(made++)), {
    settings: style === undefined ? '' : `theme: { style: ${style} }`,
    script: `etoki: 1
title: Crossfade
stage:
  - { id: before, component: callout, visible: true, params: { text: Before } }
  - id: flow
    component: graph
    area: { x: 0, y: 0, width: 1, height: 0.55 }
    params:
      nodes: [{ id: camera, label: Camera, icon: camera }, { id: store, label: Store, icon: database }]
      connections: [{ from: camera, to: store, label: frames }]
  - id: facts
    component: infographic
    area: { x: 0, y: 0.6, width: 1, height: 0.4 }
    params: { layout: steps, title: Steps, items: [{ id: one, label: One, icon: camera }, { id: two, label: Two, icon: target }] }
chapters:
  - id: c
    beats:
      - { id: go, duration: 4s, say: "${cues} Off." }
`,
  });

describe.each([undefined, ...STYLE_NAMES])('a crossfade in the Style %s', (style) => {
  const at = frames(loadProject(pictures('{all hide +1s} {flow appear +1s} {facts appear +1s}', style)));

  it('has something clearly seen in every frame, and brings in whole what comes', () => {
    const settled = at(3.9);
    for (let frame = 30; frame <= 42; frame++) {
      const doc = at(frame / 30);
      const [before, flow, facts] = ['before', 'flow', 'facts'].map((id) => opacityIn(doc, id)) as [number, number, number];
      expect(Math.max(before, flow), `frame ${frame}`).toBeGreaterThanOrEqual(0.5);
      // All but the whole instance's own fade is as in the settled frame, from the first frame on.
      if (flow === 0) continue;
      for (const id of ['flow', 'facts']) expect(doc.querySelector(`[data-etoki-id="${id}"]`)!.innerHTML, `${id} in frame ${frame}`).toBe(settled.querySelector(`[data-etoki-id="${id}"]`)!.innerHTML);
      expect(facts).toBe(flow);
    }
  });

  it('brings in an element named alone, with its instance', () => {
    const one = frames(loadProject(pictures('{all hide +1s} {flow.camera appear +1s}', style)));
    const inner = (time: number) => one(time).querySelector('[data-etoki-id="flow"]')!.innerHTML;
    expect(opacityIn(one(1.2), 'flow')).toBe(0.5);
    expect(opacityIn(one(1.2), 'before')).toBe(0.5);
    expect(inner(1.2)).toBe(inner(3.9));
    expect(attr(one(3.9), 'flow.store', 'visibility')).toBe('hidden');
  });
});

describe('what a clearing leaves alone', () => {
  it('is the states of elements: an instance comes back as it was', () => {
    const path = pictures('{flow appear} {flow.camera highlight +0.5s} {flow.store hide +0.5s} {all hide +1.5s} {flow appear +2.5s}', undefined);
    const doc = frames(loadProject(path))(3.9);
    expect(attr(doc, 'flow.camera', 'emphasis')).toBe('highlighted');
    expect(attr(doc, 'flow.store', 'visibility')).toBe('hidden');
  });

  it('is how things arrive without it: piece by piece in a Style, as before', () => {
    const at = frames(loadProject(pictures('{before hide} {flow appear +1s}', 'sketch')));
    const inner = (time: number) => at(time).querySelector('[data-etoki-id="flow"]')!.innerHTML;
    expect(inner(1.2)).not.toBe(inner(3.9));
  });
});

describe('a crossfade with pictures', () => {
  const fixture = join(import.meta.dirname, 'fixtures/footage');
  const copy = (name: string, file: string, change: (script: string) => string) => {
    const dir = join(work, name);
    cpSync(fixture, dir, { recursive: true });
    const path = join(dir, 'scripts', file);
    writeFileSync(path, change(readFileSync(path, 'utf8')));
    return path;
  };

  it('fades Footage in and out', () => {
    const script = copy('footage', 'states.yaml', (s) => s.replace('It {clip appear} appears.', '{all hide} {clip appear} It appears.').replace('It {clip hide} hides.', '{all hide} {label appear} Back.'));
    const project = loadProject(script);
    const layers = layerRenderer(project.scene);
    const [, shown, , , , hidden] = project.scene.timeline.chapters[0]!.beats;
    const at = (time: number) => [layers(time).find((l): l is PictureLayer => l.kind === 'picture')?.opacity ?? 0, opacityIn(frames(project)(time), 'label')];
    for (const beat of [shown!, hidden!]) for (const opacity of at(beat.cues[0]!.time + 0.2)) expect(opacity).toBeCloseTo(0.5, 6);
    expect(at(hidden!.end - 0.01)).toEqual([0, 1]);
  });

  it('takes the sound of Footage with it', () => {
    const script = copy('sound', 'sound.yaml', (s) => s.replace('play half} it', 'play half} {all hide 100ms +0.3s} {clip appear +0.7s} it'));
    const [before, after] = soundRuns(loadProject(script).scene);
    expect(before!.duration).toBeGreaterThan(0.35);
    expect(before!.duration).toBeLessThan(0.45);
    expect(after!.from).toBeGreaterThan(0.69);
  });

  it('fades an Assembly', async () => {
    const script = assemblyProject(join(work, 'assembly'), { beats: ['{ id: gone, duration: 2s, say: "{all hide +0.2s} {device appear +1s} Gone and back." }'] });
    const { project } = await loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
    const layers = layerRenderer(project.scene);
    const opacity = (time: number) => layers(time).find((l): l is PictureLayer => l.kind === 'picture')?.opacity ?? 0;
    expect(opacity(0.4)).toBeCloseTo(0.5, 6);
    expect(opacity(0.8)).toBe(0);
    expect(opacity(1.2)).toBeCloseTo(0.5, 6);
  });
});

describe('check and clearing', () => {
  const problems = (cue: string) => problemsOf(cards(beat(`{${cue}}`))).join();

  it('names what `all` can do', () => {
    expect(problems('all dim')).toContain('"all" (the whole stage) only supports "focus" and "hide"');
    expect(problems('all appear')).toContain('only supports "focus" and "hide"');
  });

  it('takes a duration and nothing else, and says how to keep an instance', () => {
    for (const cue of ['all hide except logo', 'all hide 1s 2s']) expect(problems(cue)).toContain('write its appear on the same word, e.g. {logo appear}');
  });

  it('leaves the name to an instance that has it', () => {
    const path = cards(beat('{all hide +1s}'));
    writeFileSync(path, readFileSync(path, 'utf8').replace('id: a,', 'id: all,'));
    expect(seen(path)(3, 'all', 'logo')).toEqual([0, 1]);
  });
});

describe('a flow whose clock runs through a crossfade', () => {
  /** A flow beside a card, on a clock that never stops; only the Cues that come between differ. */
  const flow = (style: string | undefined, cues: string) =>
    writeProject(join(work, String(made++)), {
      settings: `plugins: [${JSON.stringify(pluginFlow)}]${style === undefined ? '' : `\ntheme: { style: ${style} }`}`,
      files: {
        'models/flow.yaml': `type: flow/flow
clock: { unit: hour, length: 12, speed: 2 }
sources: [{ id: changes, every: 1, count: 12 }]
stations: [{ id: review, takes: 2, room: 8, fails: { items: [2] } }]
ends: [{ id: merged }]
connections: [{ from: changes, to: review }, { from: review, to: merged }]
`,
      },
      script: `etoki: 1
title: A flow comes and goes
models: { flow: ../models/flow.yaml }
stage:
  - { id: line, component: flow/line, model: flow, visible: true, area: { height: 0.7 } }
  - { id: card, component: callout, area: { y: 0.7, height: 0.3 }, params: { text: Next } }
chapters:
  - id: c
    beats:
      - { id: go, duration: 9s, say: "{line play end 7s} {item-2 highlight +1.5s} ${cues} Off." }
`,
    });
  /** What is drawn inside an instance, whatever its own opacity. */
  const inside = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`)!.innerHTML;

  it.each([undefined, 'transit', 'aurora'])('fades as one, with every item where it would be anyway: %s', (style) => {
    const path = flow(style, '{all hide 0.8s +2s} {card appear +2s} {all hide 0.8s +4s} {line appear +4s}');
    const [at, alone] = [frames(loadProject(path)), frames(loadProject(flow(style, '')))];
    const cleared = seen(path);
    expect(cleared(2.4, 'line', 'card')).toEqual([0.5, 0.5]);
    expect(cleared(3.5, 'line', 'card')).toEqual([0, 1]);
    expect(cleared(4.4, 'line', 'card')).toEqual([0.5, 0.5]);
    expect(cleared(5, 'line', 'card')).toEqual([1, 0]);
    for (const time of [1.9, 2.2, 2.4, 2.7, 4.1, 4.4, 4.7, 5, 6.5]) expect(inside(at(time), 'line'), String(time)).toBe(inside(alone(time), 'line'));
  });

  it('does not notice a clearing that it stays through', () => {
    const [at, alone] = [frames(loadProject(flow('transit', '{all hide 0.8s +2s} {line appear +2s}'))), frames(loadProject(flow('transit', '')))];
    for (let time = 1.9; time < 3; time += 0.1) expect(at(time).querySelector('[data-etoki-id="line"]')!.outerHTML, String(time)).toBe(alone(time).querySelector('[data-etoki-id="line"]')!.outerHTML);
  });
});
