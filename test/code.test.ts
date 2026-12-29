/**
 * Tests for the core `code` Component (#30): real file loading into `Scene.sources`, excerpt
 * pruning, line selectors & anchor stripping, tab expansion, control-char sanitizing, syntax
 * tokenizer edge cases, `etoki check` validation, Cue emphasis/dimming/tie-breaks, 3-phase LCS
 * sliding transitions preserving Element state, all 9 Styles + unstyled readability, Excalidraw
 * monospace export (no container collapse), `etoki notes`, and the real runnable TypeScript
 * files in `examples/code-walkthrough`.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { diffLines } from '../src/components/code-diff.ts';
import { inferLanguage, tokenizeFile } from '../src/components/code-syntax.ts';
import { MONO_ADVANCE, MONO_FONT, escape } from '../src/display/list.ts';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { buildPresentation } from '../src/presentation/html.ts';
import { loadProject, readProject, finishProject } from '../src/project/load.ts';
import { directorNotes } from '../src/project/notes.ts';
import { ProjectError } from '../src/project/problems.ts';
import { projectFontFaceCss } from '../src/render/fonts.ts';
import { lettersOf } from '../src/styles/font.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { allow as allowBefore } from '../examples/code-walkthrough/src/rate-limit-before.ts';
import { allow as allowAfter } from '../examples/code-walkthrough/src/rate-limit-after.ts';
import { checkHappyPath as checkHappyBefore } from '../examples/code-walkthrough/src/rate-limit-test-before.ts';
import { checkHappyPath as checkHappyAfter, checkAtLimit as checkAtLimitAfter } from '../examples/code-walkthrough/src/rate-limit-test-after.ts';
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

  it('preserves multi-line block comment, Python docstring, and JS template literal state', () => {
    const tsComment = tokenizeFile(['/* start', 'middle line', 'end */ const y = 1;'], 'ts');
    expect(tsComment[1]).toEqual([{ kind: 'comment', text: 'middle line' }]);
    expect(tsComment[2]![0]).toEqual({ kind: 'comment', text: 'end */' });

    const pyDoc = tokenizeFile(['"""start', 'return for while', 'end""" x = 1'], 'python');
    expect(pyDoc[1]).toEqual([{ kind: 'string', text: 'return for while' }]);
    expect(pyDoc[2]![0]).toEqual({ kind: 'string', text: 'end"""' });

    const jsTpl = tokenizeFile(['const s = `hello', 'return for if', 'world`;'], 'ts');
    expect(jsTpl[1]).toEqual([{ kind: 'string', text: 'return for if' }]);
    expect(jsTpl[2]![0]).toEqual({ kind: 'string', text: 'world`' });
  });

  it('handles Rust lifetimes, Bash $# expansions, and JSX apostrophes', () => {
    const rust = tokenizeFile(["fn first<'a>(x: &'a str) -> char { 'z' }"], 'rust')[0]!;
    expect(rust.filter((t) => t.kind === 'type').map((t) => t.text)).toContain("'a");
    expect(rust.filter((t) => t.kind === 'string').map((t) => t.text)).toEqual(["'z'"]);

    const bash = tokenizeFile(['if [ $# -lt 2 ]; then echo ${path##*/}; fi # comment'], 'bash')[0]!;
    expect(bash.filter((t) => t.kind === 'comment').map((t) => t.text)).toEqual(['# comment']);
    expect(bash.some((t) => t.text.includes('##'))).toBe(true);

    const jsx = tokenizeFile(["<p>Don't stop</p>"], 'ts')[0]!;
    expect(jsx.some((t) => t.kind === 'string')).toBe(false);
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

describe('JetBrains Mono metrics and XML escaping', () => {
  it('matches MONO_ADVANCE across printable ASCII characters', () => {
    const file = join(import.meta.dirname, '../dist/styles/fonts/jetbrains-mono-400.woff2');
    const widths = lettersOf(readFileSync(file), 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 (){}[].,;=+-/*<>!?:_');
    const unique = [...new Set(Object.values(widths))];
    expect(unique).toEqual([MONO_ADVANCE]);
  });

  it('uses a font family name that cannot collide with fonts/mono.woff2', () => {
    const font = readFileSync(join(import.meta.dirname, '../dist/styles/fonts/inter-400.woff2'));
    const project = open(
      `etoki: 1
title: NoFontCollision
stage:
  - id: note
    component: callout
    area: { x: 0, y: 0, width: 0.45, height: 1 }
    visible: true
    params: { text: "Hello world" }
  - id: snippet
    component: code
    area: { x: 0.5, y: 0, width: 0.5, height: 1 }
    visible: true
    params: { file: ../a.ts }
chapters:
  - id: ch
    beats:
      - id: b1
        say: "Hi."
        hold: 1s
`,
      { 'fonts/mono.woff2': font, 'a.ts': 'const x = 1;\n' },
      'theme: { font: fonts/mono.woff2 }',
    );
    const css = projectFontFaceCss(project);
    expect(MONO_FONT).not.toBe('etoki-mono');
    expect(css).toContain('font-family:"etoki-mono"');
    expect(css).toContain(`font-family:${MONO_FONT}`);
  });

  it('strips XML-forbidden control characters such as form-feed and ESC', () => {
    expect(escape('a\fb\x1bc\x00d')).toBe('abcd');
    const project = open(
      `etoki: 1
title: ControlChars
stage:
  - id: py
    component: code
    visible: true
    params: { file: ../legacy.py }
chapters:
  - id: ch
    beats:
      - id: b1
        say: "Legacy."
        hold: 1s
`,
      { 'legacy.py': 'x = 1\n\f\n\x1b[31my = 2\n' },
    );
    const svg = frameRenderer(project.scene, project.components)(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));
    expect(svg).not.toMatch(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/);
  });
});

describe('source loading, excerpt pruning, range slicing, and selectors', () => {
  it('loads real files, slices ranges, strips etoki anchors, prunes private lines from Scene/HTML, and preserves line numbers + block comments', () => {
    const file = [
      '/* SECRET_TOP',
      'still secret',
      '// etoki:start body',
      'function run(n: number) {',
      '  if (n <= 0) return 0; // etoki:guard',
      '  return n * 2;',
      '}',
      '// etoki:end body',
      'const SECRET_BOTTOM = "do-not-ship";',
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
        sig: 4
chapters:
  - id: one
    beats:
      - id: b1
        say: "Highlight the {snippet.guard highlight} guard and {snippet.ret pulse} return."
        hold: 1s
`,
      { 'src/demo.ts': file },
    );

    const prunedSource = project.scene.sources!['../src/demo.ts']!;
    expect(prunedSource).not.toContain('SECRET_TOP');
    expect(prunedSource).not.toContain('SECRET_BOTTOM');
    expect(prunedSource).not.toContain('still secret');
    const html = buildPresentation({ scene: project.scene, pageScript: '', fontFaceCss: '' });
    expect(html).not.toContain('SECRET_TOP');
    expect(html).not.toContain('SECRET_BOTTOM');

    const svg = frameRenderer(project.scene, project.components)(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));
    expect(svg).toContain(`font-family="${MONO_FONT}, monospace"`);
    expect(svg).toContain('xml:space="preserve"');
    expect(svg).toContain('font-variant-ligatures:none');
    expect(svg).toContain('data-etoki-id="snippet.guard"');
    expect(svg).toContain('data-etoki-id="snippet.ret"');
    expect(svg).toContain('data-etoki-id="snippet.sig"');
    expect(svg).not.toContain('etoki:guard');
    expect(svg).not.toContain('etoki:start');
    // Line number 4 is preserved even though lines 1..2 were pruned.
    expect(svg).toContain('>4</text>');
  });

  it('keeps minimal multi-line opener when range starts inside a block comment without leaking excluded text', () => {
    const file = ['/* PRIVATE_HEADER', 'inside comment', 'end comment */', 'const shown = 1;'].join('\n');
    const project = open(
      `etoki: 1
title: BlockCommentSlice
stage:
  - id: s
    component: code
    visible: true
    params:
      file: ../a.ts
      range: "2..4"
chapters:
  - id: c1
    beats:
      - id: b1
        say: "Hi."
        hold: 1s
`,
      { 'a.ts': file },
    );
    expect(project.scene.sources!['../a.ts']).not.toContain('PRIVATE_HEADER');
    expect(project.scene.sources!['../a.ts']).toContain('/*');
  });

  describe('pruning private lines never changes the picture', () => {
    const nested = ['SECRET();', '// etoki:start outer', '// etoki:start inner', 'a();', 'b();', '// etoki:end inner', 'c();', '// etoki:end outer', 'SECRET();'];
    const innerLast = ['SECRET();', '// etoki:start outer', 'a();', '// etoki:start inner', 'b();', '// etoki:end inner', '// etoki:end outer', 'SECRET();'];
    const straddling = ['SECRET();', '// etoki:start outer', '// etoki:start other', 'a();', 'b();', '// etoki:end outer', 'SECRET();', '// etoki:end other'];
    const marked = ['SECRET();', '// etoki:start inner', 'a();', 'b();', '// etoki:end inner', 'c();', 'SECRET();'];
    const comments = ['a();', '/* one', 'SECRET two */', 'b();', 'const c = 1;', 'SECRET();', '/* SECRET', 'three', 'four */', 'd();'];
    const single = (params: string) => ({ params: `file: ../a.ts, ${params}`, say: 'Hi {c.i highlight} there.' });
    const versions = (one: string, two: string) => ({
      params: `versions: { v1: { file: ../a.ts, range: "${one}" }, v2: { file: ../a.ts, range: "${two}" } }`,
      say: 'Hi {c show v2 0.2s} there.',
    });

    it.each([
      ['a block nested at the start of the range', nested, single('range: "@outer", lines: { i: "@inner" }')],
      ['a block nested at the end of the range', innerLast, single('range: "@outer", lines: { i: "@inner" }')],
      ['a block that starts in the range and ends outside it', straddling, single('range: "@outer", lines: { i: "a();" }')],
      ['a block picked by line numbers', marked, single('range: "3..4", lines: { i: "@inner" }')],
      ['a block picked by text', marked, single('range: { from: "a();", to: "c();" }, lines: { i: "@inner" }')],
      ['a first version that ends inside a comment', comments, versions('1..2', '4..5')],
      ['a second version that starts inside a comment', comments, versions('4..5', '8..10')],
      ['a second version that continues a comment opened in the first', comments, versions('4..7', '8..9')],
    ])('%s', (_name, lines, { params, say }) => {
      const file = lines.join('\n');
      const project = open(
        `etoki: 1
title: Pruned
stage:
  - { id: c, component: code, visible: true, params: { ${params} } }
chapters:
  - id: c1
    beats:
      - { id: b1, say: "${say}", hold: 2s }
`,
        { 'a.ts': file },
      );
      const full = { ...project.scene, sources: { '../a.ts': file } };
      const settled = settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps);
      for (const time of [0, settled]) {
        expect(frameRenderer(project.scene, project.components)(time)).toBe(frameRenderer(full, project.components)(time));
      }
      const secrets = (text: string) => text.split('SECRET').length - 1;
      const shown = params.includes('4..7') ? 2 : 0;
      expect(secrets(project.scene.sources!['../a.ts']!)).toBe(shown);
    });
  });

  it('expands tabs to 4-space stops and matches selectors containing tabs', () => {
    const goFile = 'func main() {\n\tif true {\n\t\tfmt.Println("hi")\n\t}\n}\n';
    const project = open(
      `etoki: 1
title: GoTabs
stage:
  - id: go
    component: code
    visible: true
    params:
      file: ../main.go
      lines:
        call: "\\t\\tfmt.Println"
chapters:
  - id: c1
    beats:
      - id: b1
        say: "See {go.call highlight}."
        hold: 1s
`,
      { 'main.go': goFile },
    );
    const svg = frameRenderer(project.scene, project.components)(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));
    expect(svg).not.toContain('\t');
    expect(svg).toContain('        ');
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

  it('honours top-level title when used with versions', () => {
    const project = open(
      `etoki: 1
title: TopLevelTitle
stage:
  - id: c
    component: code
    visible: true
    params:
      title: Shared Title
      versions:
        a: { file: ../a.ts }
        b: { file: ../b.ts }
chapters:
  - id: ch
    beats:
      - id: b1
        say: "Hi."
        hold: 1s
`,
      { 'a.ts': 'const a = 1;\n', 'b.ts': 'const a = 2;\n' },
    );
    const svg = frameRenderer(project.scene, project.components)(settledTime(project.timeline.chapters[0]!.beats[0]!, project.scene.output.fps));
    expect(svg).toContain('Shared Title');
  });

  it('dims unnamed context lines on same-word {c dim} {c.mid dim}, flags stale spotlight on version switch, and restores on {c dim}', () => {
    const src1 = ['const a = 1;', 'const b = 2;', 'const c = 3;'].join('\n');
    const src2 = ['const a = 1;', 'const d = 4;', 'const c = 3;'].join('\n');
    // Without {c dim}, switching away from spotlighted `mid` is reported as a problem.
    const stale = problemsOf(
      write(
        `etoki: 1
title: StaleDim
stage:
  - id: c
    component: code
    visible: true
    params:
      versions:
        v1: { file: ../v1.ts, lines: { mid: "const b = 2" } }
        v2: { file: ../v2.ts, lines: { other: "const d = 4" } }
chapters:
  - id: ch
    beats:
      - id: focus-mid
        say: "{c dim} {c.mid dim} {c.mid highlight} Spotlight line two."
        hold: 1s
      - id: switch-v2
        say: "{c show v2 0.6s} Switch without restoring."
        hold: 1.5s
`,
        { 'v1.ts': src1, 'v2.ts': src2 },
      ),
    );
    expect(stale).toContainEqual(expect.stringMatching(/leaving version "v2" dimmed/));

    const project = open(
      `etoki: 1
title: Dim
stage:
  - id: c
    component: code
    visible: true
    params:
      versions:
        v1: { file: ../v1.ts, lines: { mid: "const b = 2" } }
        v2: { file: ../v2.ts, lines: { other: "const d = 4" } }
chapters:
  - id: ch
    beats:
      - id: focus-mid
        say: "{c dim} {c.mid dim} {c.mid highlight} Spotlight line two."
        hold: 1s
      - id: switch-v2
        say: "{c dim} {c show v2 0.6s} Switch cleanly to version two."
        hold: 1.5s
`,
      { 'v1.ts': src1, 'v2.ts': src2 },
    );
    const render = frameRenderer(project.scene, project.components);
    const [b1, b2] = project.timeline.chapters[0]!.beats;
    const svg1 = render(settledTime(b1!, project.scene.output.fps));
    const svg2 = render(settledTime(b2!, project.scene.output.fps));
    expect(svg1).toContain('opacity="0.3"');
    // Switching to v2 with {c dim} restores full brightness.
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

  it('reports a missing source file and includes it in ProjectError.files for preview watching', () => {
    const scriptPath = write(baseScript('      file: ../missing.py'));
    let caught: ProjectError | undefined;
    try {
      loadProject(scriptPath);
    } catch (error) {
      if (error instanceof ProjectError) caught = error;
    }
    expect(caught).toBeDefined();
    expect(caught!.problems).toContainEqual(expect.stringMatching(/file "\.\.\/missing\.py" not found/));
    expect(caught!.files.some((f) => f.endsWith('missing.py'))).toBe(true);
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

  it('reports missing anchor, unclosed etoki:start, and duplicate anchors', () => {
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

    const dupInline = problemsOf(
      write(baseScript('      file: ../a.ts'), { 'a.ts': 'const a = 1; // etoki:here\nconst b = 2; // etoki:here\n' }),
    );
    expect(dupInline).toContainEqual(expect.stringMatching(/duplicate anchor "here"/));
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

  it('reports unknown version with closest-name suggestion, overlapping shows, and show running past Beat end', () => {
    const files = { 'v1.ts': 'const a = 1;\n', 'v2.ts': 'const a = 2;\n', 'v3.ts': 'const a = 3;\n' };
    const typo = problemsOf(
      write(
        baseScript('      versions:\n        before: { file: ../v1.ts }\n        after: { file: ../v2.ts }', '"{c show aftr}"'),
        files,
      ),
    );
    expect(typo).toContainEqual(expect.stringMatching(/no version "aftr"; did you mean "after"\?/));

    const overlap = problemsOf(
      write(
        baseScript(
          '      versions:\n        a: { file: ../v1.ts }\n        b: { file: ../v2.ts }\n        d: { file: ../v3.ts }',
          '"{c show b 2s} now {c show d 2s} done"',
          '3s',
        ),
        files,
      ),
    );
    expect(overlap).toContainEqual(expect.stringMatching(/\{show d\} starts before the previous \{show b\} finishes/));

    const overrun = problemsOf(
      write(
        baseScript('      versions:\n        before: { file: ../v1.ts }\n        after: { file: ../v2.ts }', '"{c show after 5s}"', '0.5s'),
        files,
      ),
    );
    expect(overrun).toContainEqual(expect.stringMatching(/\{show after\} is still transitioning when the Beat ends/));
  });

  it('validates active version at each Cue time including highlight, focus, and hide', () => {
    const files = { 'v1.ts': 'const a = 1;\n', 'v2.ts': 'const b = 2;\n' };
    const params = '      versions:\n        before: { file: ../v1.ts, lines: { old: "const a" } }\n        after: { file: ../v2.ts, lines: { newer: "const b" } }';

    // Valid: old highlighted BEFORE switching to after in the same Beat.
    expect(() => open(baseScript(params, '"This {c.old highlight} line then {c show after 0.3s} fix it."', '1s'), files)).not.toThrow();

    // Invalid: newer highlighted BEFORE switching to after.
    expect(problemsOf(write(baseScript(params, '"{c.newer highlight} too soon {c show after 0.3s} now."', '1s'), files))).toContainEqual(
      expect.stringMatching(/line "newer" is not in version "before"/),
    );

    // Invalid: old focused AFTER switching to after.
    expect(problemsOf(write(baseScript(params, '"{c show after 0.3s} done {c.old focus}"', '1s'), files))).toContainEqual(
      expect.stringMatching(/line "old" is not in version "after"/),
    );

    // Invalid: old hidden AFTER switching to after.
    expect(problemsOf(write(baseScript(params, '"{c show after 0.3s} done {c.old hide}"', '1s'), files))).toContainEqual(
      expect.stringMatching(/line "old" is not in version "after"/),
    );
  });

  it('reports excerpts below 24 px, wide CJK lines, and overly long titles', () => {
    const manyLines = Array.from({ length: 40 }, (_, i) => `const line${i} = ${i};`).join('\n');
    expect(problemsOf(write(baseScript('      file: ../big.ts'), { 'big.ts': manyLines }))).toContainEqual(
      expect.stringMatching(/below the 24 px readable minimum/),
    );

    const cjk = `// ${'日本語コメント'.repeat(12)}\n`;
    expect(problemsOf(write(baseScript('      file: ../cjk.ts'), { 'cjk.ts': cjk }))).toContainEqual(
      expect.stringMatching(/below the 24 px readable minimum/),
    );

    const longTitle = 'very-long-directory-name/'.repeat(5) + 'module.ts';
    expect(problemsOf(write(baseScript(`      file: ../a.ts\n      title: "${longTitle}"`), { 'a.ts': 'const x = 1;\n' }))).toContainEqual(
      expect.stringMatching(/title .* below the 24 px readable minimum/),
    );
  });
});

describe('version transitions', () => {
  it('holds removals before fading, slides unchanged lines, preserves Element ids/state, and settles cleanly', () => {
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
        before: { file: ../before.ts, lines: { keep: "const kept = 1", old: "kept <= 2" } }
        after: { file: ../after.ts, lines: { keep: "const kept = 1", fixed: "kept < 2" } }
chapters:
  - id: ch
    beats:
      - id: swap
        say: "{c.keep highlight} {c.keep focus} Go {c show after 1s} forward {all focus}."
        hold: 2s
`,
      { 'before.ts': before, 'after.ts': after },
    );

    const render = frameRenderer(project.scene, project.components);
    const cues = project.timeline.chapters[0]!.beats[0]!.cues;
    const swapCue = cues.find((c) => c.action === 'show')!;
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

    // Named Element `c.keep` keeps its id and highlight during the transition (focus does not snap away).
    expect(early).toContain('data-etoki-id="c.keep"');
    expect(early).toContain('data-etoki-role="code-line-stay"');
    expect(early).toContain('data-etoki-role="code-line-removed"');
    expect(late).toContain('data-etoki-role="code-line-added"');
    // Departing Element `c.old` stays present while fading out.
    expect(hold).toContain('data-etoki-id="c.old"');
    // Unchanged line "const kept = 1;" actually moves downward between early and late.
    const yAt = (svg: string, needle: string) => {
      for (const m of svg.matchAll(/<text\b[^>]*\by="([\d.]+)"[^>]*>(.*?)<\/text>/g)) {
        if (m[2]!.includes(needle)) return Number(m[1]);
      }
      return NaN;
    };
    expect(yAt(late, 'kept =')).toBeGreaterThan(yAt(early, 'kept ='));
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
      { 'before.ts': 'const a = 1;\n', 'after.ts': 'const a = 2;\n' },
    );
    const render = frameRenderer(project.scene, project.components);
    const swapCue = project.timeline.chapters[0]!.beats[0]!.cues[0]!;
    expect(render(swapCue.time + 0.8)).toContain('data-etoki-role="code-line-added"');
    expect(render(swapCue.time + 1.25)).not.toContain('data-etoki-role="code-line-added"');
  });
});

describe('examples/code-walkthrough across all 9 Styles and Excalidraw', () => {
  it('real TypeScript files exhibit the claimed bug, green initial test, and regression fix', () => {
    // Buggy version allows limit + 1 (3 hits used, limit 3 -> true).
    expect(allowBefore([10, 20, 30], 40, 100, 3)).toBe(true);
    // Initial test file (happy path only) is genuinely green on the buggy version.
    expect(checkHappyBefore()).toBe(true);
    // Fixed version blocks at limit and handles limit <= 0.
    expect(allowAfter([10, 20], 30, 100, 3)).toBe(true);
    expect(allowAfter([10, 20, 30], 40, 100, 3)).toBe(false);
    expect(allowAfter([], 40, 100, 0)).toBe(false);
    // Regression test file passes on the fixed version.
    expect(checkHappyAfter()).toBe(true);
    expect(checkAtLimitAfter()).toBe(true);
  });

  it.each(STYLE_NAMES)('loads with zero problems and zero advice in Style %s', (styleName) => {
    const project = finishProject(readProject(exampleScript, styleName));
    expect(project.advice).toEqual([]);
    const render = frameRenderer(project.scene, project.components);
    const beat = project.timeline.chapters[0]!.beats[0]!;
    const svg = render(settledTime(beat, project.scene.output.fps));
    expect(svg).toContain(`font-family="${MONO_FONT}, monospace"`);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    if (styleName === 'blueprint') {
      expect(svg).toContain('export');
      expect(svg).not.toContain('EXPORT');
    }
    if (styleName === 'sketch') {
      const codeTexts = [...svg.matchAll(/<text[^>]*font-family="EtokiMono[^>]*>/g)].map((m) => m[0]);
      expect(codeTexts.length).toBeGreaterThan(0);
      expect(codeTexts.some((t) => t.includes('rotate('))).toBe(false);
    }
  });

  it('exports code lines as free monospace Excalidraw texts at distinct y coordinates (not collapsed inside the card)', () => {
    const project = loadProject(exampleScript);
    const [beat1, beat2] = project.timeline.chapters[0]!.beats;
    for (const beat of [beat1!, beat2!]) {
      const { elements } = JSON.parse(excalidrawSnapshot(project.scene, settledTime(beat, project.scene.output.fps), project.components)) as {
        elements: { type: string; fontFamily?: number; text?: string; y: number; containerId?: string | null; groupIds?: string[] }[];
      };
      const codeTexts = elements.filter((e) => e.type === 'text' && e.fontFamily === 3);
      expect(codeTexts.length).toBeGreaterThan(5);
      expect(codeTexts.every((e) => e.containerId === null)).toBe(true);
      const implLines = codeTexts.filter((e) => e.groupIds?.includes('impl~group') && e.text !== undefined && !e.text.includes('rate-limit'));
      const lineYs = implLines.filter((e) => /^\d+$/.test(e.text!)).map((e) => e.y);
      expect(lineYs.length).toBeGreaterThan(5);
      for (let i = 1; i < lineYs.length; i++) {
        expect(lineYs[i]!).toBeGreaterThan(lineYs[i - 1]!);
      }
    }
  });

  it('documents code and show in etoki notes', () => {
    const notes = directorNotes(exampleScript);
    expect(notes).toContain('### code');
    expect(notes).toMatch(/Core:.*\bshow\b/);
  });
});
