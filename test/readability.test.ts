/**
 * Settled-frame readability checks: planted faults (small text, low contrast, text/Element
 * overlap, out-of-frame clipping, empty Stage, duplicate Element ids), opt-outs, and CLI
 * exit codes.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { afterAll, describe, expect, it } from 'vitest';
import { defineComponent, type Component, type ComponentChecks, type ComponentRegistry } from '../src/components/component.ts';
import { coreComponents } from '../src/components/core.ts';
import type { DisplayNode } from '../src/display/list.ts';
import type { Scene } from '../src/frame/scene.ts';
import { readabilityProblems } from '../src/project/readability.ts';
import { loadScript } from '../src/script/load.ts';
import { resolveStage } from '../src/stage/stage.ts';
import { compileTimeline } from '../src/timing/compile.ts';
import type { Theme } from '../src/project/settings.ts';
import { SHIPPED_STYLES } from '../src/styles/looks.ts';
import { themeOf } from '../src/styles/style.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-readability-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const DEFAULT_THEME: Theme = {
  background: '#ffffff',
  ink: '#16181d',
  surface: '#eef2f8',
  accent: '#2f5bea',
  warning: '#d1452c',
  caption: '#16181d',
  font: 'Inter',
};

function makeComponent(
  type: string,
  draw: (ctx: { id: string; area: { x: number; y: number; width: number; height: number } }) => DisplayNode,
  opts: {
    elements?: () => { id: string; actions: readonly string[] }[];
    actions?: readonly string[];
    checks?: ComponentChecks;
    picture?: () => { box: { x: number; y: number; width: number; height: number }; data: unknown };
  } = {},
): Component<Record<string, never>> {
  return defineComponent({
    type,
    params: z.object({}).strict(),
    actions: opts.actions ?? ['appear', 'hide', 'dim', 'focus'],
    ...(opts.elements !== undefined ? { elements: opts.elements } : {}),
    ...(opts.checks !== undefined ? { checks: opts.checks } : {}),
    ...(opts.picture !== undefined ? { picture: opts.picture } : {}),
    draw: (ctx) => draw(ctx),
  });
}

function checkScene(
  stageYaml: string,
  beatsYaml: string,
  components: Component<any>[],
  opts: { width?: number; height?: number; theme?: Theme; style?: Scene['style'] } = {},
): string[] {
  const script = loadScript(
    `etoki: 1
title: Readability Test
stage:
${stageYaml}
chapters:
  - id: c
    beats:
${beatsYaml}
`,
    'test.yaml',
  );
  const registry: ComponentRegistry = new Map([...coreComponents, ...components.map((c) => [c.type, c] as const)]);
  const scene: Scene = {
    output: { width: opts.width ?? 1920, height: opts.height ?? 1080, fps: 30, renderer: 'software' },
    theme: opts.theme ?? (opts.style !== undefined ? themeOf(opts.style.look) : DEFAULT_THEME),
    ...(opts.style !== undefined ? { style: opts.style } : {}),
    timeline: compileTimeline(script),
    stage: script.stage,
    models: {},
  };
  const resolved = resolveStage(scene, registry);
  if (!resolved.ok) return resolved.problems;
  return readabilityProblems(scene, resolved.stage);
}

const oneBeat = (say = 'Here is the picture.') => `      - id: b1\n        say: ${JSON.stringify(say)}`;
const singleStage = (extra = '') => `  - id: demo\n    component: custom/box\n    visible: true${extra}`;

describe('small text', () => {
  it('flags a 22 px label at 1920×1080 and accepts 24 px', () => {
    const small = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Tiny label'],
      fontSize: 22,
      fill: '#111111',
    }));
    const problems = checkScene(singleStage(), oneBeat(), [small]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('beat "b1"');
    expect(problems[0]).toContain('"Tiny label"');
    expect(problems[0]).toContain('22.0 px');
    expect(problems[0]).toContain('minimum readable size is 24 px');

    const ok = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Readable label'],
      fontSize: 24,
      fill: '#111111',
    }));
    expect(checkScene(singleStage(), oneBeat(), [ok])).toEqual([]);
  });

  it('scales the minimum font size proportionally with output height', () => {
    const label = (fontSize: number) =>
      makeComponent('custom/box', () => ({
        kind: 'text',
        x: 100,
        y: 100,
        lines: ['Scaled'],
        fontSize,
        fill: '#111111',
      }));
    // At 640×360, minimum is 24 * (360 / 1080) = 8 px.
    expect(checkScene(singleStage(), oneBeat(), [label(7)], { width: 640, height: 360 })).toHaveLength(1);
    expect(checkScene(singleStage(), oneBeat(), [label(9)], { width: 640, height: 360 })).toEqual([]);
  });

  it('skips smallText for instances scaled down via move', () => {
    const comp = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Moved aside'],
      fontSize: 30,
      fill: '#111111',
    }), { actions: ['appear', 'hide', 'move'] });
    const stage = `  - id: demo
    component: custom/box
    visible: true
    places:
      corner: { x: 0.75, y: 0, width: 0.25, height: 0.25 }`;
    const problems = checkScene(stage, oneBeat('{demo move corner 0s} Moving aside.'), [comp]);
    expect(problems).toEqual([]);
  });
});

describe('contrast', () => {
  it('flags low-contrast text on background and low-opacity text', () => {
    const pale = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Faint'],
      fontSize: 40,
      fill: '#cccccc',
    }));
    const [p1] = checkScene(singleStage(), oneBeat(), [pale]);
    expect(p1).toContain('low contrast');
    expect(p1).toContain('minimum is 3.0:1');

    const transparent = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Ghost'],
      fontSize: 40,
      fill: '#000000',
      opacity: 0.15,
    }));
    const [p2] = checkScene(singleStage(), oneBeat(), [transparent]);
    expect(p2).toContain('low contrast');
  });

  it('isolates SVG group opacity when a fading group holds both backing shape and text', () => {
    const fadingGood = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [
        { kind: 'rect', x: 100, y: 100, width: 300, height: 100, fill: '#eef2f8' },
        { kind: 'text', x: 250, y: 162, lines: ['Label'], fontSize: 36, align: 'middle', fill: '#1f2a44' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [fadingGood])).toEqual([]);

    const fadingBad = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [
        { kind: 'rect', x: 100, y: 100, width: 300, height: 100, fill: '#e5e7eb' },
        { kind: 'text', x: 250, y: 162, lines: ['Label'], fontSize: 36, align: 'middle', fill: '#f8fafc' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [fadingBad])[0]).toContain('low contrast');

    const fadingBare = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [{ kind: 'text', x: 250, y: 162, lines: ['Bare'], fontSize: 36, align: 'middle', fill: '#111111' }],
    }));
    expect(checkScene(singleStage(), oneBeat(), [fadingBare])[0]).toContain('low contrast');
  });

  it('measures contrast against backing shapes drawn behind the text', () => {
    const good = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'rect', x: 100, y: 100, width: 400, height: 120, fill: '#111827' },
        { kind: 'text', x: 300, y: 170, lines: ['White on dark'], fontSize: 36, align: 'middle', fill: '#f8fafc' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [good])).toEqual([]);

    const bad = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'rect', x: 100, y: 100, width: 400, height: 120, fill: '#e5e7eb' },
        { kind: 'text', x: 300, y: 170, lines: ['White on light'], fontSize: 36, align: 'middle', fill: '#f8fafc' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [bad])).toHaveLength(1);
    expect(checkScene(singleStage(), oneBeat(), [bad])[0]).toContain('low contrast');
  });

  it('skips contrast on intentionally dimmed Elements', () => {
    const comp = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'group', id: 'main', children: [{ kind: 'text', x: 200, y: 200, lines: ['Main'], fontSize: 40, fill: '#111111' }] },
          { kind: 'group', id: 'side', children: [{ kind: 'text', x: 600, y: 200, lines: ['Side'], fontSize: 40, fill: '#666666' }] },
        ],
      }),
      {
        elements: () => [
          { id: 'main', actions: ['appear', 'hide', 'dim'] },
          { id: 'side', actions: ['appear', 'hide', 'dim'] },
        ],
      },
    );
    expect(checkScene(singleStage(), oneBeat('{demo.main dim} Focus main.'), [comp])).toEqual([]);
  });

  it('skips contrast for text directly over an uncovered picture layer, but checks text on a backing rect over it', () => {
    const overPicture = makeComponent(
      'custom/box',
      () => ({
        kind: 'text',
        x: 200,
        y: 200,
        lines: ['Overlay'],
        fontSize: 40,
        fill: '#ffffff',
      }),
      { picture: () => ({ box: { x: 0, y: 0, width: 800, height: 600 }, data: {} }) },
    );
    expect(checkScene(singleStage(), oneBeat(), [overPicture])).toEqual([]);

    const badBadge = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', x: 100, y: 120, width: 300, height: 100, fill: '#e5e7eb' },
          { kind: 'text', x: 250, y: 180, lines: ['Badge'], fontSize: 36, align: 'middle', fill: '#f8fafc' },
        ],
      }),
      { picture: () => ({ box: { x: 0, y: 0, width: 800, height: 600 }, data: {} }) },
    );
    expect(checkScene(singleStage(), oneBeat(), [badBadge])[0]).toContain('low contrast');
  });
});

describe('overlap', () => {
  it('flags overlapping text nodes beyond 4 px and allows touching/<= 4 px overlap', () => {
    const colliding = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 200, y: 200, lines: ['First'], fontSize: 40, fill: '#111111' },
        { kind: 'text', x: 220, y: 205, lines: ['Second'], fontSize: 40, fill: '#111111' },
      ],
    }));
    const [problem] = checkScene(singleStage(), oneBeat(), [colliding]);
    expect(problem).toContain('overlaps text');
    expect(problem).toContain('"First"');
    expect(problem).toContain('"Second"');

    const slight = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 200, y: 200, lines: ['One'], fontSize: 40, fill: '#111111' },
        // "One" has no descender (bottom ~201.6); "Two" top is 228 - 28.8 = 199.2 -> ~2.4 px overlap (<= 4 px).
        { kind: 'text', x: 200, y: 228, lines: ['Two'], fontSize: 40, fill: '#111111' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [slight])).toEqual([]);
  });

  it('flags text overlapping a foreign Element shape and a shape occluding text, but allows enclosing containers', () => {
    const foreign = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', id: 'card', x: 200, y: 150, width: 200, height: 100, fill: '#cbd5e1' },
          { kind: 'text', id: 'label', x: 150, y: 205, lines: ['Crosses card'], fontSize: 36, fill: '#111111' },
        ],
      }),
      {
        elements: () => [
          { id: 'card', actions: ['appear'] },
          { id: 'label', actions: ['appear'] },
        ],
      },
    );
    const [p1] = checkScene(singleStage(), oneBeat(), [foreign]);
    expect(p1).toContain('overlaps Element "demo.card"');

    const occluded = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'text', id: 'label', x: 200, y: 200, lines: ['Hidden'], fontSize: 36, fill: '#111111' },
          { kind: 'rect', id: 'cover', x: 150, y: 140, width: 300, height: 120, fill: '#333333' },
        ],
      }),
      {
        elements: () => [
          { id: 'label', actions: ['appear'] },
          { id: 'cover', actions: ['appear'] },
        ],
      },
    );
    const [p2] = checkScene(singleStage(), oneBeat(), [occluded]);
    expect(p2).toContain('overlaps Element "demo.cover"');

    const container = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', id: 'lane', x: 100, y: 100, width: 600, height: 200, fill: '#eef2f8' },
          { kind: 'text', id: 'label', x: 150, y: 210, lines: ['Inside lane'], fontSize: 36, fill: '#111111' },
        ],
      }),
      {
        elements: () => [
          { id: 'lane', actions: ['appear'] },
          { id: 'label', actions: ['appear'] },
        ],
      },
    );
    expect(checkScene(singleStage(), oneBeat(), [container])).toEqual([]);
  });

  it('ignores overprint offset clones and rim halos created by dress()', () => {
    const comp = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 400, y: 300, lines: ['42'], fontSize: 120, fontWeight: 600, tone: 1, rim: true },
      ],
    }));
    const overprintStyle: NonNullable<Scene['style']> = {
      look: SHIPPED_STYLES.overprint.look,
      letters: { body: {}, heading: {} },
      products: 'styled',
    };
    expect(checkScene(singleStage(), oneBeat(), [comp], { style: overprintStyle })).toEqual([]);
  });
});

describe('out of frame', () => {
  it('flags text leaving each Stage edge beyond 2 px, and allows <= 2 px', () => {
    const at = (x: number, y: number, align: 'start' | 'end' = 'start') =>
      makeComponent('custom/box', () => ({
        kind: 'text',
        x,
        y,
        lines: ['Edge'],
        fontSize: 40,
        align,
        fill: '#111111',
      }));
    expect(checkScene(singleStage(), oneBeat(), [at(-10, 200)])[0]).toContain('past the left edge');
    expect(checkScene(singleStage(), oneBeat(), [at(1930, 200, 'end')])[0]).toContain('past the right edge');
    expect(checkScene(singleStage(), oneBeat(), [at(200, 15)])[0]).toContain('past the top edge');
    expect(checkScene(singleStage(), oneBeat(), [at(200, 925)])[0]).toContain('past the bottom edge');
    expect(checkScene(singleStage(), oneBeat(), [at(-1, 200)])).toEqual([]);
  });

  it('does not flag off-camera text as small/overlapping when the camera focuses on another Element', () => {
    const comp = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', id: 'hero', x: 400, y: 300, width: 300, height: 200, fill: '#111827' },
          { kind: 'text', id: 'hero-label', x: 550, y: 410, lines: ['Hero'], fontSize: 48, align: 'middle', fill: '#ffffff' },
          { kind: 'text', id: 'offscreen', x: 1400, y: 410, lines: ['Tiny'], fontSize: 18, fill: '#cccccc' },
        ],
      }),
      {
        elements: () => [
          { id: 'hero', actions: ['appear', 'focus'] },
          { id: 'hero-label', actions: ['appear'] },
          { id: 'offscreen', actions: ['appear'] },
        ],
      },
    );
    expect(checkScene(singleStage(), oneBeat('{demo.hero focus 0s} Look closely.'), [comp])).toEqual([]);
  });
});

describe('empty Stage', () => {
  it('flags a Beat whose Stage stays hidden or draws nothing', () => {
    const empty = makeComponent('custom/box', () => ({ kind: 'group', children: [] }));
    const hiddenProblems = checkScene(
      `  - id: demo\n    component: custom/box\n    visible: false`,
      `      - id: quiet\n        duration: 12s`,
      [empty],
    );
    expect(hiddenProblems).toHaveLength(1);
    expect(hiddenProblems[0]).toContain('beat "quiet"');
    expect(hiddenProblems[0]).toContain('the Stage is empty');

    const blankProblems = checkScene(singleStage(), oneBeat(), [empty]);
    expect(blankProblems).toHaveLength(1);
    expect(blankProblems[0]).toContain('the Stage is empty');
  });

  it('accepts a Beat showing only a visible picture layer', () => {
    const picOnly = makeComponent('custom/box', () => ({ kind: 'group', children: [] }), {
      picture: () => ({ box: { x: 100, y: 100, width: 640, height: 360 }, data: {} }),
    });
    expect(checkScene(singleStage(), oneBeat(), [picOnly])).toEqual([]);
  });
});

describe('duplicate Element ids', () => {
  it('flags duplicate declared and drawn ids, and cannot be opted out', () => {
    const allOff: ComponentChecks = { smallText: false, contrast: false, overlap: false, outOfFrame: false };
    const dupDeclared = makeComponent(
      'custom/box',
      () => ({ kind: 'rect', x: 100, y: 100, width: 200, height: 100, fill: '#111111' }),
      {
        elements: () => [
          { id: 'same', actions: ['appear'] },
          { id: 'same', actions: ['appear'] },
        ],
        checks: allOff,
      },
    );
    const pDecl = checkScene(singleStage(), oneBeat(), [dupDeclared]);
    expect(pDecl.some((p) => p.includes('Element id "same" is declared 2 times'))).toBe(true);

    const dupDrawn = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', id: 'twice', x: 100, y: 100, width: 100, height: 100, fill: '#111111' },
          { kind: 'rect', id: 'twice', x: 300, y: 100, width: 100, height: 100, fill: '#111111' },
        ],
      }),
      { checks: allOff },
    );
    const pDrawn = checkScene(singleStage(), oneBeat(), [dupDrawn]);
    expect(pDrawn).toHaveLength(1);
    expect(pDrawn[0]).toContain('draws Element id "twice" 2 times');
  });
});

describe('Plugin opt-outs', () => {
  it('suppresses only the opted-out check at the Component level', () => {
    const smallAndLow = makeComponent(
      'custom/box',
      () => ({ kind: 'text', x: 200, y: 200, lines: ['Subtle'], fontSize: 18, fill: '#cccccc' }),
      { checks: { smallText: false } },
    );
    const p1 = checkScene(singleStage(), oneBeat(), [smallAndLow]);
    expect(p1).toHaveLength(1);
    expect(p1[0]).toContain('low contrast');

    const contrastOff = makeComponent(
      'custom/box',
      () => ({ kind: 'text', x: 200, y: 200, lines: ['Subtle'], fontSize: 18, fill: '#cccccc' }),
      { checks: { contrast: false } },
    );
    const p2 = checkScene(singleStage(), oneBeat(), [contrastOff]);
    expect(p2).toHaveLength(1);
    expect(p2[0]).toContain('18.0 px');

    const overlapOff = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'text', x: 200, y: 200, lines: ['A'], fontSize: 40, fill: '#111111' },
          { kind: 'text', x: 205, y: 205, lines: ['B'], fontSize: 40, fill: '#111111' },
          { kind: 'text', x: -50, y: 300, lines: ['Out'], fontSize: 40, fill: '#111111' },
        ],
      }),
      { checks: { overlap: false } },
    );
    const p3 = checkScene(singleStage(), oneBeat(), [overlapOff]);
    expect(p3).toHaveLength(1);
    expect(p3[0]).toContain('past the left edge');

    const outOff = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'text', x: -50, y: 300, lines: ['Bleed'], fontSize: 40, fill: '#111111' },
          { kind: 'text', x: 200, y: 200, lines: ['Small'], fontSize: 18, fill: '#111111' },
        ],
      }),
      { checks: { outOfFrame: false } },
    );
    const p4 = checkScene(singleStage(), oneBeat(), [outOff]);
    expect(p4).toHaveLength(1);
    expect(p4[0]).toContain('18.0 px');
  });

  it('skips readability checks on decorative Text and Group nodes', () => {
    const dec = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 200, y: 200, lines: ['Tiny icon text'], fontSize: 10, fill: '#dddddd', decorative: true },
        {
          kind: 'group',
          decorative: true,
          children: [{ kind: 'text', x: -20, y: 200, lines: ['Mini art'], fontSize: 8, fill: '#eeeeee' }],
        },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [dec])).toEqual([]);
  });
});

describe('etoki check CLI', () => {
  it('exits non-zero and prints planted readability faults from a Plugin', () => {
    const dir = join(work, 'cli-faults');
    const pluginDir = join(dir, 'plugins/faulty');
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    mkdirSync(pluginDir, { recursive: true });
    writeFileSync(
      join(pluginDir, 'package.json'),
      JSON.stringify({ name: 'faulty', type: 'module', etoki: { plugin: 'plugin.ts', notes: 'DIRECTOR.md' } }),
    );
    writeFileSync(join(pluginDir, 'DIRECTOR.md'), '# Faulty\n');
    writeFileSync(
      join(pluginDir, 'plugin.ts'),
      `import { defineComponent, definePlugin, z } from 'etoki';
export default definePlugin({
  name: 'faulty',
  components: [
    defineComponent({
      type: 'scene',
      params: z.object({}).strict(),
      actions: ['appear', 'hide'],
      draw: () => ({
        kind: 'group',
        children: [
          { kind: 'text', id: 'dup', x: 200, y: 200, lines: ['Small 22px'], fontSize: 22, fill: '#111111' },
          { kind: 'text', id: 'dup', x: 205, y: 205, lines: ['Low contrast'], fontSize: 40, fill: '#dddddd' },
        ],
      }),
    }),
  ],
});
`,
    );
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\nplugins:\n  - ./plugins/faulty\n');
    writeFileSync(
      join(dir, 'scripts/faults.yaml'),
      `etoki: 1
title: Faults
stage:
  - id: bad
    component: faulty/scene
    visible: true
chapters:
  - id: c
    beats:
      - id: b1
        say: Planted faults.
      - id: b2
        say: "{bad hide} Empty stage."
`,
    );

    const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'check', join(dir, 'scripts/faults.yaml')], { encoding: 'utf8' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('draws Element id "dup" 2 times');
    expect(result.stderr).toContain('22.0 px');
    expect(result.stderr).toContain('low contrast');
    expect(result.stderr).toContain('overlaps text');
    expect(result.stderr).toContain('the Stage is empty');
  });
});
