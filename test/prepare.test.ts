/**
 * Models that a Plugin prepares, through the bundled CLI and `etoki preview`: the fixture Plugin
 * `stencil` turns a text file into an image in the pinned browser, and draws it as a picture.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright';
import { afterAll, describe, expect, it } from 'vitest';
import { startPreview } from '../src/preview/server.ts';
import { loadProject } from '../src/project/load.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { pixelsAt } from './support/pixels.ts';

const fixtures = join(import.meta.dirname, 'fixtures');
const dist = join(import.meta.dirname, '../dist');
const work = mkdtempSync(join(tmpdir(), 'etoki-prepare-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

/** A copy of the fixture project and its Plugin, side by side as in the fixtures. */
function copy(name: string) {
  const root = join(work, name, 'project');
  const plugin = join(work, name, 'plugins/stencil');
  cpSync(join(fixtures, 'with-prepared-model'), root, { recursive: true, filter: (f) => !/\/(\.etoki|out)$/.test(f) });
  cpSync(join(fixtures, 'plugins/stencil'), plugin, { recursive: true });
  const edit = (file: string, from: string, to: string) => {
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(from);
    writeFileSync(file, text.replace(from, to));
  };
  return { root, plugin, script: join(root, 'scripts/sheet.yaml'), edit };
}

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(dist, 'etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}
const PREPARED = /^Prepared 1 Model, 0 from the cache: models\/sheet\.yaml \(\d+\.\d\d s\)$/m;
const CACHED = /^Prepared 0 Models, 1 from the cache$/m;

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
const problemsOf = (script: string) => load(script).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

/** The colours on screen in the middle of the sheet's 3×2 squares, once it is drawn. */
async function squares(page: Page): Promise<string> {
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
    const ctx = canvas.getContext('2d')!;
    const height = canvas.height * 0.85;
    return [0, 1].map((y) => [0, 1, 2].map((x) => (ctx.getImageData(((x + 0.5) * canvas.width) / 3, ((y + 0.5) * height) / 2, 1, 1).data[1]! < 128 ? '#' : '.')).join('')).join('/');
  });
}

describe('a Model that a Plugin prepares', () => {
  const { root, plugin, script } = copy('outputs');
  // A package the prepare module uses, and an optional one that is not installed.
  const dependency = join(plugin, 'node_modules/shape-kernel');
  mkdirSync(dependency, { recursive: true });
  writeFileSync(join(dependency, 'package.json'), '{ "name": "shape-kernel", "version": "2.0.0", "type": "module", "main": "index.js" }');
  writeFileSync(join(dependency, 'index.js'), "export const kernel = 'KERNEL-MARKER';\nexport const here = import.meta.url;\n");
  const hook = join(plugin, 'prepare.ts');
  writeFileSync(
    hook,
    `// @ts-nocheck\nimport { here, kernel } from 'shape-kernel';\n${readFileSync(hook, 'utf8').replace('const page =', "if (kernel === '' || !here.includes('node_modules/shape-kernel')) throw new Error('PREPARE-MARKER');\n  await import('not-installed').catch(() => undefined);\n  const page =")}`,
  );
  const out = join(work, 'outputs/out');

  it('is prepared first, once, by whichever command comes first, which says so', () => {
    const check = etoki('check', script);
    expect(check.err).toBe('');
    expect(check.out).toMatch(PREPARED);
    const render = etoki('render', script, '--out', out);
    expect(render.err).toBe('');
    expect(render.out).toMatch(CACHED);
    expect(etoki('snapshot', script, '--out', join(work, 'outputs/again')).out).toMatch(CACHED);
  }, 60_000);

  it('reaches the video and Snapshots as a picture', async () => {
    const [frame] = await pixelsAt(join(out, 'sheet.mp4'), [[53, 38], [160, 38], [267, 38], [53, 114], [160, 114], [267, 114]]);
    expect(frame!.map(([r, g]) => (g < 60 && r > 150 ? '#' : g > 230 ? '.' : `${r},${g}`)).join('')).toBe('#....#');
    expect(readFileSync(join(out, 'snapshots/look.svg'), 'utf8')).toContain('<image data-etoki-picture="sheet"');
  });

  it('is embedded in the Presentation, which draws it from disk with nothing else', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const requests: string[] = [];
      page.on('request', (r) => requests.push(r.url()));
      const url = pathToFileURL(join(out, 'sheet.html')).href;
      await page.goto(url);
      expect(await squares(page)).toBe('#../..#');
      expect(requests.filter((r) => !/^(blob|data):/.test(r))).toEqual([url]);
    } finally {
      await browser.close();
    }
  });

  it('leaves the prepare module and its packages out of the page', async () => {
    const html = readFileSync(join(out, 'sheet.html'), 'utf8');
    const { project } = await load(script);
    for (const page of [html, JSON.stringify(project.scene)]) {
      expect(page).toContain('createImageBitmap');
      expect(page).not.toMatch(/PREPARE-MARKER|KERNEL-MARKER|shape-kernel|openPage/);
      expect(page).not.toContain(root);
    }
  });

  it('puts no painters in a project that lists the Plugin but shows none of its pictures', () => {
    const { root, script } = copy('unused');
    writeFileSync(script, 'etoki: 1\ntitle: None\nstage:\n  - { id: note, component: callout, params: { text: Hello }, visible: true }\nchapters:\n  - id: a\n    beats:\n      - { id: b, say: Hello. }\n');
    expect(JSON.stringify(loadProject(script).scene)).not.toContain('createImageBitmap');
    expect(existsSync(join(root, '.etoki'))).toBe(false);
  });
});

describe('the cache of prepared Models', () => {
  const counts = async (script: string) => {
    const { prepared } = await load(script);
    return [prepared!.prepared.length, prepared!.cached];
  };

  it('prepares again when the source file, the Model, the Plugin version or its prepare code changes, and only then', async () => {
    const { root, plugin, script, edit } = copy('changes');
    expect(await counts(script)).toEqual([1, 0]);
    expect(await counts(script)).toEqual([0, 1]);
    edit(script, 'Look at this.', 'Look at that.');
    expect(await counts(script)).toEqual([0, 1]);

    const text = join(root, 'assets/sheet.txt');
    edit(text, '#..', '##.');
    expect(await counts(script)).toEqual([1, 0]);
    edit(join(root, 'models/sheet.yaml'), '#c00000', '#00c000');
    expect(await counts(script)).toEqual([1, 0]);
    edit(join(plugin, 'package.json'), '1.0.0', '1.0.1');
    expect(await counts(script)).toEqual([1, 0]);
    edit(join(plugin, 'prepare.ts'), "'#ffffff'", "'#fffffe'");
    expect(await counts(script)).toEqual([1, 0]);
    // What was prepared before is still there.
    edit(text, '##.', '#..');
    expect(await counts(script)).toEqual([1, 0]);
    edit(text, '#..', '##.');
    expect(await counts(script)).toEqual([0, 1]);
  }, 60_000);

  it('drops entries that were not used for a day, and replaces one that lost a file', async () => {
    const { root, script, edit } = copy('stale');
    const entries = join(root, '.etoki/prepared/models-sheet-yaml');
    await load(script);
    const [first] = readdirSync(entries);
    rmSync(join(entries, first!, 'files/sheet.png'));
    expect(await counts(script)).toEqual([1, 0]);
    expect(readdirSync(entries)).toEqual([first]);

    const past = new Date(Date.now() - 25 * 3600 * 1000);
    utimesSync(join(entries, first!, 'prepared.json'), past, past);
    // Old but still the one in use.
    expect(await counts(script)).toEqual([0, 1]);
    utimesSync(join(entries, first!, 'prepared.json'), past, past);
    edit(join(root, 'assets/sheet.txt'), '#..', '##.');
    await load(script);
    expect(readdirSync(entries)).toHaveLength(1);
    expect(readdirSync(entries)).not.toContain(first);
  }, 60_000);

  it('keeps what the Plugin had to say with the result, and every command says it again', async () => {
    const { plugin, script, edit } = copy('notes');
    edit(join(plugin, 'prepare.ts'), "return { data, files:", "return { figures: ['3 columns, 2 rows'], warnings: ['row 2 is mostly blank'], data, files:");
    const said = [/^ {2}models\/sheet\.yaml: 3 columns, 2 rows$/m, /^Warning: models\/sheet\.yaml: row 2 is mostly blank$/m];
    const check = etoki('check', script);
    expect(check.out).toMatch(PREPARED);
    for (const line of said) expect(check.out).toMatch(line);
    const snapshot = etoki('snapshot', script, '--out', join(work, 'notes/out'));
    expect(snapshot.out).toMatch(CACHED);
    for (const line of said) expect(snapshot.out).toMatch(line);
    const { prepared } = await load(script);
    expect(prepared!.notes).toEqual([
      { model: 'models/sheet.yaml', figure: '3 columns, 2 rows' },
      { model: 'models/sheet.yaml', warning: 'row 2 is mostly blank' },
    ]);
  }, 60_000);

  it('gives the same data just prepared as from the cache', async () => {
    const { script } = copy('same');
    const first = (await load(script)).project;
    const second = (await load(script)).project;
    expect(second.scene).toEqual(first.scene);
    expect(first.scene.models.sheet).toEqual({ image: 'sheet.png', columns: 3, rows: 2 });
  }, 60_000);
});

describe('problems with preparing', () => {
  it('are check errors naming the Model, next to the others, with nothing made up about the instance', () => {
    const { root, script, edit } = copy('error');
    edit(join(root, 'assets/sheet.txt'), '..#', '..');
    edit(script, 'Look at this.', 'Look {sheet appear} at {nobody.here appear} this.');
    const check = etoki('check', script);
    expect(check.status).toBe(1);
    expect(check.out).toBe('');
    expect(check.err.trim().split('\n')).toEqual([
      'The project has 2 problems:',
      '  - models/sheet.yaml: ../assets/sheet.txt: line 2 is 2 characters long, and the first one 3; make every line as long',
      expect.stringMatching(/Cue \{nobody\.here appear\}: no element "nobody\.here"/),
    ]);
  });

  it('say which source file is missing', async () => {
    const { root, script } = copy('missing-source');
    rmSync(join(root, 'assets/sheet.txt'));
    expect(await problemsOf(script)).toEqual(['models/sheet.yaml: file "../assets/sheet.txt" not found (looked for assets/sheet.txt)']);
  });

  it('name the Plugin when its module is at fault', async () => {
    const missing = copy('missing-module');
    rmSync(join(missing.plugin, 'prepare.ts'));
    expect(await problemsOf(missing.script)).toContainEqual(expect.stringMatching(/^etoki\.yaml: plugins\[0\].*Plugin prepare module not found \(looked for .*prepare\.ts\)/));

    const broken = copy('broken-module');
    broken.edit(join(broken.plugin, 'prepare.ts'), "from 'node:fs'", "from 'no-such-kernel'");
    expect(await problemsOf(broken.script)).toEqual([expect.stringMatching(/^Plugin "stencil": prepare\.ts:1:\d+: Could not resolve "no-such-kernel"/)]);

    const other = copy('no-function');
    writeFileSync(join(other.plugin, 'prepare.ts'), 'export const x = 1;\n');
    expect(await problemsOf(other.script)).toEqual([expect.stringMatching(/^Plugin "stencil": .*must default-export a function/)]);

    const painterless = copy('no-painter');
    painterless.edit(join(painterless.plugin, 'package.json'), ',\n    "painters": "painters.ts"', '');
    expect(await problemsOf(painterless.script)).toContainEqual(expect.stringMatching(/Component "sheet" has a picture, which needs a painter/));
  }, 60_000);

  it('refuse a file name that could leave the cache', async () => {
    const { root, plugin, script, edit } = copy('bad-name');
    edit(join(plugin, 'prepare.ts'), "{ 'sheet.png':", "{ '../sheet.png':");
    expect(await problemsOf(script)).toEqual([expect.stringMatching(/^models\/sheet\.yaml: Plugin "stencil" prepared a file "\.\.\/sheet\.png" that cannot be kept/)]);
    expect(existsSync(join(root, '.etoki'))).toBe(false);
  });

  it('include loading without preparing', () => {
    const { script } = copy('sync');
    expect(() => loadProject(script)).toThrow(/models\/sheet\.yaml: the Plugin "stencil" has to prepare this Model first/);
  });
});

describe('etoki preview', () => {
  it('prepares, reloads when a source file is saved, and recovers from one it cannot use', async () => {
    const { root, script } = copy('preview');
    const text = join(root, 'assets/sheet.txt');
    writeFileSync(text, '#..\n#\n');
    const lines: string[] = [];
    const preview = await startPreview(script, { pageScript: readFileSync(join(dist, 'presentation.js'), 'utf8'), log: (line) => lines.push(line) });
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(preview.url);
      await page.waitForSelector('[data-etoki-problems]');
      expect(await page.textContent('[data-etoki-problems]')).toContain('models/sheet.yaml: ../assets/sheet.txt: line 2');

      writeFileSync(text, '#..\n..#\n');
      await page.waitForSelector('[data-etoki-picture]');
      expect(await squares(page)).toBe('#../..#');
      expect(lines.at(-1)).toMatch(PREPARED);

      writeFileSync(text, '.#.\n#.#\n');
      await page.waitForFunction(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture][data-etoki-ready="true"]');
        return canvas != null && canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height * 0.2, 1, 1).data[1]! < 128;
      });
      expect(await squares(page)).toBe('.#./#.#');
    } finally {
      await browser.close();
      await preview.close();
    }
  }, 60_000);
});
