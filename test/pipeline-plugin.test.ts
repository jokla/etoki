/**
 * The example pipeline Plugin at Seam A: a Pipeline Model drawn as a diagram and a
 * latency bar, observed through the frame function's SVG.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';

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
    expect(problems((m) => m + '  - { from: display, to: camera }\n')).toContainEqual(expect.stringMatching(/^models\/pipeline\.yaml: connections: .*cycle/));
  });
});

describe('Director notes', () => {
  it('describe the Model and Components', () => {
    const [plugin] = loadProject(copy()).plugins;
    expect(plugin!.notes).toMatch(/pipeline\/diagram/);
    expect(plugin!.notes).toMatch(/pipeline\/latency-bar/);
    expect(plugin!.notes).toMatch(/gpu/);
  });
});
