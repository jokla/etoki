/**
 * Project check at the loader seam: loadProject must report every Cue and layout problem
 * at once, each with its location and how to fix it. Projects are written to a temp folder.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { afterAll, describe, expect, it } from 'vitest';
import { defineComponent, type ComponentRegistry } from '../src/components/component.ts';
import { coreComponents } from '../src/components/core.ts';
import type { Scene } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';
import { loadScript } from '../src/script/load.ts';
import { resolveStage } from '../src/stage/stage.ts';
import { compileTimeline } from '../src/timing/compile.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-check-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let counter = 0;
/** Write a project holding the given Script and return the problems loading it reports. */
function problemsOf(script: string): string[] {
  const dir = join(work, `p${counter++}`);
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\n');
  writeFileSync(join(dir, 'scripts/s.yaml'), script);
  try {
    loadProject(join(dir, 'scripts/s.yaml'));
  } catch (error) {
    if (error instanceof ProjectError) return error.problems;
    throw error;
  }
  return [];
}

const head = `etoki: 1
title: T
stage:
  - id: note
    component: callout
    params: { text: Hello there }
chapters:
  - id: intro
    beats:
`;

const longText = Array.from({ length: 80 }, () => 'words').join(' ');
const overflowing = (visible: boolean) =>
  `etoki: 1\ntitle: T\nstage:\n  - id: note\n    component: callout\n    visible: ${visible}\n    area: { y: 0.35, height: 0.65 }\n    params: { text: "${longText}" }\nchapters:\n  - id: intro\n    beats:\n      - id: a\n        say: Hello.\n`;

const twoCards = (left: string, right: string) => `etoki: 1
title: T
stage:
  - id: one
    component: callout
    params: { text: One, width: 0.3 }${left}
  - id: two
    component: callout
    params: { text: Two, width: 0.3 }${right}
chapters:
  - id: intro
    beats:
      - id: a
        say: "{one appear} One, {two appear} two."
      - id: b
        say: "{two hide} Just one."
`;

describe('stage areas', () => {
  it('reports two instances on screen together whose areas overlap, once, with how to fix it', () => {
    const areaIssues = problemsOf(twoCards('', '')).filter((p) => p.includes('their areas overlap'));
    expect(areaIssues).toHaveLength(1);
    expect(areaIssues[0]).toContain('beat "a"');
    expect(areaIssues[0]).toContain('"one" and "two" are both on screen and their areas overlap');
    expect(areaIssues[0]).toContain('area');
  });

  it('accepts instances whose areas do not overlap, and areas that only touch', () => {
    expect(problemsOf(twoCards('\n    area: { width: 0.5 }', '\n    area: { x: 0.5, width: 0.5 }'))).toEqual([]);
  });

  it('reports partly overlapping areas', () => {
    expect(problemsOf(twoCards('\n    area: { width: 0.6 }', '\n    area: { x: 0.5, width: 0.5 }'))).toHaveLength(1);
  });

  it('rejects an area that leaves the stage', () => {
    const [problem] = problemsOf(twoCards('\n    area: { x: 0.6, width: 0.6 }', '\n    area: { width: 0.5 }'));
    expect(problem).toContain('stage.0.area');
    expect(problem).toContain('x + width');
  });
});

describe('project check', () => {
  it('finds nothing wrong with a valid project', () => {
    expect(problemsOf(`${head}      - id: a\n        say: A {note appear} callout.\n`)).toEqual([]);
  });

  it('names an unknown Cue target, its Beat, and the ids that exist', () => {
    const [problem, ...rest] = problemsOf(`${head}      - id: a\n        say: A {detector appear} callout.\n`);
    expect(rest).toEqual([]);
    expect(problem).toContain('s.yaml');
    expect(problem).toContain('beat "a"');
    expect(problem).toContain('no element "detector" on the stage (ids: note)');
  });

  it('names an action the target does not support, and lists the supported ones', () => {
    const [problem] = problemsOf(`${head}      - id: a\n        say: A {note pulse} callout.\n`);
    expect(problem).toContain('"note" does not support "pulse" (it supports: appear, hide)');
  });

  it('flags a Cue pushed outside its Beat, and says how to fix it', () => {
    const [problem] = problemsOf(`${head}      - id: a\n        say: A {note appear +9s} callout.\n`);
    expect(problem).toContain('beat "a"');
    expect(problem).toContain('outside the Beat');
    expect(problem).toContain('reduce its offset');
  });

  it('flags visible content that falls into the caption band, and says how to fix it', () => {
    const [problem, ...rest] = problemsOf(overflowing(true));
    expect(rest).toEqual([]);
    expect(problem).toContain('beat "a"');
    expect(problem).toContain('"note" overlaps the caption band');
    expect(problem).toContain('shorten');
  });

  it('does not flag content that is still hidden at the end of the Beat', () => {
    const script = overflowing(false).replace('chapters:', '  - id: ok\n    component: callout\n    visible: true\n    area: { y: 0, height: 0.3 }\n    params: { text: Visible }\nchapters:');
    expect(problemsOf(script)).toEqual([]);
  });

  it('lists every problem in one run, Cue problems next to a Cue pushed outside its Beat', () => {
    const problems = problemsOf(
      `${head}      - id: a\n        say: A {detector appear} callout {note pulse} here {note appear +9s}.\n      - id: b\n        say: Again {gpu hide}.\n`,
    );
    expect(problems.filter((p) => p.includes('no element "detector"'))).toHaveLength(1);
    expect(problems.filter((p) => p.includes('no element "gpu"'))).toHaveLength(1);
    expect(problems.filter((p) => p.includes('does not support "pulse"'))).toHaveLength(1);
    expect(problems.filter((p) => p.includes('outside the Beat'))).toHaveLength(1);
  });
});

describe('ambiguous ids', () => {
  const part = (type: string) =>
    defineComponent({ type, params: z.object({}).strict(), actions: ['appear'], elements: () => [{ id: 'gpu', actions: ['appear'] }], draw: () => ({ kind: 'group', children: [] }) });
  const registry: ComponentRegistry = new Map([...coreComponents, ['left', part('left')], ['right', part('right')]]);

  it('asks for instance.element when a bare id matches two Components', () => {
    const script = loadScript(
      `etoki: 1\ntitle: T\nstage:\n  - { id: one, component: left }\n  - { id: two, component: right }\nchapters:\n  - id: c\n    beats:\n      - id: a\n        say: Look {gpu appear} here and {two.gpu appear} here.\n`,
      'S',
    );
    const scene: Scene = {
      output: { width: 1920, height: 1080, fps: 30, renderer: 'software' },
      theme: {} as Scene['theme'],
      timeline: compileTimeline(script),
      stage: script.stage,
      models: {},
    };
    const result = resolveStage(scene, registry);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toEqual([expect.stringContaining('"gpu" is ambiguous; write one of one.gpu, two.gpu')]);
  });
});
