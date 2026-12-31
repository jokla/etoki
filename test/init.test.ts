/** Seam A for starting a project: what `etoki init`, `setup` and `skill` would do, without npm or downloads. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { browserError, BrowserError } from '../src/browser.ts';
import { initProject, newProject, type NewProject } from '../src/project/init.ts';
import { loadProject } from '../src/project/load.ts';
import { directorFiles, installDirector } from '../src/project/skill.ts';
import { setUp } from '../src/setup.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-init-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const director = directorFiles(join(import.meta.dirname, '../.claude/skills/director'));
const files = (options: Partial<NewProject> = {}) => newProject({ name: 'my-video', voice: true, etoki: '1.2.3', plugins: {}, director, ...options });

function write(name: string, content: Record<string, string>): string {
  const root = join(work, name);
  for (const [file, text] of Object.entries(content)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return root;
}

describe('a new project', () => {
  it('asks for one exact version of Etoki, and has the Director where assistants look', () => {
    const made = files();
    expect(JSON.parse(made['package.json']!)).toEqual({ name: 'my-video', private: true, dependencies: { etoki: '1.2.3' } });
    expect(made['.claude/skills/director/SKILL.md']).toBe(made['.agents/skills/director/SKILL.md']);
    expect(made['.gitignore']).toBe('node_modules/\nout/\n.etoki/\n');
  });

  it.each([true, false])('has a sample that loads without problems or suggestions (voice: %s)', (voice) => {
    const project = loadProject(join(write(`sample-${voice}`, files({ voice })), 'scripts/hello.yaml'));
    expect(project.settings.voice?.name).toBe(voice ? 'af_heart' : undefined);
    expect(project.timeline.chapters[0]!.beats).toHaveLength(2);
    expect(project.advice).toEqual([]);
  });

  it('lists the 3D Plugin and what reads CAD files only when asked', () => {
    expect(parse(files()['etoki.yaml']!)).not.toHaveProperty('plugins');
    const made = files({ plugins: { '3d': 'file:vendor/x.tgz' } });
    expect(parse(made['etoki.yaml']!).plugins).toEqual(['etoki-plugin-3d']);
    expect(Object.keys(JSON.parse(made['package.json']!).dependencies)).toEqual(['etoki', 'etoki-plugin-3d', 'occt-wasm', 'replicad', 'replicad-opencascadejs']);
  });

  it('lists the flow Plugin, which brings no other package, when asked', () => {
    const made = files({ plugins: { flow: 'file:vendor/y.tgz' } });
    expect(parse(made['etoki.yaml']!).plugins).toEqual(['etoki-plugin-flow']);
    expect(JSON.parse(made['package.json']!).dependencies).toEqual({ etoki: '1.2.3', 'etoki-plugin-flow': 'file:vendor/y.tgz' });
  });

  it('has Sound effects on when it asks for the fun ones', () => {
    const made = files({ plugins: { fun: 'file:vendor/z.tgz' } });
    expect(parse(made['etoki.yaml']!)).toMatchObject({ plugins: ['etoki-plugin-fun'], sound: { effects: {} } });
    expect(parse(files({ plugins: { flow: 'file:vendor/y.tgz' } })['etoki.yaml']!)).not.toHaveProperty('sound');
  });

  it('can have several Plugins', () => {
    const made = files({ plugins: { '3d': '1.2.3', flow: '1.2.3' } });
    expect(parse(made['etoki.yaml']!).plugins).toEqual(['etoki-plugin-3d', 'etoki-plugin-flow']);
    expect(Object.keys(JSON.parse(made['package.json']!).dependencies)).toEqual(['etoki', 'etoki-plugin-3d', 'occt-wasm', 'replicad', 'replicad-opencascadejs', 'etoki-plugin-flow']);
  });

  it.each([
    ['My Vidéo (2)', 'my-vid-o-2'],
    ['etoki', 'etoki-project'],
    ['日本', 'explainers'],
  ])('named %s is the npm package %s', (name, expected) => {
    expect(JSON.parse(files({ name })['package.json']!).name).toBe(expected);
  });

  it('is refused in a folder in use, which stays as it was', () => {
    const root = write('used', { 'notes.txt': 'mine' });
    expect(() => initProject(root, { plugins: [], voice: true, setup: false, log: () => {} })).toThrow('is not empty (it has notes.txt)');
    expect(existsSync(join(root, 'etoki.yaml'))).toBe(false);
  });

  it('is refused before anything is written when a package file is missing', () => {
    const packages = write('packages', { 'etoki-0.0.0.tgz': '' });
    const root = join(work, 'refused');
    expect(() => initProject(root, { plugins: ['3d'], voice: true, setup: false, packages, log: () => {} })).toThrow('must hold one file etoki-plugin-3d-<version>.tgz');
    expect(() => initProject(root, { plugins: ['flow'], voice: true, setup: false, packages, log: () => {} })).toThrow('must hold one file etoki-plugin-flow-<version>.tgz');
    expect(existsSync(root)).toBe(false);
  });
});

describe('the Director', () => {
  it('needs nothing from Etoki’s own repo', () => {
    expect(Object.keys(director)).toContain('SKILL.md');
    expect(director['SKILL.md']).not.toMatch(/GLOSSARY|PLAN\.md|docs\/adr/);
  });

  it('is brought up to date, and never written over someone else’s skill', () => {
    const home = write('home', { '.claude/skills/director/SKILL.md': 'An old Etoki Director' });
    expect(installDirector(home, director)).toHaveLength(2 * Object.keys(director).length);
    expect(readFileSync(join(home, '.claude/skills/director/SKILL.md'), 'utf8')).toBe(director['SKILL.md']);
    const other = write('other', { '.agents/skills/director/SKILL.md': 'Direct a play' });
    expect(() => installDirector(other, director)).toThrow('is another skill');
    expect(existsSync(join(other, '.claude'))).toBe(false);
  });
});

describe('etoki setup', () => {
  const missing = new BrowserError('missing', 'no Chromium');

  it('downloads Chromium only when it is missing', async () => {
    let there = false;
    let downloads = 0;
    const browser = {
      start: async () => {
        if (!there) throw missing;
      },
      download: async () => {
        downloads++;
        there = true;
      },
    };
    const said: string[] = [];
    await setUp({ voice: undefined, browser, log: (line) => said.push(line) });
    expect(said).toEqual([expect.stringContaining('about 130 MB'), 'Chromium: ready']);
    await setUp({ voice: undefined, browser, log: () => {} });
    expect(downloads).toBe(1);
  });

  it('does not download when Chromium is there but cannot start', async () => {
    const lacking = new BrowserError('libraries', 'install-deps');
    const browser = {
      start: async () => {
        throw lacking;
      },
      download: async () => {
        throw new Error('downloaded');
      },
    };
    await expect(setUp({ voice: undefined, browser, log: () => {} })).rejects.toBe(lacking);
  });

  it('puts Playwright’s errors in Etoki’s words', () => {
    expect(browserError(new Error("browserType.launch: Executable doesn't exist at /x/chrome"))).toMatchObject({ reason: 'missing', message: expect.stringContaining('npx etoki setup') });
    expect(browserError(new Error('error while loading shared libraries: libnss3.so: cannot open'))).toMatchObject({ reason: 'libraries', message: expect.stringContaining('(libnss3.so)') });
    const other = new Error('crashed');
    expect(browserError(other)).toBe(other);
  });
});

describe('a project that names files outside its folder', () => {
  const script = (model: string) => `etoki: 1\ntitle: T\nmodels: { system: ${model} }\nstage:\n  - { id: flow, component: graph, model: system, visible: true }\nchapters:\n  - { id: c, title: C, beats: [{ id: b, say: Hello there. }] }\n`;
  const system = 'nodes: [{ id: a, label: A }]\nconnections: []\n';

  it('is told so for a Model and a Plugin, and still loads', () => {
    write('outside', { 'shared/system.yaml': system, 'plugin/package.json': '{ "etoki": {} }', 'plugin/plugin.ts': "import { definePlugin } from 'etoki';\nexport default definePlugin({ name: 'none' });\n", 'plugin/DIRECTOR.md': 'None.' });
    const root = write('outside/project', { 'etoki.yaml': 'etoki: 1\nplugins: [../plugin]\n', 'scripts/s.yaml': script('../../shared/system.yaml') });
    expect(loadProject(join(root, 'scripts/s.yaml')).advice).toEqual([
      expect.stringMatching(/^etoki\.yaml: plugins\[0\]: "\.\.\/plugin" is outside the project folder/),
      expect.stringMatching(/^scripts\/s\.yaml: models\.system: .* is outside the project folder/),
    ]);
  });

  it.skipIf(process.platform === 'win32')('is told so for a link that leads out, and not for files inside', () => {
    const shared = write('linked/shared', { 'system.yaml': system });
    const root = write('linked/project', { 'etoki.yaml': 'etoki: 1\n', 'models/own.yaml': system, 'scripts/own.yaml': script('../models/own.yaml'), 'scripts/link.yaml': script('../models/link.yaml') });
    symlinkSync(join(shared, 'system.yaml'), join(root, 'models/link.yaml'));
    expect(loadProject(join(root, 'scripts/own.yaml')).advice).toEqual([]);
    expect(loadProject(join(root, 'scripts/link.yaml')).advice).toEqual([expect.stringContaining('models.system: "../models/link.yaml" is outside')]);
  });
});
