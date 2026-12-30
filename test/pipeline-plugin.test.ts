/**
 * The example pipeline Plugin through the frame function: a Pipeline Model drawn as a diagram and a
 * latency bar, observed through the frame function's SVG.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';
import { labelsCrossedByOtherArrows } from './support/labels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-pipeline-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const source = join(import.meta.dirname, 'fixtures/pipeline-plugin');
let counter = 0;

/** A copy of the fixture project, so a test can change its Model. Returns the Script's path. */
function copy(edit: (model: string) => string = (m) => m): string {
  const root = join(work, `p${counter++}`);
  cpSync(source, root, { recursive: true });
  // The copy lives elsewhere: point it at the Plugin by absolute path.
  writeFileSync(join(root, 'etoki.yaml'), `etoki: 1\nplugins:\n  - ${join(import.meta.dirname, '../examples/pipeline-plugin')}\n`);
  const model = join(root, 'models/pipeline.yaml');
  writeFileSync(model, edit(readFileSync(model, 'utf8')));
  return join(root, 'scripts/pipeline.yaml');
}

function frameAt(scriptPath: string, time: number) {
  const project = loadProject(scriptPath);
  return new DOMParser().parseFromString(frameRenderer(project.scene)(time), 'image/svg+xml') as unknown as Document;
}
const el = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`);
const width = (doc: Document, id: string) => Number(el(doc, id)!.getAttribute('data-etoki-box')!.split(' ')[2]);
const STAGES = ['camera', 'router', 'detector', 'tracker', 'anonymizer', 'compositor', 'display'];

describe('the pipeline diagram', () => {
  const doc = frameAt(copy(), 0.1);

  it('shows every stage of the Model with its rate and latency', () => {
    for (const id of STAGES) expect(el(doc, `diagram.${id}`), id).not.toBeNull();
    const detector = el(doc, 'diagram.detector')!.textContent!;
    expect(detector).toContain('Detector');
    expect(detector).toContain('20 fps');
    expect(detector).toContain('14 ms');
  });

  it('badges the stages that run on the GPU, and only those', () => {
    const badged = STAGES.filter((id) => el(doc, `diagram.${id}`)!.textContent!.includes('GPU'));
    expect(badged).toEqual(['detector', 'tracker', 'anonymizer']);
  });

  it('labels connections with their rates', () => {
    expect(el(doc, 'diagram.router-detector')!.textContent).toContain('20 fps');
    expect(el(doc, 'diagram.camera-router')!.textContent).toContain('60 fps');
  });

  it('takes icons and tones, and keeps its badges with them', () => {
    const script = copy((model) => model.replace('id: detector,', 'id: detector, icon: target, tone: 2,'));
    expect(loadProject(script).scene.icons).toHaveProperty('target');
    const drawn = frameAt(script, 0.1);
    expect(STAGES.filter((id) => el(drawn, `diagram.${id}`)!.textContent!.includes('GPU'))).toEqual(['detector', 'tracker', 'anonymizer']);
    expect(el(drawn, 'diagram.detector')!.querySelector('path')).not.toBeNull();
  });

  it('keeps every label clear of the arrows: rates on connections, stage numbers inside their boxes', () => {
    expect(labelsCrossedByOtherArrows(doc)).toEqual([]);
    const stage = el(doc, 'diagram.compositor')!;
    const rect = stage.querySelector('rect')!;
    const numbers = [...stage.querySelectorAll('text')].find((t) => t.textContent!.includes('60 fps'))!;
    expect(Number(numbers.getAttribute('y'))).toBeLessThan(Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')));
  });
});

describe('the latency bar', () => {
  // Longest path: camera 5 + router 1 + detector 14 + compositor 2 + display 1.
  it('states the latency derived from the Model', () => {
    expect(el(frameAt(copy(), 0.1), 'latency')!.textContent).toContain('23 ms');
  });

  it('is empty before `reveal` and has grown fully once its transition is over', () => {
    const script = copy();
    expect(width(frameAt(script, 0.1), 'latency.bar')).toBe(0);
    const start = loadProject(script).timeline.chapters[0]!.beats[0]!.cues[0]!.time;
    const middle = width(frameAt(script, start + 0.5), 'latency.bar');
    const end = width(frameAt(script, start + 1.2), 'latency.bar');
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(end);
    expect(end).toBeGreaterThan(0);
  });
});

describe('changing the Model', () => {
  const extra = (m: string) =>
    m
      .replace('stages:\n', 'stages:\n  - { id: depth, label: Depth, rate: 5, latency: 25, gpu: true }\n')
      .replace('connections:\n', 'connections:\n  - { from: router, to: depth, rate: 5 }\n  - { from: depth, to: compositor, rate: 5 }\n');

  it('re-lays out the diagram with the new stage and changes the derived latency', () => {
    const before = frameAt(copy(), 0.1);
    const after = frameAt(copy(extra), 0.1);
    expect(el(before, 'diagram.depth')).toBeNull();
    expect(el(after, 'diagram.depth')!.textContent).toContain('GPU');
    // The new branch is the slowest: 5 + 1 + 25 + 2 + 1.
    expect(el(after, 'latency')!.textContent).toContain('34 ms');
    expect(el(before, 'diagram.detector')!.getAttribute('data-etoki-box')).not.toBe(el(after, 'diagram.detector')!.getAttribute('data-etoki-box'));
  });
});

it('says that a Pipeline has no Versions to show', () => {
  const script = copy();
  writeFileSync(script, readFileSync(script, 'utf8').replace(/say: (.*)/, 'say: "{diagram show after} So."'));
  expect(() => loadProject(script)).toThrow(/there is no|has Versions to show|no Versions to show/);
});

describe('a Pipeline Model with problems', () => {
  function problems(edit: (m: string) => string): string[] {
    try {
      loadProject(copy(edit));
    } catch (e) {
      return (e as { problems: string[] }).problems;
    }
    return [];
  }

  it('is reported with its file and field', () => {
    expect(problems((m) => m.replace('latency: 14', 'latency: fast'))).toContainEqual(expect.stringMatching(/^models\/pipeline\.yaml: stages\.2\.latency/));
  });

  it('is reported when a connection names a stage that does not exist', () => {
    expect(problems((m) => m.replace('to: display', 'to: nowhere'))).toContainEqual(expect.stringMatching(/^models\/pipeline\.yaml: connections\.7\.to: no stage "nowhere"/));
  });

  it('is reported when its connections form a cycle', () => {
    expect(problems((m) => m.replace('schedule:\n', '  - { from: display, to: camera }\nschedule:\n'))).toContainEqual(expect.stringMatching(/^models\/pipeline\.yaml: connections: .*cycle/));
  });
});

describe('the schedule timeline', () => {
  const scheduleOf = (script: string) => script.replace(/pipeline\.yaml$/, 'schedule.yaml');
  const box = (doc: Document, id: string) => el(doc, id)!.getAttribute('data-etoki-box')!.split(' ').map(Number) as [number, number, number, number];
  const nowX = (doc: Document) => {
    const [x, , w] = box(doc, 'schedule.now');
    return x + w / 2;
  };

  it('starts frame 0 on the detector at 0 ms for the detector latency, and shows unassigned frames as idle', () => {
    const doc = frameAt(scheduleOf(copy()), 0.1);
    const [fx, , fw] = box(doc, 'schedule.frame-0');
    const [dx, , dw] = box(doc, 'schedule.detector-0');
    expect(dx).toBeCloseTo(fx, 3);
    // A frame slot lasts 1000 / 60 ms; the detector takes 14 ms.
    expect(dw / fw).toBeCloseTo(14 / (1000 / 60), 3);
    expect(el(doc, 'schedule.frame-0')!.textContent).not.toContain('idle');
    expect(el(doc, 'schedule.frame-4')!.textContent).toContain('idle');
    expect(el(doc, 'schedule.frame-5')!.textContent).toContain('idle');
    expect(el(doc, 'schedule.overlap-0')).toBeNull();
  });

  it('shows GPU work that overlaps in the warning colour', () => {
    const doc = frameAt(scheduleOf(copy((m) => m.replace('{ model: tracker, offset: 1 }', '{ model: tracker, offset: 0 }'))), 0.1);
    const overlap = el(doc, 'schedule.overlap-0')!;
    expect(overlap.querySelector('rect')!.getAttribute('fill')).toBe('#d1452c');
    // Detector and tracker both start at 0 ms; the tracker's 8 ms are the overlap.
    const [ox, , ow] = box(doc, 'schedule.overlap-0');
    const [, , tw] = box(doc, 'schedule.tracker-0');
    expect(ox).toBeCloseTo(box(doc, 'schedule.frame-0')[0], 3);
    expect(ow).toBeCloseTo(tw, 3);
  });

  it('moves the now line from 0 to 16.7 ms during {schedule play 0ms..16.7ms}', () => {
    const script = scheduleOf(copy());
    const start = loadProject(script).timeline.chapters[0]!.beats[0]!.cues[0]!.time;
    const zero = box(frameAt(script, start), 'schedule.frame-0')[0];
    const one = box(frameAt(script, start), 'schedule.frame-1')[0];
    expect(nowX(frameAt(script, start))).toBeCloseTo(zero, 3);
    // timeScale 60: 16.7 ms of the clock last about a second.
    const middle = nowX(frameAt(script, start + 0.5));
    expect(middle).toBeGreaterThan(zero + 1);
    expect(middle).toBeLessThan(one);
    const end = frameAt(script, start + 1.2);
    expect(nowX(end)).toBeCloseTo(one, 0);
    expect(el(end, 'schedule.now')!.textContent).toContain('16.7 ms');
  });

  it('changes its blocks when a model rate changes in the Model, with the Script untouched', () => {
    const before = frameAt(scheduleOf(copy()), 0.1);
    const after = frameAt(scheduleOf(copy((m) => m.replace('rate: 20, latency: 14', 'rate: 30, latency: 14'))), 0.1);
    expect(['detector-0', 'detector-3'].map((id) => el(before, `schedule.${id}`) !== null)).toEqual([true, true]);
    expect(el(before, 'schedule.detector-2')).toBeNull();
    expect(['detector-0', 'detector-2', 'detector-4'].map((id) => el(after, `schedule.${id}`) !== null)).toEqual([true, true, true]);
  });

  it('is reported when the schedule names a stage that is not on the GPU', () => {
    try {
      loadProject(scheduleOf(copy((m) => m.replace('{ model: tracker, offset: 1 }', '{ model: camera, offset: 1 }'))));
      expect.unreachable();
    } catch (e) {
      expect((e as { problems: string[] }).problems).toContainEqual(expect.stringMatching(/^models\/pipeline\.yaml: schedule\.models\.1\.model: .*GPU/));
    }
  });
});

describe('Director notes', () => {
  it('describe the Model and Components', () => {
    const [plugin] = loadProject(copy()).plugins;
    expect(plugin!.notes).toMatch(/pipeline\/diagram/);
    expect(plugin!.notes).toMatch(/pipeline\/latency-bar/);
    expect(plugin!.notes).toMatch(/gpu/);
  });

  it('describe the work of each frame, its schedules and the Cues that move it', () => {
    const { notes } = loadProject(copy()).plugins[0]!;
    const load = notes.slice(notes.indexOf('## Component `pipeline/frame-load`'));
    for (const said of ['`schedules`', 'together: { detector: 0', '{load show staggered 1.5s}', '{load appear} {load reveal}', '`frame-0`', '`frame-budget`', '`chart`', '`title`', '`tone`', 'load.frame-0']) expect(load).toContain(said);
  });
});
