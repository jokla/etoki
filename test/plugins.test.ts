/**
 * Plugins through the frame function: a project lists a Plugin, Etoki loads it, validates Models against
 * its schemas and draws its Components through the frame function.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';

const fixtures = join(import.meta.dirname, 'fixtures');
const gauge = join(fixtures, 'with-plugin/scripts/gauge.yaml');
const gaugesPlugin = join(fixtures, 'plugins/gauges');
const work = mkdtempSync(join(tmpdir(), 'etoki-plugins-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const SCRIPT = `etoki: 1
title: One meter
models:
  load: ../models/load.yaml
stage:
  - id: gpu
    component: gauges/meter
    model: load
    visible: true
chapters:
  - id: intro
    beats:
      - id: load
        say: The GPU is {level fill} busy.
`;

/** Write a small project into a fresh folder: the given files over working defaults. Returns its Script's path. */
function project(name: string, files: Record<string, string> = {}): string {
  const root = join(work, name);
  const all: Record<string, string> = {
    'etoki.yaml': `etoki: 1\nplugins:\n  - ${gaugesPlugin}\n`,
    'models/load.yaml': 'type: gauges/meter\nlabel: GPU load\nvalue: 75\n',
    'scripts/main.yaml': SCRIPT,
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return join(root, 'scripts/main.yaml');
}

/** A Plugin folder in the work area, from its entry file's code. */
function plugin(name: string, code: string, notes = true): string {
  const folder = join(work, 'plugins', name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, etoki: {} }));
  writeFileSync(join(folder, 'plugin.ts'), code);
  if (notes) writeFileSync(join(folder, 'DIRECTOR.md'), `# ${name}\n`);
  return folder;
}

/** The problems loadProject reports for a Script (none if it loads). */
function problems(scriptPath: string): string[] {
  try {
    loadProject(scriptPath);
  } catch (error) {
    return (error as { problems?: string[] }).problems ?? [String(error)];
  }
  return [];
}

function frameAt(scriptPath: string, time: number) {
  const project = loadProject(scriptPath);
  const svg = frameRenderer(project.scene)(time);
  return new DOMParser().parseFromString(svg, 'image/svg+xml') as unknown as Document;
}

const element = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`);
const box = (el: Element) => el.getAttribute('data-etoki-box')!.split(' ').map(Number) as [number, number, number, number];

describe('a project using a Plugin', () => {
  it("draws the Plugin's Component from its Model, and its Cue action fills the meter", () => {
    // The meter is 60% of the 1920-pixel stage (1152 px); the Model's value is 75 of 100.
    const before = frameAt(gauge, 0.1);
    expect(element(before, 'gpu')?.getAttribute('data-etoki-visibility')).toBe('visible');
    expect(box(element(before, 'gpu.level')!)[2]).toBe(0);
    const after = frameAt(gauge, 3);
    expect(box(element(after, 'gpu.level')!)[2]).toBe(864);
    expect(after.querySelector('[data-etoki-id="gpu"]')!.textContent).toContain('GPU load');
  });
});

describe('core Components next to a Plugin', () => {
  it("draw from the same registry: a graph takes core actions while the meter takes the Plugin's", () => {
    const graph = '  - id: flow\n    component: graph\n    visible: true\n    area: { height: 0.5 }\n    params:\n      nodes:\n        - { id: camera, label: Camera }\n';
    const script = project('graph-and-meter', {
      'scripts/main.yaml': SCRIPT.replace('stage:\n', `stage:\n${graph}`).replace('    component: gauges/meter\n', '    component: gauges/meter\n    area: { y: 0.5, height: 0.5 }\n').replace('{level fill} busy.', '{level fill} busy and the {camera highlight} camera waits.'),
    });
    const doc = new DOMParser().parseFromString(frameRenderer(loadProject(script).scene)(5), 'image/svg+xml') as unknown as Document;
    expect(element(doc, 'flow.camera')?.getAttribute('data-etoki-emphasis')).toBe('highlighted');
    expect(box(element(doc, 'gpu.level')!)[2]).toBe(864);
  });
});

describe('Models of a Plugin type', () => {
  it("are reported with file and field when they fail the Plugin's schema", () => {
    const found = problems(project('bad-model', { 'models/load.yaml': 'type: gauges/meter\nlabel: GPU load\nvalue: lots\ncolour: red\n' }));
    expect(found).toHaveLength(2);
    expect(found).toContainEqual(expect.stringMatching(/^models\/load\.yaml: value: .*number/));
    expect(found).toContainEqual(expect.stringMatching(/^models\/load\.yaml: .*colour/));
  });

  it('are reported when they name a Model type no Plugin provides', () => {
    const found = problems(project('unknown-model', { 'models/load.yaml': 'type: gauges/dial\nlabel: GPU load\nvalue: 75\n' }));
    expect(found).toContainEqual(expect.stringMatching(/^models\/load\.yaml: type: unknown Model type "gauges\/dial".*gauges\/meter/));
  });
});

describe('Plugins that cannot be used', () => {
  it('reports a Plugin path that does not exist, naming the settings entry', () => {
    const found = problems(project('missing-path', { 'etoki.yaml': 'etoki: 1\nplugins:\n  - ./plugins/nowhere\n' }));
    expect(found).toContainEqual(expect.stringMatching(/^etoki\.yaml: plugins\[0\] \("\.\/plugins\/nowhere"\): Plugin folder not found/));
  });

  it('reports an npm Plugin that is not installed, saying how to install it', () => {
    const found = problems(project('missing-package', { 'etoki.yaml': 'etoki: 1\nplugins:\n  - acme-dials\n' }));
    expect(found).toContainEqual(expect.stringMatching(/^etoki\.yaml: plugins\[0\] \("acme-dials"\): .*npm install acme-dials/));
  });

  it('reports a stage entry naming a Component type no Plugin provides', () => {
    const noPlugin = project('no-plugin', { 'etoki.yaml': 'etoki: 1\n', 'models/load.yaml': 'label: GPU load\n' });
    expect(problems(noPlugin)).toContainEqual(expect.stringMatching(/stage\[0\] \("gpu"\): .*no Plugin named "gauges" is loaded.*etoki\.yaml/));
    const wrongType = project('wrong-type', { 'scripts/main.yaml': SCRIPT.replace('gauges/meter', 'gauges/dial') });
    expect(problems(wrongType)).toContainEqual(expect.stringMatching(/stage\[0\] \("gpu"\): Plugin "gauges" has no Component "dial" \(it provides: gauges\/meter\)/));
  });

  it('reports a Plugin without Director notes', () => {
    const folder = plugin('no-notes', "import { definePlugin } from 'etoki';\nexport default definePlugin({ name: 'no-notes' });\n", false);
    const found = problems(project('no-notes', { 'etoki.yaml': `etoki: 1\nplugins:\n  - ${folder}\n` }));
    expect(found).toContainEqual(expect.stringMatching(/plugins\[0\].*no Director notes/));
  });

  it('reports a Plugin that uses Node modules, since Plugins also run in the browser', () => {
    const folder = plugin('node-only', "import { readFileSync } from 'node:fs';\nexport default { name: 'node-only', x: readFileSync };\n");
    const found = problems(project('node-only', { 'etoki.yaml': `etoki: 1\nplugins:\n  - ${folder}\n` }));
    expect(found).toContainEqual(expect.stringMatching(/plugins\[0\].*plugin\.ts:1:.*cannot use Node modules/));
  });
});

describe('Cue actions a Plugin adds', () => {
  it('are validated like core actions: only elements that support them take them', () => {
    const script = SCRIPT.replace('stage:\n', 'stage:\n  - id: note\n    component: callout\n    params: { text: Busy }\n').replace('{level fill}', '{note fill}');
    expect(problems(project('fill-on-callout', { 'scripts/main.yaml': script }))).toEqual([
      expect.stringMatching(/Cue \{note fill\}: "note" does not support "fill" \(it supports: appear, hide\)/),
    ]);
  });

  it('must be declared by the Plugin before its Components can support them', () => {
    const folder = plugin(
      'typo',
      `import { defineComponent, definePlugin, z } from 'etoki';
export default definePlugin({
  name: 'typo',
  components: [defineComponent({ type: 'blinker', params: z.object({}), actions: ['appear', 'blink'], draw: () => ({ kind: 'rect', x: 100, y: 100, width: 100, height: 100, fill: '#111111' }) })],
});
`,
    );
    const found = problems(
      project('undeclared-action', {
        'etoki.yaml': `etoki: 1\nplugins:\n  - ${folder}\n`,
        'scripts/main.yaml': 'etoki: 1\ntitle: Blink\nstage:\n  - id: light\n    component: typo/blinker\nchapters:\n  - id: a\n    beats:\n      - id: b\n        say: A {light appear} light.\n',
      }),
    );
    expect(found).toEqual([expect.stringMatching(/"typo\/blinker".*supports "blink", which is neither a core Cue action nor/)]);
  });
});

describe('Plugins installed with npm', () => {
  function installed(name: string, settingsEntry: string, dependency: string): string {
    const script = project(name, {
      'etoki.yaml': `etoki: 1\nplugins:\n  - ${settingsEntry}\n`,
      'package.json': JSON.stringify({ dependencies: { 'etoki-plugin-gauges': dependency } }),
    });
    mkdirSync(join(work, name, 'node_modules'), { recursive: true });
    symlinkSync(gaugesPlugin, join(work, name, 'node_modules/etoki-plugin-gauges'), 'dir');
    return script;
  }

  it('load by package name', () => {
    expect(problems(installed('by-name', 'etoki-plugin-gauges', '^1.0.0'))).toEqual([]);
  });

  it('load by the git URL npm installed them from', () => {
    const url = 'git+https://example.com/acme/etoki-plugin-gauges.git';
    expect(problems(installed('by-git-url', url, url))).toEqual([]);
  });
});

describe('Director notes', () => {
  it('of every Plugin are discoverable from the loaded project', () => {
    const [loaded] = loadProject(gauge).plugins;
    expect(loaded).toMatchObject({ name: 'gauges', spec: '../plugins/gauges', notesFile: join(gaugesPlugin, 'DIRECTOR.md') });
    expect(loaded!.notes).toMatch(/^# Gauges/);
  });
});
