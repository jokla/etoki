/**
 * Tests for the core `code` Component (#30): real file loading into `Scene.sources`, line
 * selectors & anchor stripping, `etoki check` validation, Cue emphasis/dimming, LCS sliding
 * version transitions, all 9 Styles + unstyled readability, Excalidraw monospace export,
 * `etoki notes`, and the real runnable TypeScript files in `examples/code-walkthrough`.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { diffLines } from '../src/components/code-diff.ts';
import { inferLanguage, tokenizeFile } from '../src/components/code-syntax.ts';
import { MONO_ADVANCE, MONO_FONT } from '../src/display/list.ts';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadProject, readProject, finishProject } from '../src/project/load.ts';
import { directorNotes } from '../src/project/notes.ts';
import { projectFontFaceCss } from '../src/render/fonts.ts';
import { lettersOf } from '../src/styles/font.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { allow as allowBefore } from '../examples/code-walkthrough/src/rate-limit-before.ts';
import { allow as allowAfter } from '../examples/code-walkthrough/src/rate-limit-after.ts';
import { checkHappyPath, checkAtLimit } from '../examples/code-walkthrough/src/rate-limit-test.ts';
import { problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-code-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

const write = (script: string, files: Record<string, string | Uint8Array> = {}, settings = '') =>
  writeProject(join(work, `p${counter++}`), { script, settings, files });

const open = (script: string, files: Record<string, string | Uint8Array> = {}, settings = '') =>
  loadProject(write(script, files, settings));

const exampleScript = join(import.meta.dirname, '../examples/code-walkthrough/scripts/code-walkthrough.yaml');

describe('syntax tokenizer', () => {
  it('round-trips every line identically across supported languages', () => {
    const samples: Record<string, string[]> = {
      ts: [
        'import { foo } from "bar";',
        '/* block',
        ' * comment */ const x: number = 42;',
        'export function add(a: number, b: number) { return a + b; } // tail',
      ],
      python: ['# header', 'def greet(name: str) -> str:', '    return f"hi {name}"  # inline'],
      yaml: ['etoki: 1', '# comment', 'items:', '  - name: "demo"', '    count: 3'],
      json: ['{', '  "ok": true,', '  "count": 12', '}'],
      bash: ['#!/usr/bin/env bash', 'if [ "$x" = "1" ]; then', '  echo "done"', 'fi'],
      rust: ['pub fn main() {', '    let n: usize = 7;', '}'],
      go: ['func main() {', '    msg := "hi"', '}'],
      clike: ['int main() {', '    return 0;', '}'],
      plain: ['plain text line 1', ''],
    };
    for (const [lang, lines] of Object.entries(samples)) {
      const tokenized = tokenizeFile(lines, lang as ReturnType<typeof inferLanguage>);
      expect(tokenized.map((ts) => ts.map((t) => t.text).join(''))).toEqual(lines);
    }
  });

  it('infers language from file extensions', () => {
    expect(inferLanguage('a.ts')).toBe('ts');
    expect(inferLanguage('a.py')).toBe('python');
    expect(inferLanguage('a.yaml')).toBe('yaml');
    expect(inferLanguage('a.json')).toBe('json');
    expect(inferLanguage('a.sh')).toBe('bash');
    expect(inferLanguage('a.rs')).toBe('rust');
    expect(inferLanguage('a.go')).toBe('go');
    expect(inferLanguage('a.cpp')).toBe('clike');
    expect(inferLanguage('a.unknown')).toBe('plain');
    expect(inferLanguage('a.txt', 'python')).toBe('python');
  });

  it('preserves multi-line block comment state across excerpt slices', () => {
    const lines = ['/* start', 'middle line', 'end */ const y = 1;'];
    const tokenized = tokenizeFile(lines, 'ts');
    expect(tokenized[1]).toEqual([{ kind: 'comment', text: 'middle line' }]);
    expect(tokenized[2]![0]).toEqual({ kind: 'comment', text: 'end */' });
  });
});

describe('LCS line diff', () => {
  const wrap = (lines: string[]) => lines.map((text) => ({ text }));

  it('handles empty, identical, insert, delete, and shifted lines deterministically', () => {
    expect(diffLines(wrap([]), wrap(['a', 'b'])).map((e) => e.kind)).toEqual(['add', 'add']);
    expect(diffLines(wrap(['a', 'b']), wrap([])).map((e) => e.kind)).toEqual(['remove', 'remove']);
    expect(diffLines(wrap(['a', 'b']), wrap(['a', 'b'])).every((e) => e.kind === 'stay')).toBe(true);

    const shifted = diffLines(
      wrap(['header', 'const x = 1;', 'return x <= 2;', '}']),
      wrap(['header', 'if (bad) return;', 'const x = 1;', 'return x < 2;', '}']),
    );
    const stays = shifted.filter((e) => e.kind === 'stay');
    expect(stays.map((s) => [s.from.text, s.fromIndex, s.toIndex])).toEqual([
      ['header', 0, 0],
      ['const x = 1;', 1, 2],
      ['}', 3, 4],
    ]);
    expect(shifted.filter((e) => e.kind === 'remove').map((e) => e.from.text)).toEqual(['return x <= 2;']);
    expect(shifted.filter((e) => e.kind === 'add').map((e) => e.to.text)).toEqual(['if (bad) return;', 'return x < 2;']);
  });
});

describe('JetBrains Mono metrics', () => {
  it('matches MONO_ADVANCE across printable ASCII characters', () => {
    const file = join(import.meta.dirname, '../dist/styles/fonts/jetbrains-mono-400.woff2');
    const widths = lettersOf(readFileSync(file), 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 (){}[].,;=+-/*<>!?:_');
    const unique = [...new Set(Object.values(widths))];
    expect(unique).toEqual([MONO_ADVANCE]);
  });
});

describe('source loading, range slicing, and selectors', () => {
  it('loads real files, slices ranges, strips etoki anchors, and highlights named lines', () => {
    const file = [
      'const header = true;',
      '// etoki:start body',
      'function run(n: number) {',
      '  if (n <= 0) return 0; // etoki:guard',
      '  return n * 2;',
      '}',
      '// etoki:end body',
      'const footer = false;',
    ].join('\n');

    const project = open(
      `etoki: 1
title: Selectors
stage:
  - id: snippet
    component: code
    visible: true
    params:
      file: ../src/demo.ts
      range: "@body"
      lines:
        guard: "@guard"
        ret: "return n * 2"
        sig: 3
chapters:
  - id: one
    beats:
      - id: b1
        say: "Highlight the {snippet.guard highlight} guard and {snippet.ret pulse} return."
        hold: 1s
`,
      { 'src/demo.ts': file },
    );

    expect(project.scene.sources).toHaveProperty('../src/demo.ts');
    expect(project.sources.some((p) => p.endsWith('src/demo.ts'))).toBe(true);
    const svg = frameRenderer(project.scene, project.components)(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));
    expect(svg).toContain(`font-family="${MONO_FONT}, monospace"`);
    expect(svg).toContain('xml:space="preserve"');
    expect(svg).toContain('data-etoki-id="snippet.guard"');
    expect(svg).toContain('data-etoki-id="snippet.ret"');
    expect(svg).toContain('data-etoki-id="snippet.sig"');
    // Stripped anchors and excluded lines never appear in rendered SVG.
    expect(svg).not.toContain('etoki:guard');
    expect(svg).not.toContain('etoki:start');
    expect(svg).not.toContain('const header');
    expect(svg).not.toContain('const footer');
    // JetBrains Mono font CSS is embedded when Scene carries sources.
    expect(projectFontFaceCss(project)).toContain(`font-family:${MONO_FONT}`);
  });

  it('supports Python # comment anchors and explicit line ranges', () => {
    const py = ['# sample', 'def check(x):  # etoki:sig', '    if x < 0:', '        return 0', '    return x', ''].join('\n');
    const project = open(
      `etoki: 1
title: Python
stage:
  - id: py
    component: code
    visible: true
    params:
      file: ../app.py
      lines:
        sig: "@sig"
        body: "3..4"
chapters:
  - id: c1
    beats:
      - id: b1
        say: "Look at {py.sig highlight} and {py.body highlight}."
        hold: 1s
`,
      { 'app.py': py },
    );
    const svg = frameRenderer(project.scene, project.components)(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));
    expect(svg).not.toContain('etoki:sig');
    expect(svg).toContain('data-etoki-id="py.sig"');
    expect(svg).toContain('data-etoki-id="py.body"');
  });

  it('dims unnamed context lines when dimming a single named Element and restores on instance dim', () => {
    const src = ['const a = 1;', 'const b = 2;', 'const c = 3;'].join('\n');
    const project = open(
      `etoki: 1
title: Dim
stage:
  - id: c
    component: code
    visible: true
    params:
      file: ../a.ts
      lines:
        mid: "const b = 2"
chapters:
  - id: ch
    beats:
      - id: focus-mid
        say: "Dim context {c.mid dim} {c.mid highlight} around line two."
        hold: 1s
      - id: restore-all
        say: "{c dim} Everything is back to normal."
        hold: 1s
`,
      { 'a.ts': src },
    );
    const render = frameRenderer(project.scene, project.components);
    const [b1, b2] = project.timeline.chapters[0]!.beats;
    const svg1 = render(settledTime(b1!, project.scene.output.fps));
    const svg2 = render(settledTime(b2!, project.scene.output.fps));
    expect(svg1).toContain('opacity="0.3"');
    expect(svg2).not.toContain('opacity="0.3"');
    expect(project.advice).toEqual([]);
  });
});

describe('etoki check errors for code', () => {
  const baseScript = (params: string, say = '"Hi."', hold = '1s') => `etoki: 1
title: Check
stage:
  - id: c
    component: code
    visible: true
    params:
${params}
chapters:
  - id: one
    beats:
      - id: b1
        say: ${say}
        hold: ${hold}
`;

  it('reports a missing source file', () => {
    const probs = problemsOf(write(baseScript('      file: ../missing.ts')));
    expect(probs).toContainEqual(expect.stringMatching(/file "\.\.\/missing\.ts" not found/));
  });

  it('reports missing text match with closest line hint', () => {
    const probs = problemsOf(
      write(baseScript('      file: ../a.ts\n      lines:\n        bad: "return x <= limt"'), { 'a.ts': 'return x <= limit;\n' }),
    );
    expect(probs).toContainEqual(expect.stringMatching(/line matching "return x <= limt" not found.*closest line/));
  });

  it('reports ambiguous text match listing matching line numbers', () => {
    const probs = problemsOf(
      write(baseScript('      file: ../a.ts\n      lines:\n        dup: "return"'), { 'a.ts': 'return 1;\nconst x = 2;\nreturn 3;\n' }),
    );
    expect(probs).toContainEqual(expect.stringMatching(/matches 2 lines \(1, 3\)/));
  });

  it('reports missing anchor and unclosed etoki:start anchor', () => {
    const typo = problemsOf(
      write(baseScript('      file: ../a.ts\n      lines:\n        x: "@hre"'), { 'a.ts': 'const a = 1; // etoki:here\n' }),
    );
    expect(typo).toContainEqual(expect.stringMatching(/anchor "@hre" not found; did you mean "@here"\?/));

    const missing = problemsOf(
      write(baseScript('      file: ../a.ts\n      lines:\n        x: "@nope"'), { 'a.ts': 'const a = 1; // etoki:here\n' }),
    );
    expect(missing).toContainEqual(expect.stringMatching(/anchor "@nope" not found \(anchors: @here\)/));

    const unclosed = problemsOf(
      write(baseScript('      file: ../a.ts'), { 'a.ts': '// etoki:start open\nconst a = 1;\n' }),
    );
    expect(unclosed).toContainEqual(expect.stringMatching(/anchor "etoki:start open" is never closed/));
  });

  it('reports out-of-range line number', () => {
    const probs = problemsOf(
      write(baseScript('      file: ../a.ts\n      lines:\n        far: 99'), { 'a.ts': 'const a = 1;\nconst b = 2;\n' }),
    );
    expect(probs).toContainEqual(expect.stringMatching(/line 99 is out of range/));
  });

  it('reports overlapping named line Elements', () => {
    const probs = problemsOf(
      write(
        baseScript('      file: ../a.ts\n      lines:\n        first: "1..2"\n        second: "2..3"'),
        { 'a.ts': 'a\nb\nc\n' },
      ),
    );
    expect(probs).toContainEqual(expect.stringMatching(/line "first" and line "second" overlap/));
  });

  it('reports unknown version with closest-name suggestion and show running past Beat end', () => {
    const files = { 'v1.ts': 'const a = 1;\n', 'v2.ts': 'const a = 2;\n' };
    const typo = problemsOf(
      write(
        baseScript('      versions:\n        before: { file: ../v1.ts }\n        after: { file: ../v2.ts }', '"{c show aftr}"'),
        files,
      ),
    );
    expect(typo).toContainEqual(expect.stringMatching(/no version "aftr"; did you mean "after"\?/));

    const overrun = problemsOf(
      write(
        baseScript('      versions:\n        before: { file: ../v1.ts }\n        after: { file: ../v2.ts }', '"{c show after 5s}"', '0.5s'),
        files,
      ),
    );
    expect(overrun).toContainEqual(expect.stringMatching(/\{show after\} is still transitioning when the Beat ends/));
  });

  it('reports targeting a line Element that does not exist in the active version', () => {
    const files = { 'v1.ts': 'const a = 1;\n', 'v2.ts': 'const b = 2;\n' };
    const probs = problemsOf(
      write(
        baseScript(
          '      versions:\n        before: { file: ../v1.ts, lines: { old: "const a" } }\n        after: { file: ../v2.ts, lines: { newer: "const b" } }',
          '"{c show after 0.3s} {c.old highlight}"',
          '1s',
        ),
        files,
      ),
    );
    expect(probs).toContainEqual(expect.stringMatching(/line "old" is not in version "after" \(it exists in: before\)/));
  });

  it('reports when an excerpt cannot fit at the 24 px readable minimum', () => {
    const manyLines = Array.from({ length: 40 }, (_, i) => `const line${i} = ${i};`).join('\n');
    const probs = problemsOf(write(baseScript('      file: ../big.ts'), { 'big.ts': manyLines }));
    expect(probs).toContainEqual(expect.stringMatching(/below the 24 px readable minimum/));
  });
});

describe('version transitions', () => {
  it('slides unchanged lines, fades removed/added lines, and settles cleanly with zero ghosts', () => {
    const before = ['export const title = "demo";', 'const kept = 1;', 'return kept <= 2;', '}'].join('\n');
    const after = ['export const title = "demo";', 'if (bad) return 0;', 'const kept = 1;', 'return kept < 2;', '}'].join('\n');
    const project = open(
      `etoki: 1
title: Transition
stage:
  - id: c
    component: code
    visible: true
    params:
      versions:
        before: { file: ../before.ts, lines: { old: "kept <= 2" } }
        after: { file: ../after.ts, lines: { fixed: "kept < 2" } }
chapters:
  - id: ch
    beats:
      - id: swap
        say: "Go {c show after 1s} forward."
        hold: 2s
`,
      { 'before.ts': before, 'after.ts': after },
    );

    const render = frameRenderer(project.scene, project.components);
    const swapCue = project.timeline.chapters[0]!.beats[0]!.cues[0]!;
    const hold = render(swapCue.time + 0.1);
    const early = render(swapCue.time + 0.32);
    const late = render(swapCue.time + 0.72);
    const settled = render(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));

    // Removed line holds at full opacity early so the viewer sees what is leaving.
    const removedOpacity = (svg: string) => {
      const m = /data-etoki-role="code-line-removed"(?:\s+opacity="([\d.]+)")?/.exec(svg);
      return m ? Number(m[1] ?? 1) : 0;
    };
    expect(removedOpacity(hold)).toBe(1);
    expect(removedOpacity(early)).toBeGreaterThan(0);
    expect(removedOpacity(early)).toBeLessThan(1);
    expect(removedOpacity(late)).toBe(0);

    // Mid-transition contains transitional roles.
    expect(early).toContain('data-etoki-role="code-line-stay"');
    expect(early).toContain('data-etoki-role="code-line-removed"');
    expect(late).toContain('data-etoki-role="code-line-added"');
    // Unchanged line "const kept = 1;" actually moves downward between early and late.
    const yAt = (svg: string, needle: string) => {
      for (const m of svg.matchAll(/<text\b[^>]*\by="([\d.]+)"[^>]*>(.*?)<\/text>/g)) {
        if (m[2]!.includes(needle)) return Number(m[1]);
      }
      return NaN;
    };
    expect(yAt(late, 'kept')).toBeGreaterThan(yAt(early, 'kept'));
    // Settled frame has only the active version and zero transitional ghosts.
    expect(settled).not.toContain('code-line-removed');
    expect(settled).not.toContain('code-line-added');
    expect(settled).not.toContain('code-line-stay');
    expect(settled).toContain('data-etoki-id="c.fixed"');
    expect(settled).not.toContain('data-etoki-id="c.old"');
    // Determinism: rendering backward equals forward.
    expect(render(swapCue.time + 0.32)).toBe(early);
  });

  it('uses a 1.2s default duration when show omits an explicit duration', () => {
    const before = 'const a = 1;\n';
    const after = 'const a = 2;\n';
    const project = open(
      `etoki: 1
title: DefaultShow
stage:
  - id: c
    component: code
    visible: true
    params:
      versions:
        before: { file: ../before.ts }
        after: { file: ../after.ts }
chapters:
  - id: ch
    beats:
      - id: swap
        say: "Go {c show after} forward."
        hold: 2s
`,
      { 'before.ts': before, 'after.ts': after },
    );
    const render = frameRenderer(project.scene, project.components);
    const swapCue = project.timeline.chapters[0]!.beats[0]!.cues[0]!;
    expect(render(swapCue.time + 0.8)).toContain('data-etoki-role="code-line-added"');
    expect(render(swapCue.time + 1.25)).not.toContain('data-etoki-role="code-line-added"');
  });
});

describe('examples/code-walkthrough across all 9 Styles and unstyled', () => {
  it('real TypeScript files exhibit the claimed bug, naive passing test, and fix', () => {
    // Buggy version allows limit + 1 (3 hits already used, limit 3 -> returns true).
    expect(allowBefore([10, 20, 30], 40, 100, 3)).toBe(true);
    // Naive happy-path test passes on buggy version!
    expect(checkHappyPath()).toBe(true);
    // Boundary test catches the bug in buggy version.
    expect(checkAtLimit()).toBe(false);
    // Fixed version blocks at limit and handles limit <= 0.
    expect(allowAfter([10, 20], 30, 100, 3)).toBe(true);
    expect(allowAfter([10, 20, 30], 40, 100, 3)).toBe(false);
    expect(allowAfter([], 40, 100, 0)).toBe(false);
  });

  it.each(STYLE_NAMES)('loads with zero problems and zero advice in Style %s', (styleName) => {
    const project = finishProject(readProject(exampleScript, styleName));
    expect(project.advice).toEqual([]);
    const render = frameRenderer(project.scene, project.components);
    const beat = project.timeline.chapters[0]!.beats[0]!;
    const svg = render(settledTime(beat, project.scene.output.fps));
    expect(svg).toContain(`font-family="${MONO_FONT}, monospace"`);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    // Blueprint must NOT uppercase code text.
    if (styleName === 'blueprint') {
      expect(svg).toContain('export');
      expect(svg).not.toContain('EXPORT');
    }
    // Sketch must NOT tilt code text (`turn` / `rotate(`).
    if (styleName === 'sketch') {
      const codeTexts = [...svg.matchAll(/<text[^>]*font-family="etoki-mono[^>]*>/g)].map((m) => m[0]);
      expect(codeTexts.length).toBeGreaterThan(0);
      expect(codeTexts.some((t) => t.includes('rotate('))).toBe(false);
    }
  });

  it('exports code lines as monospace text (fontFamily: 3) in Excalidraw snapshots', () => {
    const project = loadProject(exampleScript);
    const beat = project.timeline.chapters[0]!.beats[0]!;
    const { elements } = JSON.parse(excalidrawSnapshot(project.scene, settledTime(beat, project.scene.output.fps), project.components)) as {
      elements: { type: string; fontFamily?: number; text?: string }[];
    };
    const codeTexts = elements.filter((e) => e.type === 'text' && e.fontFamily === 3);
    expect(codeTexts.length).toBeGreaterThan(5);
    expect(codeTexts.some((e) => e.text?.includes('export function allow'))).toBe(true);
  });

  it('documents code and show in etoki notes', () => {
    const notes = directorNotes(exampleScript);
    expect(notes).toContain('### code');
    expect(notes).toMatch(/Core:.*\bshow\b/);
  });
});
