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
    expect(script.models).toEqual([]);
    expect(script.timing).toEqual({ wordsPerMinute: 150, hold: '1s' });
  });

  it('loads the month-one example', () => {
    const text = readFileSync(new URL('../examples/frame-scheduling/scripts/frame-scheduling.yaml', import.meta.url), 'utf8');
    expect(loadScript(text).chapters.map((c) => c.id)).toEqual(['pipeline', 'schedule', 'latency']);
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
