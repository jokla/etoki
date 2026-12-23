import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadScript, ScriptError } from '../src/script/load.ts';
import { parseDuration, scriptJsonSchema } from '../src/script/schema.ts';

const minimal = `
etoki: 1
title: Minimal
chapters:
  - id: one
    beats:
      - id: hello
        say: Hello there.
`;

function problemsOf(yaml: string): string[] {
  try {
    loadScript(yaml);
  } catch (error) {
    if (error instanceof ScriptError) return error.problems;
    throw error;
  }
  throw new Error('expected the Script to be rejected');
}

describe('loadScript', () => {
  it('fills in defaults', () => {
    const script = loadScript(minimal);
    expect(script.models).toEqual({});
    expect(script.stage).toEqual([]);
    expect(script.timing).toEqual({ wordsPerMinute: 150, hold: '1s' });
  });

  it('loads the month-one example', () => {
    const text = readFileSync(new URL('../examples/frame-scheduling/scripts/frame-scheduling.yaml', import.meta.url), 'utf8');
    expect(loadScript(text).chapters.map((c) => c.id)).toEqual(['pipeline', 'scheduling', 'end-to-end']);
  });

  it('points at the exact field when something is wrong', () => {
    const problems = problemsOf(minimal.replace('id: hello', 'id: Hello'));
    expect(problems).toEqual([expect.stringMatching(/^chapters\.0\.beats\.0\.id: use lowercase/)]);
  });

  it('rejects unknown fields so typos are caught', () => {
    expect(problemsOf(minimal.replace('say:', 'sya:')).join('\n')).toMatch(/sya/);
  });

  it('requires narration or a duration', () => {
    expect(problemsOf(minimal.replace('say: Hello there.', 'hold: 1s')).join('\n')).toMatch(/needs narration/);
  });

  it('rejects duplicate ids across Chapters, Beats and Snapshots', () => {
    const yaml = `${minimal}        snapshot: one\n`;
    expect(problemsOf(yaml).join('\n')).toMatch(/"one" is already used by a Chapter/);
  });

  it('reports YAML syntax errors as Script problems', () => {
    expect(problemsOf('etoki: [1').join('\n')).toMatch(/^YAML syntax/);
  });

  it('loads models as a map and a stage of Component instances', () => {
    const script = loadScript(`etoki: 1
title: Staged
models:
  pipeline: ../models/pipeline.yaml
stage:
  - id: diagram
    component: pipeline/diagram
    model: pipeline
    params: { layout: lanes }
    visible: true
  - id: note
    component: callout
chapters:
  - id: one
    beats:
      - id: hello
        say: Hello there.
`);
    expect(script.models).toEqual({ pipeline: '../models/pipeline.yaml' });
    expect(script.stage[0]).toEqual({ id: 'diagram', component: 'pipeline/diagram', model: 'pipeline', params: { layout: 'lanes' }, visible: true, area: { x: 0, y: 0, width: 1, height: 1 } });
    expect(script.stage[1]).toEqual({ id: 'note', component: 'callout', params: {}, visible: false, area: { x: 0, y: 0, width: 1, height: 1 } });
  });

  it('rejects the old list form of models with a fixable message', () => {
    expect(problemsOf(minimal.replace('chapters:', 'models: [a.yaml]\nchapters:')).join('\n')).toMatch(/^models: .*map/);
  });

  it('rejects unknown fields in models and stage instances', () => {
    const withStage = (body: string) => minimal.replace('chapters:', `${body}\nchapters:`);
    expect(problemsOf(withStage('stage:\n  - id: a\n    component: callout\n    colour: red')).join('\n')).toMatch(/stage\.0: .*colour/);
    expect(problemsOf(withStage('models:\n  Bad Name: x.yaml')).join('\n')).toMatch(/models\.Bad Name: .*lowercase/);
  });

  it('requires a stage Component type to be core or plugin-name/type', () => {
    const yaml = minimal.replace('chapters:', 'stage:\n  - id: a\n    component: Foo/bar/baz\nchapters:');
    expect(problemsOf(yaml).join('\n')).toMatch(/stage\.0\.component: .*plugin-name\/type/);
  });

  it('checks a stage instance model names a declared model', () => {
    const yaml = minimal.replace('chapters:', 'stage:\n  - id: a\n    component: callout\n    model: nope\nchapters:');
    expect(problemsOf(yaml).join('\n')).toMatch(/stage\.0\.model: no model named "nope"/);
  });

  it('checks stage ids are unique together with Chapter, Beat and Snapshot ids', () => {
    const yaml = minimal.replace('chapters:', 'stage:\n  - id: hello\n    component: callout\n  - id: hello\n    component: callout\nchapters:');
    const text = problemsOf(yaml).join('\n');
    expect(text).toMatch(/stage\.0\.id: Stage instance id "hello" is already used by a Beat/);
    expect(text).toMatch(/stage\.1\.id: Stage instance id "hello" is already used by a/);
  });

  it('exports the new fields in the JSON Schema', () => {
    const schema = scriptJsonSchema() as { properties: { models: { type: string }; stage: { items: { properties: object } } } };
    expect(schema.properties.models.type).toBe('object');
    expect(Object.keys(schema.properties.stage.items.properties).sort()).toEqual(['area', 'component', 'id', 'model', 'on', 'params', 'places', 'turn', 'visible']);
  });

  it('exports a JSON Schema for editors and the Director', () => {
    expect(JSON.stringify(scriptJsonSchema())).toContain('"chapters"');
  });
});

describe('parseDuration', () => {
  it.each([
    ['1.5s', 1.5],
    ['300ms', 0.3],
    ['+0.3s', 0.3],
    ['-200ms', -0.2],
  ])('%s is %d seconds', (text, seconds) => {
    expect(parseDuration(text)).toBe(seconds);
  });

  it('rejects other units', () => {
    expect(() => parseDuration('2min')).toThrow(/not a duration/);
  });
});
