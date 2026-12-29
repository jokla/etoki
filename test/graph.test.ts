/**
 * Through the frame function: the graph diagram Component and the core Cue actions, observed through the
 * frame function's SVG (readable ids and state attributes), never through internals.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject, type Project } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';
import { labelsCrossedByOtherArrows } from './support/labels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-graph-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

/** Write a one-off project (settings, Script, optional Models) and load it. */
function project(script: string, models: Record<string, string> = {}): Project {
  const root = join(work, `p${counter++}`);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'etoki.yaml'), 'etoki: 1\n');
  for (const [file, text] of Object.entries(models)) writeFileSync(join(root, file), text);
  writeFileSync(join(root, 'scripts/test.yaml'), script);
  return loadProject(join(root, 'scripts/test.yaml'));
}

function frames(p: Project) {
  const frame = frameRenderer(p.scene, p.components);
  return (time: number) => new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document;
}

/** Time of the n-th Cue (in Script order) of the Script. */
function cueTime(p: Project, n = 0): number {
  return p.timeline.chapters.flatMap((c) => c.beats).flatMap((b) => b.cues)[n]!.time;
}

const el = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`);
const attr = (doc: Document, id: string, name: string) => el(doc, id)?.getAttribute(`data-etoki-${name}`) ?? null;
const box = (doc: Document, id: string) => attr(doc, id, 'box')!.split(' ').map(Number) as [number, number, number, number];

/** A three-node graph, visible from the start, with narration carrying the given Cues. */
function graphScript(say: string | string[], extra = ''): string {
  const beats = (Array.isArray(say) ? say : [say]).map((s, i) => `      - id: b${i}\n        say: ${JSON.stringify(s)}\n`).join('');
  return `etoki: 1
title: Graph
stage:
  - id: flowchart
    component: graph
    visible: true
    params:
      nodes:
        - { id: camera, label: Camera }
        - { id: router, label: Router }
        - { id: display, label: Display }${extra}
      connections:
        - { from: camera, to: router }
        - { from: router, to: display }
chapters:
  - id: one
    beats:
${beats}`;
}

describe('graph diagram', () => {
  it('draws every node and connection with readable ids, laid out above the caption band', () => {
    const doc = frames(project(graphScript('Nothing happens here.')))(0);
    for (const id of ['camera', 'router', 'display', 'camera-router', 'router-display']) {
      expect(attr(doc, `flowchart.${id}`, 'visibility'), id).toBe('visible');
      const [, y, , h] = box(doc, `flowchart.${id}`);
      expect(y + h).toBeLessThanOrEqual(918);
    }
    expect(el(doc, 'flowchart.camera')!.textContent).toBe('Camera');
    // Left to right by default: the camera comes before the router.
    expect(box(doc, 'flowchart.camera')[0]).toBeLessThan(box(doc, 'flowchart.router')[0]);
  });

  it('draws the graph of the Model the instance names', () => {
    const script = `etoki: 1
title: Model graph
models:
  system: ../system.yaml
stage:
  - id: flowchart
    component: graph
    model: system
    visible: true
chapters:
  - id: one
    beats:
      - id: b0
        say: Nothing happens.
`;
    const doc = frames(project(script, { 'system.yaml': 'nodes:\n  - { id: api }\n  - { id: store }\nconnections:\n  - { from: api, to: store, id: writes }\n' }))(0);
    expect(el(doc, 'flowchart.api')!.textContent).toBe('api');
    expect(attr(doc, 'flowchart.writes', 'visibility')).toBe('visible');
  });

  it('re-lays out when a node is added to the input, keeping every existing id', () => {
    const before = frames(project(graphScript('Nothing happens here.')))(0);
    const after = frames(project(graphScript('Nothing happens here.', '\n        - { id: archive, label: Archive }')))(0);
    for (const id of ['camera', 'router', 'display', 'camera-router', 'router-display']) expect(el(after, `flowchart.${id}`), id).not.toBeNull();
    expect(el(after, 'flowchart.archive')).not.toBeNull();
    expect(box(after, 'flowchart.camera')).not.toEqual(box(before, 'flowchart.camera'));
  });

  it('writes a connection label with its connection, clear of every other arrow', () => {
    const doc = frames(project(graphScript('Nothing happens here.').replace('{ from: camera, to: router }', '{ from: camera, to: router, label: 60 fps }')))(0);
    expect(el(doc, 'flowchart.camera-router')!.textContent).toContain('60 fps');
    expect(el(doc, 'flowchart.router-display')!.textContent).not.toContain('60 fps');
    expect(labelsCrossedByOtherArrows(doc)).toEqual([]);
  });

  it('writes a node note as a second line inside its box', () => {
    const doc = frames(project(graphScript('Nothing happens here.').replace('{ id: router, label: Router }', '{ id: router, label: Router, note: 60 fps · 1 ms }')))(0);
    expect(el(doc, 'flowchart.router')!.textContent).toBe('Router60 fps · 1 ms');
    const [, y, , h] = box(doc, 'flowchart.router');
    const note = [...el(doc, 'flowchart.router')!.querySelectorAll('text')].find((t) => t.textContent === '60 fps · 1 ms')!;
    expect(Number(note.getAttribute('y'))).toBeLessThan(y + h);
  });

  it('reports a Model that is not a graph as a project problem', () => {
    const script = graphScript('Nothing.').replace(/    visible: true\n    params:[\s\S]*?chapters:/, '    model: system\nchapters:').replace('title: Graph', 'title: Graph\nmodels:\n  system: ../system.yaml');
    const load = () => project(script, { 'system.yaml': 'nodes: []\n' });
    expect(load).toThrow(ProjectError);
    expect(load).toThrow(/stage\[0\] \("flowchart"\): Model\.nodes: a graph needs at least one node/);
  });
});

describe('core Cue actions on the graph', () => {
  it('highlight: an element eases from normal to highlighted over 0.4 s and draws in the accent colour', () => {
    const p = project(graphScript('Frames reach the {router highlight} router.'));
    const at = frames(p);
    const t = cueTime(p);
    const before = at(t - 0.01);
    expect(attr(before, 'flowchart.router', 'emphasis')).toBe('normal');
    expect(attr(before, 'flowchart.router', 'highlight')).toBe('0');
    // Halfway through the eased transition the level is exactly one half.
    expect(attr(at(t + 0.2), 'flowchart.router', 'highlight')).toBe('0.5');
    const after = at(t + 0.4);
    expect(attr(after, 'flowchart.router', 'emphasis')).toBe('highlighted');
    expect(attr(after, 'flowchart.router', 'highlight')).toBe('1');
    expect(el(after, 'flowchart.router')!.querySelector('rect')!.getAttribute('stroke')).toBe('#2457d6');
    expect(attr(after, 'flowchart.camera', 'emphasis')).toBe('normal');
  });

  it('dim: everything else in the diagram fades back while the target stays clear, and the state carries into later Beats', () => {
    const p = project(graphScript(['Only the {router dim} router matters.', 'Still true here, until {flowchart dim} now.']));
    const at = frames(p);
    const t = cueTime(p, 0);
    expect(attr(at(t - 0.01), 'flowchart.camera', 'dim')).toBe('0');
    expect(attr(at(t + 0.2), 'flowchart.camera', 'dim')).toBe('0.5');
    const after = at(t + 0.4);
    for (const id of ['camera', 'display', 'camera-router', 'router-display']) {
      expect(attr(after, `flowchart.${id}`, 'emphasis'), id).toBe('dimmed');
      expect(Number(el(after, `flowchart.${id}`)!.getAttribute('opacity')), id).toBeLessThan(0.5);
    }
    expect(attr(after, 'flowchart.router', 'emphasis')).toBe('normal');
    expect(el(after, 'flowchart.router')!.getAttribute('opacity')).toBeNull();
    // The second Beat starts dimmed; dimming the whole diagram brings everything back.
    const second = p.timeline.chapters[0]!.beats[1]!;
    expect(attr(at(second.start + 0.01), 'flowchart.camera', 'emphasis')).toBe('dimmed');
    const restored = at(cueTime(p, 1) + 0.4);
    expect(attr(restored, 'flowchart.camera', 'emphasis')).toBe('normal');
    expect(attr(restored, 'flowchart.camera', 'dim')).toBe('0');
  });

  it('dim after highlight: the highlighted element fades back like the rest', () => {
    const p = project(graphScript('First the {camera highlight} camera, then the {display dim} display.'));
    const after = frames(p)(cueTime(p, 1) + 0.4);
    expect(attr(after, 'flowchart.camera', 'emphasis')).toBe('dimmed');
    expect(attr(after, 'flowchart.camera', 'highlight')).toBe('0');
  });

  it('pulse: a brief emphasis that swells and settles back within its transition', () => {
    const p = project(graphScript('The {router pulse 1s} router blinks.'));
    const at = frames(p);
    const t = cueTime(p);
    expect(attr(at(t - 0.01), 'flowchart.router', 'pulse')).toBeNull();
    const peak = at(t + 0.5);
    expect(attr(peak, 'flowchart.router', 'pulse')).toBe('1');
    const [, , restWidth] = box(at(t - 0.01), 'flowchart.router');
    expect(box(peak, 'flowchart.router')[2]).toBeGreaterThan(restWidth);
    const after = at(t + 1);
    expect(attr(after, 'flowchart.router', 'pulse')).toBeNull();
    expect(box(after, 'flowchart.router')[2]).toBe(restWidth);
    expect(attr(after, 'flowchart.router', 'emphasis')).toBe('normal');
  });

  it('appear and hide: elements of a hidden diagram show one by one and can go again', () => {
    const script = graphScript('First the {camera appear} camera, then {camera hide} gone, and {display appear} display.').replace('    visible: true\n', '');
    const p = project(script);
    const at = frames(p);
    expect(attr(at(cueTime(p, 0) - 0.01), 'flowchart.camera', 'visibility')).toBe('hidden');
    expect(attr(at(cueTime(p, 0) + 0.2), 'flowchart.camera', 'visibility')).toBe('showing');
    expect(attr(at(cueTime(p, 0) + 0.4), 'flowchart.camera', 'visibility')).toBe('visible');
    expect(attr(at(cueTime(p, 0) + 0.4), 'flowchart.router', 'visibility')).toBe('hidden');
    // The diagram itself comes in with its first element, so the camera is really on screen.
    expect(attr(at(cueTime(p, 0) + 0.4), 'flowchart', 'visibility')).toBe('visible');
    expect(attr(at(cueTime(p, 1) + 0.2), 'flowchart.camera', 'visibility')).toBe('hiding');
    expect(attr(at(cueTime(p, 1) + 0.4), 'flowchart.camera', 'visibility')).toBe('hidden');
  });

  it('appear on a hidden diagram as a whole shows it with every element', () => {
    const script = graphScript('Here is {flowchart appear} the whole pipeline.').replace('    visible: true\n', '');
    const p = project(script);
    const at = frames(p);
    expect(attr(at(cueTime(p) - 0.01), 'flowchart.router', 'visibility')).toBe('hidden');
    const settled = at(cueTime(p) + 0.4);
    for (const id of ['flowchart', 'flowchart.camera', 'flowchart.router', 'flowchart.display', 'flowchart.camera-router']) {
      expect(attr(settled, id, 'visibility'), id).toBe('visible');
    }
  });

  it('flow: a token travels along the named connection, at the eased fraction of its path', () => {
    const p = project(graphScript('Frames travel {camera-router flow 1s} onwards.'));
    const at = frames(p);
    const t = cueTime(p);
    const token = (doc: Document) => doc.querySelector('[data-etoki-role="flow-token"]');
    expect(token(at(t - 0.01))).toBeNull();
    const points = el(at(t), 'flowchart.camera-router')!.getAttribute('points')!.split(' ').map((pt) => pt.split(',').map(Number) as [number, number]);
    const [x0, y0] = points[0]!;
    const [x1, y1] = points[points.length - 1]!;
    expect(points.every(([, y]) => y === y0), 'the connection is straight').toBe(true);
    // A quarter of the way through the eased transition the token has covered 1/16 of the path; halfway, half of it.
    for (const [dt, fraction] of [[0.25, 0.0625], [0.5, 0.5]] as const) {
      const doc = at(t + dt);
      expect(attr(doc, 'flowchart.camera-router', 'flow')).toBe(String(fraction));
      expect(Number(token(doc)!.getAttribute('cx'))).toBeCloseTo(x0 + (x1 - x0) * fraction, 3);
      expect(Number(token(doc)!.getAttribute('cy'))).toBeCloseTo(y0 + (y1 - y0) * fraction, 3);
    }
    expect(token(at(t + 1))).toBeNull();
    expect(attr(at(t + 1), 'flowchart.camera-router', 'flow')).toBeNull();
  });

  it('focus: the camera pans and zooms to frame the target, and {all focus} brings it home', () => {
    const p = project(graphScript(['Look at the {router focus} router.', 'Now {all focus} everything.']));
    const at = frames(p);
    const viewBox = (doc: Document) => doc.querySelector('[data-etoki-role="stage"]')!.getAttribute('viewBox')!.split(' ').map(Number);
    const home = [0, 0, 1920, 918];
    const t = cueTime(p, 0);
    expect(viewBox(at(t - 0.01))).toEqual(home);
    const during = viewBox(at(t + 0.2));
    const focused = viewBox(at(t + 0.4));
    const [rx, ry, rw, rh] = box(at(t + 0.4), 'flowchart.router');
    // The view shrinks around the router, keeps the stage's shape, and frames all of it.
    expect(focused[2]!).toBeLessThan(during[2]!);
    expect(during[2]!).toBeLessThan(1920);
    expect(focused[2]! / focused[3]!).toBeCloseTo(1920 / 918, 6);
    expect(focused[0]!).toBeLessThan(rx);
    expect(focused[1]!).toBeLessThan(ry);
    expect(focused[0]! + focused[2]!).toBeGreaterThan(rx + rw);
    expect(focused[1]! + focused[3]!).toBeGreaterThan(ry + rh);
    expect(focused[0]! + focused[2]! / 2).toBeCloseTo(rx + rw / 2, 6);
    // The camera stays on the router into the next Beat, until it is sent home.
    expect(viewBox(at(p.timeline.chapters[0]!.beats[1]!.start + 0.01))).toEqual(focused);
    expect(viewBox(at(cueTime(p, 1) + 0.4))).toEqual(home);
    // The caption band is never part of the camera's view.
    expect(at(t + 0.4).querySelector('[data-etoki-role="stage"] [data-etoki-role="caption-band"]')).toBeNull();
  });

  it('rejects Cues whose target does not support the action, naming what it does support', () => {
    const load = () => project(graphScript(['The {router flow} router, {camera-router pulse} fine,', 'and {all dim} nothing.']));
    expect(load).toThrow(ProjectError);
    expect(load).toThrow(/"flowchart\.router" does not support "flow" \(it supports: appear, hide, highlight, dim, pulse, focus\)/);
    expect(load).toThrow(/"all" \(the whole stage\) only supports "focus"/);
    expect(load).not.toThrow(/camera-router/);
  });
});

describe('graph lanes', () => {
  /** A pipeline in two lanes: capture (camera, router) above processing (detector, compositor). */
  const lanes = (direction = 'right', lanesList = '\n      lanes:\n        - { id: capture, label: Capture }\n        - { id: processing, label: Processing }') => `etoki: 1
title: Lanes
stage:
  - id: flowchart
    component: graph
    visible: true
    params:
      direction: ${direction}${lanesList}
      nodes:
        - { id: camera, lane: capture }
        - { id: router, lane: capture }
        - { id: detector, lane: processing }
        - { id: compositor, lane: processing }
      connections:
        - { from: camera, to: router }
        - { from: router, to: detector }
        - { from: detector, to: compositor }
chapters:
  - id: intro
    beats:
      - id: a
        say: Two lanes.
`;
  const inside = (outer: number[], inner: number[]) =>
    inner[0]! >= outer[0]! - 1e-6 && inner[1]! >= outer[1]! - 1e-6 && inner[0]! + inner[2]! <= outer[0]! + outer[2]! + 1e-6 && inner[1]! + inner[3]! <= outer[1]! + outer[3]! + 1e-6;

  it('draws each lane as a labelled band, in the order given, holding its nodes', () => {
    const doc = frames(project(lanes()))(1);
    const capture = box(doc, 'flowchart.capture');
    const processing = box(doc, 'flowchart.processing');
    expect(el(doc, 'flowchart.capture')!.textContent).toContain('Capture');
    expect(el(doc, 'flowchart.processing')!.textContent).toContain('Processing');
    // Left to right: lanes are rows, the first on top.
    expect(capture[1] + capture[3]).toBeLessThanOrEqual(processing[1]);
    for (const id of ['camera', 'router']) expect(inside(capture, box(doc, `flowchart.${id}`)), id).toBe(true);
    for (const id of ['detector', 'compositor']) expect(inside(processing, box(doc, `flowchart.${id}`)), id).toBe(true);
    // Within a lane, the flow still runs left to right.
    expect(box(doc, 'flowchart.camera')[0]).toBeLessThan(box(doc, 'flowchart.router')[0]);
    expect(box(doc, 'flowchart.detector')[0]).toBeLessThan(box(doc, 'flowchart.compositor')[0]);
  });

  it('makes lanes columns when the graph runs down, and takes lane order from the nodes when no list is given', () => {
    const doc = frames(project(lanes('down', '')))(1);
    const capture = box(doc, 'flowchart.capture');
    const processing = box(doc, 'flowchart.processing');
    expect(capture[0] + capture[2]).toBeLessThanOrEqual(processing[0]);
    expect(inside(capture, box(doc, 'flowchart.router'))).toBe(true);
    expect(box(doc, 'flowchart.camera')[1]).toBeLessThan(box(doc, 'flowchart.router')[1]);
    // Without a list, a lane is labelled with its id.
    expect(el(doc, 'flowchart.capture')!.textContent).toContain('capture');
  });

  it('lets lanes take Cues like other elements', () => {
    const p = project(lanes().replace('say: Two lanes.', 'say: Two {processing highlight} lanes.'));
    expect(attr(frames(p)(2), 'flowchart.processing', 'emphasis')).toBe('highlighted');
  });

  it('rejects a node in a lane that is not in the lanes list', () => {
    expect(() => project(lanes().replace('lane: processing }\n        - { id: compositor', 'lane: elsewhere }\n        - { id: compositor'))).toThrow(/no lane "elsewhere"/);
  });

  it('lays out with dagre as before when no node has a lane', () => {
    const doc = frames(project(graphScript('Plain.')))(1);
    expect(doc.querySelectorAll('[data-etoki-id="flowchart.capture"]').length).toBe(0);
    expect(box(doc, 'flowchart.camera')[0]).toBeLessThan(box(doc, 'flowchart.router')[0]);
  });
});

describe('hide and appear on a whole instance', () => {
  /**
   * The instance comes in through the camera; the router appears and is then hidden by its
   * own Cue; the display never gets a Cue of its own. Then the whole instance is hidden and
   * brought back.
   */
  const script = `etoki: 1
title: Instance
stage:
  - id: flowchart
    component: graph
    area: { height: 0.7 }
    params:
      nodes:
        - { id: camera }
        - { id: router }
        - { id: display }
  - id: note
    component: callout
    visible: true
    area: { y: 0.7, height: 0.3 }
    params: { text: Pipeline }
chapters:
  - id: intro
    beats:
      - id: build
        say: "{camera appear} Camera, {router appear} router, {router hide} gone."
      - id: away
        say: "{flowchart hide} All gone."
      - id: back
        say: "{flowchart appear} Back again."
`;
  const p = project(script);
  const at = frames(p);
  const settled = (beat: number) => at(p.timeline.chapters[0]!.beats[beat]!.end - 0.01);
  const visibility = (doc: Document, id: string) => attr(doc, id, 'visibility');

  it('hide keeps every element in the state it had, so the instance can come back as it was', () => {
    const away = settled(1);
    expect(visibility(away, 'flowchart')).toBe('hidden');
    expect(visibility(away, 'flowchart.camera')).toBe('visible');
    expect(visibility(away, 'flowchart.router')).toBe('hidden');
    expect(visibility(away, 'flowchart.display')).toBe('hidden');
  });

  it('appear shows the instance and every element not hidden by its own Cue; elements that only started hidden appear with it', () => {
    const back = settled(2);
    expect(visibility(back, 'flowchart')).toBe('visible');
    expect(visibility(back, 'flowchart.camera')).toBe('visible');
    expect(visibility(back, 'flowchart.display')).toBe('visible');
    expect(visibility(back, 'flowchart.router')).toBe('hidden');
  });
});
