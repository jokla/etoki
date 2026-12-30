/**
 * The GPU work of each frame, which the example pipeline Plugin simulates and the core `chart` draws:
 * through the frame function, on the Models of the frame-scheduling example.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PipelineModel } from '../examples/pipeline-plugin/src/model.ts';
import { simulateCycle } from '../examples/pipeline-plugin/src/simulate.ts';
import { loadProject } from '../src/project/load.ts';
import { number, parts, values } from './support/chart.ts';
import { frames, problemsOf, writeProject } from './support/project.ts';

const examples = join(import.meta.dirname, '../examples');
const modelFile = (name: string) => readFileSync(join(examples, 'frame-scheduling/models', `${name}.yaml`), 'utf8');
const [collision, staggered] = [modelFile('pipeline-collision'), modelFile('pipeline')];

const work = mkdtempSync(join(tmpdir(), 'etoki-load-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

const BOTH = '{ schedules: { together: { detector: 0, tracker: 0, anonymizer: 0 }, staggered: { detector: 0, tracker: 1, anonymizer: 2 } } }';
const write = (params: string, { say = 'Look at this.', model = staggered }: { say?: string; model?: string } = {}) =>
  writeProject(join(work, `p${counter++}`), {
    settings: `plugins:\n  - ${join(examples, 'pipeline-plugin')}`,
    files: { 'models/pipeline.yaml': model },
    script: `etoki: 1
title: Load
models: { pipeline: ../models/pipeline.yaml }
stage:
  - { id: load, component: pipeline/frame-load, model: pipeline, visible: true, params: ${params} }
chapters:
  - id: one
    beats:
      - { id: only, say: ${JSON.stringify(say)}, hold: 2s }
`,
  });
const load = (params: string, options?: Parameters<typeof write>[1]) => {
  const project = loadProject(write(params, options));
  return { project, at: frames(project), cue: project.timeline.chapters[0]!.beats[0]!.cues[0]?.time ?? 0, end: project.timeline.duration - 0.05 };
};

const FRAMES = [0, 1, 2, 3, 4, 5];
const shown = (doc: Document) => FRAMES.flatMap((i) => values(doc, `frame-${i}`));
/** What the simulator gives for a Model file of the example. */
const simulated = (file: string) => {
  const { type, ...model } = parse(file) as Record<string, unknown>;
  expect(type).toBe('pipeline/pipeline');
  const { frames, work } = simulateCycle(PipelineModel.parse(model));
  return frames.map(({ index }) => `${Math.round(work.filter((w) => w.frame === index).reduce((sum, w) => sum + w.end - w.start, 0))} ms`);
};

describe('the GPU work of each frame', () => {
  it('is what the simulator gives for the two Models of the example, one Version for each schedule', () => {
    const { at, end } = load(BOTH, { say: 'Now {load show staggered} spread it.' });
    expect(shown(at(0))).toEqual(['28 ms', '0 ms', '0 ms', '14 ms', '0 ms', '0 ms']);
    expect(shown(at(end))).toEqual(['14 ms', '8 ms', '6 ms', '14 ms', '0 ms', '0 ms']);
    expect(shown(at(0))).toEqual(simulated(collision));
    expect(shown(at(end))).toEqual(simulated(staggered));
  });

  it('is that of the schedule in the Model where no others are named, and follows the Model', () => {
    expect(shown(load('{}').at(0))).toEqual(simulated(staggered));
    expect(shown(load('{}', { model: collision }).at(0))).toEqual(simulated(collision));
    expect(shown(load('{}', { model: staggered.replace('latency: 14', 'latency: 9.5') }).at(0))).toEqual(['9.5 ms', '8.0 ms', '6.0 ms', '9.5 ms', '0.0 ms', '0.0 ms']);
  });

  it('stands against the time until the next frame, drawn to the same scale', () => {
    const doc = load(BOTH).at(0);
    expect(parts(doc, 'frame-budget', 'limit')).toHaveLength(1);
    expect(doc.querySelector('[data-etoki-id="load.frame-budget"]')!.textContent).toContain('16.7 ms');
    const [bar] = parts(doc, 'frame-0', 'bar');
    const base = number(bar!, 'y') + number(bar!, 'height');
    const level = Number(parts(doc, 'frame-budget', 'limit')[0]!.getAttribute('points')!.split(' ')[0]!.split(',')[1]);
    expect((base - level) / number(bar!, 'height')).toBeCloseTo(16.7 / 28, 2);
  });

  it('moves as any chart: one frame alone, from nothing, and with a trace of the first schedule', () => {
    const { at, end } = load(BOTH, { say: 'Now {frame-0 show staggered} spread it.' });
    expect(shown(at(end))).toEqual(['14 ms', '0 ms', '0 ms', '14 ms', '0 ms', '0 ms']);
    expect(parts(at(end), 'frame-0', 'trace')).toHaveLength(1);
    expect(parts(at(0), 'frame-0', 'trace')).toHaveLength(0);
    const { at: grow, cue } = load(BOTH.replace('schedules', 'title: Load, schedules'), { say: '{load reveal 1s} Look at this.' });
    expect(shown(grow(cue))[0]).toBe('0 ms');
    expect(shown(grow(cue + 1.1))[0]).toBe('28 ms');
  });
});

describe('what is wrong with it', () => {
  const problem = (params: string, options?: Parameters<typeof write>[1]) => {
    const problems = problemsOf(write(params, options));
    expect(problems).toHaveLength(1);
    return problems[0]!;
  };

  it('is said about its Cues, as for any chart', () => {
    expect(problem(BOTH, { say: 'Now {load show stagered} spread it.' })).toMatch(/no Version "stagered"; did you mean "staggered"\? \(Versions: together, staggered\)/);
    expect(problem(BOTH, { say: 'Now {load show staggered 9s} spread it.' })).toMatch(/still moving when the Beat settles/);
  });

  it('is said about schedules that do not fit the Model', () => {
    const typo = problem('{ schedules: { together: { detectr: 0, tracker: 0, anonymizer: 0 } } }');
    expect(typo).toMatch(/schedules\.together: "detectr" is not scheduled in the Model; did you mean "detector"\?/);
    expect(problem('{ schedules: { together: { detector: 0, tracker: 0 } } }')).toMatch(/schedules\.together: say which frame "anonymizer" starts on, e\.g\. anonymizer: 0/);
    expect(problem('{ schedules: { together: { detector: 6, tracker: 0, anonymizer: 0 } } }')).toMatch(/schedules\.together: "detector" starts on frame 6, but the cycle has only frames 0 to 5/);
    const twice = staggered.replace('{ model: tracker, offset: 1 }', '{ model: tracker, offset: 1 }\n    - { model: tracker, offset: 4 }');
    expect(problem(BOTH, { model: twice })).toMatch(/"tracker" is scheduled twice in the Model/);
    expect(problem('{ schedules: {} }')).toMatch(/name at least one schedule/);
  });

  it('is said about a cycle with more frames than can be read as bars', () => {
    expect(problem('{}', { model: staggered.replace('frameRate: 60', 'frameRate: 240') })).toMatch(/the cycle has 24 frames, too many to read as bars \(at most 12\); give the Model a shorter "cycle"/);
  });

  it('is said about a Model that has no schedule', () => {
    expect(problem('{}', { model: staggered.replace(/schedule:[^]*timeScale/, 'timeScale') })).toMatch(/the Model has no "schedule"/);
  });
});
