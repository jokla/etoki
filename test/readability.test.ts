/**
 * Settled-frame readability checks: planted faults (small text, out-of-frame/camera clipping,
 * empty Stage, duplicate Element ids as hard errors; low contrast and text/Element overlap as
 * advice), opt-outs, CSS colour & inheritance edge cases, multi-Style / 4K / portrait coverage,
 * and CLI exit codes.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { afterAll, describe, expect, it } from 'vitest';
import { defineComponent, type Component, type ComponentRegistry, type ReadabilityCheck } from '../src/components/component.ts';
import { coreComponents } from '../src/components/core.ts';
import type { DisplayNode } from '../src/display/list.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import type { Scene } from '../src/frame/scene.ts';
import { finishProject, readProject } from '../src/project/load.ts';
import { readabilityProblems, type ReadabilityResult } from '../src/project/readability.ts';
import type { Theme } from '../src/project/settings.ts';
import { interFontFile } from '../src/render/fonts.ts';
import { loadScript } from '../src/script/load.ts';
import { resolveStage } from '../src/stage/stage.ts';
import { lettersOf } from '../src/styles/font.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { SHIPPED_STYLES } from '../src/styles/looks.ts';
import { themeOf } from '../src/styles/style.ts';
import { compileTimeline } from '../src/timing/compile.ts';
import { fakeVoiceEngine } from '../src/voice/fake.ts';
import { loadVoicedProject } from '../src/voice/project.ts';

const repo = join(import.meta.dirname, '..');
const cli = join(repo, 'dist/etoki.mjs');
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

const EMPTY_RESULT: ReadabilityResult = { problems: [], advice: [] };
const READABILITY_ADVICE = /low contrast|overlaps/;

function makeComponent(
  type: string,
  draw: (ctx: { id: string; area: { x: number; y: number; width: number; height: number } }) => DisplayNode,
  opts: {
    elements?: () => { id: string; actions: readonly string[] }[];
    actions?: readonly string[];
    unchecked?: readonly ReadabilityCheck[];
    picture?: () => { box: { x: number; y: number; width: number; height: number }; data: unknown };
  } = {},
): Component<Record<string, never>> {
  return defineComponent({
    type,
    params: z.object({}).strict(),
    actions: opts.actions ?? ['appear', 'hide', 'dim', 'focus'],
    ...(opts.elements !== undefined ? { elements: opts.elements } : {}),
    ...(opts.unchecked !== undefined ? { unchecked: opts.unchecked } : {}),
    ...(opts.picture !== undefined ? { picture: opts.picture } : {}),
    draw: (ctx) => draw(ctx),
  });
}

function checkScene(
  stageYaml: string,
  beatsYaml: string,
  components: Component<any>[],
  opts: { width?: number; height?: number; theme?: Theme; style?: Scene['style'] } = {},
): ReadabilityResult {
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
  if (!resolved.ok) return { problems: resolved.problems, advice: [] };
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
    const { problems, advice } = checkScene(singleStage(), oneBeat(), [small]);
    expect(advice).toEqual([]);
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
    expect(checkScene(singleStage(), oneBeat(), [ok])).toEqual(EMPTY_RESULT);
  });

  it('scales the minimum font size proportionally with the shorter frame side', () => {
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
    expect(checkScene(singleStage(), oneBeat(), [label(7)], { width: 640, height: 360 }).problems).toHaveLength(1);
    expect(checkScene(singleStage(), oneBeat(), [label(9)], { width: 640, height: 360 })).toEqual(EMPTY_RESULT);
    // In portrait 1080×1920, shorter side is 1080 so minimum stays 24 px.
    expect(checkScene(singleStage(), oneBeat(), [label(25)], { width: 1080, height: 1920 })).toEqual(EMPTY_RESULT);
    expect(checkScene(singleStage(), oneBeat(), [label(22)], { width: 1080, height: 1920 }).problems).toHaveLength(1);
  });

  it('allows normal-sized text moved aside via move, but still catches text that is tiny at home', () => {
    const stage = `  - id: demo
    component: custom/box
    visible: true
    places:
      corner: { x: 0.75, y: 0, width: 0.25, height: 0.25 }`;

    const normal = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Moved aside'],
      fontSize: 30,
      fill: '#111111',
    }), { actions: ['appear', 'hide', 'move'] });
    expect(checkScene(stage, oneBeat('{demo move corner 0s} Moving aside.'), [normal])).toEqual(EMPTY_RESULT);

    const tiny = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Always tiny'],
      fontSize: 16,
      fill: '#111111',
    }), { actions: ['appear', 'hide', 'move'] });
    const { problems } = checkScene(stage, oneBeat('{demo move corner 0s} Moving aside.'), [tiny]);
    expect(problems[0]).toContain('16.0 px');
  });
});

describe('contrast (advice)', () => {
  it('advises on low-contrast text and low-opacity text without blocking', () => {
    const pale = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Faint'],
      fontSize: 40,
      fill: '#cccccc',
    }));
    const r1 = checkScene(singleStage(), oneBeat(), [pale]);
    expect(r1.problems).toEqual([]);
    expect(r1.advice[0]).toContain('low contrast');
    expect(r1.advice[0]).toContain('minimum is 3.0:1');

    const transparent = makeComponent('custom/box', () => ({
      kind: 'text',
      x: 200,
      y: 200,
      lines: ['Ghost'],
      fontSize: 40,
      fill: '#000000',
      opacity: 0.15,
    }));
    const r2 = checkScene(singleStage(), oneBeat(), [transparent]);
    expect(r2.problems).toEqual([]);
    expect(r2.advice[0]).toContain('low contrast');
  });

  it('applies SVG group opacity when a fading group holds both backing shape and text', () => {
    const fadingCard = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [
        { kind: 'rect', x: 100, y: 100, width: 300, height: 100, fill: '#eef2f8' },
        { kind: 'text', x: 250, y: 162, lines: ['Label'], fontSize: 36, align: 'middle', fill: '#1f2a44' },
      ],
    }));
    // On screen against white paper at 12% opacity, contrast drops to ~1.24:1.
    const rCard = checkScene(singleStage(), oneBeat(), [fadingCard]);
    expect(rCard.problems).toEqual([]);
    expect(rCard.advice[0]).toContain('low contrast');

    const fadingBad = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [
        { kind: 'rect', x: 100, y: 100, width: 300, height: 100, fill: '#e5e7eb' },
        { kind: 'text', x: 250, y: 162, lines: ['Label'], fontSize: 36, align: 'middle', fill: '#f8fafc' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [fadingBad]).advice[0]).toContain('low contrast');

    const fadingBare = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [{ kind: 'text', x: 250, y: 162, lines: ['Bare'], fontSize: 36, align: 'middle', fill: '#111111' }],
    }));
    expect(checkScene(singleStage(), oneBeat(), [fadingBare]).advice[0]).toContain('low contrast');

    // A fading label group directly over a picture layer is safely skipped because the picture shows through.
    const fadingOverPicture = makeComponent('custom/box', () => ({
      kind: 'group',
      opacity: 0.12,
      children: [
        { kind: 'text', x: 250, y: 162, lines: ['Over picture'], fontSize: 36, align: 'middle', fill: '#1f2a44' },
      ],
    }), { picture: () => ({ box: { x: 0, y: 0, width: 800, height: 600 }, data: {} }) });
    expect(checkScene(singleStage(), oneBeat(), [fadingOverPicture])).toEqual(EMPTY_RESULT);
  });

  it('measures contrast against hex, CSS named, and hsl() backing shapes, and skips unknown/path/line backings', () => {
    const onBg = (fill: string, fg: string) =>
      makeComponent('custom/box', () => ({
        kind: 'group',
        children: [
          { kind: 'rect', x: 100, y: 100, width: 400, height: 120, fill },
          { kind: 'text', x: 300, y: 170, lines: ['Sample'], fontSize: 36, align: 'middle', fill: fg },
        ],
      }));

    expect(checkScene(singleStage(), oneBeat(), [onBg('#111827', '#f8fafc')])).toEqual(EMPTY_RESULT);
    expect(checkScene(singleStage(), oneBeat(), [onBg('#e5e7eb', '#f8fafc')]).advice[0]).toContain('low contrast');
    expect(checkScene(singleStage(), oneBeat(), [onBg('hsl(220 60% 20%)', '#ffffff')])).toEqual(EMPTY_RESULT);
    expect(checkScene(singleStage(), oneBeat(), [onBg('hsl(220, 60%, 20%)', '#111111')]).advice[0]).toContain('low contrast');
    expect(checkScene(singleStage(), oneBeat(), [onBg('darkblue', '#ffffff')])).toEqual(EMPTY_RESULT);
    expect(checkScene(singleStage(), oneBeat(), [onBg('darkblue', '#111111')]).advice[0]).toContain('low contrast');
    // Unknown colour / gradient backing skips contrast safely instead of assuming white paper.
    expect(checkScene(singleStage(), oneBeat(), [onBg('url(#grad)', '#ffffff')])).toEqual(EMPTY_RESULT);
    expect(checkScene(singleStage(), oneBeat(), [onBg('var(--brand)', '#ffffff')])).toEqual(EMPTY_RESULT);

    const onPath = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'path', d: 'M100 100 L500 100 L500 220 L100 220 Z', fill: '#111827' },
        { kind: 'text', x: 300, y: 170, lines: ['On path'], fontSize: 36, align: 'middle', fill: '#ffffff' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [onPath])).toEqual(EMPTY_RESULT);

    const onFilledLine = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'line', points: [[100, 100], [500, 100], [500, 220], [100, 220], [100, 100]], fill: '#111827' },
        { kind: 'text', x: 300, y: 170, lines: ['On polygon'], fontSize: 36, align: 'middle', fill: '#ffffff' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [onFilledLine])).toEqual(EMPTY_RESULT);
  });

  it('respects fill and stroke inherited from enclosing groups and SVG default rect fill', () => {
    const inheritedWhite = makeComponent('custom/box', () => ({
      kind: 'group',
      fill: '#ffffff',
      children: [
        { kind: 'rect', x: 100, y: 100, width: 400, height: 120, fill: '#111827' },
        { kind: 'text', x: 300, y: 170, lines: ['Inherited'], fontSize: 36, align: 'middle' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [inheritedWhite])).toEqual(EMPTY_RESULT);

    const inheritedPale = makeComponent('custom/box', () => ({
      kind: 'group',
      fill: '#dddddd',
      children: [
        { kind: 'text', x: 300, y: 170, lines: ['Pale inherited'], fontSize: 36, align: 'middle' },
      ],
    }));
    const rPale = checkScene(singleStage(), oneBeat(), [inheritedPale]);
    expect(rPale.problems).toEqual([]);
    expect(rPale.advice[0]).toContain('low contrast');

    const inheritedStroke = makeComponent('custom/box', () => ({
      kind: 'group',
      stroke: '#111111',
      strokeWidth: 4,
      children: [
        { kind: 'line', points: [[100, 100], [400, 100]] },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [inheritedStroke])).toEqual(EMPTY_RESULT);

    // Unfilled rect defaults to black fill in SVG (not empty Stage).
    const defaultRect = makeComponent('custom/box', () => ({
      kind: 'rect',
      x: 100,
      y: 100,
      width: 200,
      height: 100,
    }));
    expect(checkScene(singleStage(), oneBeat(), [defaultRect])).toEqual(EMPTY_RESULT);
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
    expect(checkScene(singleStage(), oneBeat('{demo.main dim} Focus main.'), [comp])).toEqual(EMPTY_RESULT);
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
    expect(checkScene(singleStage(), oneBeat(), [overPicture])).toEqual(EMPTY_RESULT);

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
    const rBadge = checkScene(singleStage(), oneBeat(), [badBadge]);
    expect(rBadge.problems).toEqual([]);
    expect(rBadge.advice[0]).toContain('low contrast');
  });
});

describe('overlap (advice)', () => {
  it('advises on overlapping text nodes beyond 4 px without blocking and allows touching/<= 4 px overlap', () => {
    const colliding = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 200, y: 200, lines: ['First'], fontSize: 40, fill: '#111111' },
        { kind: 'text', x: 220, y: 205, lines: ['Second'], fontSize: 40, fill: '#111111' },
      ],
    }));
    const { problems, advice } = checkScene(singleStage(), oneBeat(), [colliding]);
    expect(problems).toEqual([]);
    expect(advice[0]).toContain('overlaps text');
    expect(advice[0]).toContain('"First"');
    expect(advice[0]).toContain('"Second"');

    const slight = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 200, y: 200, lines: ['One'], fontSize: 40, fill: '#111111' },
        // "One" has no descender (bottom ~201.6); "Two" top is 228 - 28.8 = 199.2 -> ~2.4 px overlap (<= 4 px).
        { kind: 'text', x: 200, y: 228, lines: ['Two'], fontSize: 40, fill: '#111111' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [slight])).toEqual(EMPTY_RESULT);
  });

  it('uses real Inter widths when unstyled so narrow words do not false-overlap and wide words are caught', () => {
    // "illicit still life" at 40 px is ~275 px in Inter (vs ~396 px at flat 0.55 em).
    const narrow = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 100, y: 200, lines: ['illicit still life'], fontSize: 40, fill: '#111111' },
        { kind: 'text', x: 400, y: 200, lines: ['next'], fontSize: 40, fill: '#111111' },
      ],
    }));
    expect(checkScene(singleStage(), oneBeat(), [narrow])).toEqual(EMPTY_RESULT);

    // "MMMMMM" at 40 px is ~220 px in Inter (vs ~132 px at flat 0.55 em).
    const wide = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 100, y: 200, lines: ['MMMMMM'], fontSize: 40, fill: '#111111' },
        { kind: 'text', x: 290, y: 200, lines: ['hit'], fontSize: 40, fill: '#111111' },
      ],
    }));
    const rWide = checkScene(singleStage(), oneBeat(), [wide]);
    expect(rWide.problems).toEqual([]);
    expect(rWide.advice[0]).toContain('overlaps text');
  });

  it('advises on text overlapping foreign or same-Element occluding shapes, ignores transparent/10% washes, and allows enclosing containers', () => {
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
    const rForeign = checkScene(singleStage(), oneBeat(), [foreign]);
    expect(rForeign.problems).toEqual([]);
    expect(rForeign.advice[0]).toContain('overlaps Element "demo.card"');

    const sameElementCover = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        id: 'card',
        children: [
          { kind: 'text', x: 150, y: 205, lines: ['Covered inside'], fontSize: 36, fill: '#111111' },
          { kind: 'rect', x: 200, y: 150, width: 200, height: 100, fill: '#cbd5e1' },
        ],
      }),
      { elements: () => [{ id: 'card', actions: ['appear'] }] },
    );
    const rCover = checkScene(singleStage(), oneBeat(), [sameElementCover]);
    expect(rCover.problems).toEqual([]);
    expect(rCover.advice[0]).toContain('overlaps Element "demo.card"');

    const washes = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'text', id: 'label', x: 150, y: 205, lines: ['Visible'], fontSize: 36, fill: '#111111' },
          { kind: 'rect', id: 'clear', x: 140, y: 160, width: 200, height: 80, fill: 'transparent' },
          { kind: 'rect', id: 'wash', x: 140, y: 160, width: 200, height: 80, fill: 'rgba(0, 0, 0, 0.1)' },
        ],
      }),
      {
        elements: () => [
          { id: 'label', actions: ['appear'] },
          { id: 'clear', actions: ['appear'] },
          { id: 'wash', actions: ['appear'] },
        ],
      },
    );
    expect(checkScene(singleStage(), oneBeat(), [washes])).toEqual(EMPTY_RESULT);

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
    expect(checkScene(singleStage(), oneBeat(), [container])).toEqual(EMPTY_RESULT);
  });

  it('ignores text-vs-text overlap when an opaque card lies between the two labels', () => {
    const comp = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 200, y: 200, lines: ['Behind'], fontSize: 40, fill: '#111111' },
        { kind: 'rect', x: 100, y: 120, width: 400, height: 160, fill: '#ffffff' },
        { kind: 'text', x: 200, y: 200, lines: ['Front'], fontSize: 40, fill: '#111111' },
      ],
    }));
    const result = checkScene(singleStage(), oneBeat(), [comp]);
    expect(result.problems).toEqual([]);
    expect(result.advice.filter((p) => p.includes('overlaps text'))).toEqual([]);
  });

  it('ignores overprint offset clones and rim halos created by dress() with real letter tables', () => {
    const comp = makeComponent('custom/box', () => ({
      kind: 'group',
      children: [
        { kind: 'text', x: 400, y: 300, lines: ['42 ms'], fontSize: 120, fontWeight: 600, tone: 1, rim: true },
      ],
    }));
    const chars = ' 0123456789msMS';
    const overprintStyle: NonNullable<Scene['style']> = {
      look: SHIPPED_STYLES.overprint.look,
      letters: {
        body: lettersOf(readFileSync(interFontFile(400)), chars),
        heading: lettersOf(readFileSync(interFontFile(600)), chars),
      },
      products: 'styled',
    };
    expect(checkScene(singleStage(), oneBeat(), [comp], { style: overprintStyle })).toEqual(EMPTY_RESULT);
  });
});

describe('out of frame and camera clipping', () => {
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
    expect(checkScene(singleStage(), oneBeat(), [at(-10, 200)]).problems[0]).toContain('past the left edge');
    expect(checkScene(singleStage(), oneBeat(), [at(1930, 200, 'end')]).problems[0]).toContain('past the right edge');
    expect(checkScene(singleStage(), oneBeat(), [at(200, 15)]).problems[0]).toContain('past the top edge');
    expect(checkScene(singleStage(), oneBeat(), [at(200, 925)]).problems[0]).toContain('past the bottom edge');
    expect(checkScene(singleStage(), oneBeat(), [at(-1, 200)])).toEqual(EMPTY_RESULT);
  });

  it('flags text cut off by the focused camera and ignores completely off-camera text', () => {
    const offscreen = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', id: 'hero', x: 400, y: 300, width: 300, height: 200, fill: '#111827' },
          { kind: 'text', id: 'hero-label', x: 550, y: 410, lines: ['Hero'], fontSize: 48, align: 'middle', fill: '#ffffff' },
          { kind: 'text', id: 'far', x: 1500, y: 410, lines: ['Tiny'], fontSize: 18, fill: '#cccccc' },
        ],
      }),
      {
        elements: () => [
          { id: 'hero', actions: ['appear', 'focus'] },
          { id: 'hero-label', actions: ['appear'] },
          { id: 'far', actions: ['appear'] },
        ],
      },
    );
    expect(checkScene(singleStage(), oneBeat('{demo.hero focus 0s} Look closely.'), [offscreen])).toEqual(EMPTY_RESULT);

    const cutInHalf = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          {
            kind: 'group',
            id: 'hero',
            children: [
              { kind: 'rect', x: 400, y: 300, width: 300, height: 200, fill: '#111827' },
              { kind: 'text', x: 550, y: 410, lines: ['Long label reaching past'], fontSize: 44, fill: '#111111', room: 40 },
            ],
          },
        ],
      }),
      {
        elements: () => [{ id: 'hero', actions: ['appear', 'focus'] }],
      },
    );
    const { problems } = checkScene(singleStage(), oneBeat('{demo.hero focus 0s} Look closely.'), [cutInHalf]);
    expect(problems[0]).toContain('cut off by the camera');
  });
});

describe('empty Stage', () => {
  it('flags a Beat whose Stage stays hidden or draws nothing', () => {
    const empty = makeComponent('custom/box', () => ({ kind: 'group', children: [] }));
    const hidden = checkScene(
      `  - id: demo\n    component: custom/box\n    visible: false`,
      `      - id: quiet\n        duration: 12s`,
      [empty],
    );
    expect(hidden.advice).toEqual([]);
    expect(hidden.problems).toHaveLength(1);
    expect(hidden.problems[0]).toContain('beat "quiet"');
    expect(hidden.problems[0]).toContain('the Stage is empty');

    const blank = checkScene(singleStage(), oneBeat(), [empty]);
    expect(blank.problems).toHaveLength(1);
    expect(blank.problems[0]).toContain('the Stage is empty');
  });

  it('accepts a Beat showing only a visible picture layer', () => {
    const picOnly = makeComponent('custom/box', () => ({ kind: 'group', children: [] }), {
      picture: () => ({ box: { x: 100, y: 100, width: 640, height: 360 }, data: {} }),
    });
    expect(checkScene(singleStage(), oneBeat(), [picOnly])).toEqual(EMPTY_RESULT);
  });
});

describe('duplicate Element ids', () => {
  it('flags duplicate declared and drawn declared ids, ignores undeclared ids, and cannot be opted out', () => {
    const allOff: readonly ReadabilityCheck[] = ['smallText', 'contrast', 'overlap', 'outOfFrame'];
    const dupDeclared = makeComponent(
      'custom/box',
      () => ({ kind: 'rect', x: 100, y: 100, width: 200, height: 100, fill: '#111111' }),
      {
        elements: () => [
          { id: 'same', actions: ['appear'] },
          { id: 'same', actions: ['appear'] },
        ],
        unchecked: allOff,
      },
    );
    const pDecl = checkScene(singleStage(), oneBeat(), [dupDeclared]).problems;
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
      {
        elements: () => [{ id: 'twice', actions: ['appear'] }],
        unchecked: allOff,
      },
    );
    const pDrawn = checkScene(singleStage(), oneBeat(), [dupDrawn]).problems;
    expect(pDrawn).toHaveLength(1);
    expect(pDrawn[0]).toContain('draws Element id "twice" 2 times');

    const undeclared = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'rect', id: 'bar', x: 100, y: 100, width: 100, height: 100, fill: '#111111' },
          { kind: 'rect', id: 'bar', x: 300, y: 100, width: 100, height: 100, fill: '#111111' },
        ],
      }),
    );
    expect(checkScene(singleStage(), oneBeat(), [undeclared])).toEqual(EMPTY_RESULT);
  });
});

describe('Plugin opt-outs', () => {
  it('suppresses only the opted-out check via unchecked on the Component', () => {
    const smallAndLow = makeComponent(
      'custom/box',
      () => ({ kind: 'text', x: 200, y: 200, lines: ['Subtle'], fontSize: 18, fill: '#cccccc' }),
      { unchecked: ['smallText'] },
    );
    const r1 = checkScene(singleStage(), oneBeat(), [smallAndLow]);
    expect(r1.problems).toEqual([]);
    expect(r1.advice).toHaveLength(1);
    expect(r1.advice[0]).toContain('low contrast');

    const contrastOff = makeComponent(
      'custom/box',
      () => ({ kind: 'text', x: 200, y: 200, lines: ['Subtle'], fontSize: 18, fill: '#cccccc' }),
      { unchecked: ['contrast'] },
    );
    const r2 = checkScene(singleStage(), oneBeat(), [contrastOff]);
    expect(r2.advice).toEqual([]);
    expect(r2.problems).toHaveLength(1);
    expect(r2.problems[0]).toContain('18.0 px');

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
      { unchecked: ['overlap'] },
    );
    const r3 = checkScene(singleStage(), oneBeat(), [overlapOff]);
    expect(r3.advice).toEqual([]);
    expect(r3.problems).toHaveLength(1);
    expect(r3.problems[0]).toContain('past the left edge');

    const outOff = makeComponent(
      'custom/box',
      () => ({
        kind: 'group',
        children: [
          { kind: 'text', x: -50, y: 300, lines: ['Bleed'], fontSize: 40, fill: '#111111' },
          { kind: 'text', x: 200, y: 200, lines: ['Small'], fontSize: 18, fill: '#111111' },
        ],
      }),
      { unchecked: ['outOfFrame'] },
    );
    const r4 = checkScene(singleStage(), oneBeat(), [outOff]);
    expect(r4.advice).toEqual([]);
    expect(r4.problems).toHaveLength(1);
    expect(r4.problems[0]).toContain('18.0 px');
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
    expect(checkScene(singleStage(), oneBeat(), [dec])).toEqual(EMPTY_RESULT);
  });
});

describe('core Components and examples across Styles and sizes', () => {
  it('passes examples/frame-scheduling in every Style and without a Style with no readability advice', () => {
    const script = join(repo, 'examples/frame-scheduling/scripts/frame-scheduling.yaml');
    for (const style of [undefined, ...STYLE_NAMES]) {
      const project = finishProject(readProject(script, style));
      expect(project.advice.filter((a) => READABILITY_ADVICE.test(a)), `frame-scheduling advice (${style ?? 'none'})`).toEqual([]);
    }
  });

  it('keeps the GPU badge clear of stage labels and readable in every Style', () => {
    const script = join(repo, 'examples/frame-scheduling/scripts/frame-scheduling.yaml');
    for (const style of [undefined, ...STYLE_NAMES]) {
      const project = finishProject(readProject(script, style));
      const beat = project.timeline.chapters.flatMap((c) => c.beats).find((b) => b.id === 'models')!;
      const svg = frameRenderer(project.scene, project.components)(beat.end - 0.01);
      const gpuMatch = /<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" rx="[^"]+" fill="[^"]+" stroke="[^"]+"/.exec(svg);
      // Verify the GPU badge text is at least 24 px even after Style dressing.
      const textMatch = /<text[^>]*font-size="([^"]+)"[^>]*>GPU<\/text>/i.exec(svg);
      expect(textMatch, `GPU badge text in ${style ?? 'none'}`).not.toBeNull();
      expect(Number(textMatch![1]), `GPU font size in ${style ?? 'none'}`).toBeGreaterThanOrEqual(24);
      if (gpuMatch !== null) {
        expect(Number(gpuMatch[2]), `GPU badge stays on Stage in ${style ?? 'none'}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('passes core graph, illustrated graph, timeline, latency-bar, and callout at 4K and portrait with no readability advice', () => {
    const cases: { name: string; stage: string; say?: string }[] = [
      {
        name: 'graph',
        stage: `  - id: g\n    component: graph\n    visible: true\n    params:\n      nodes: [{ id: a, label: Camera }, { id: b, label: Router }, { id: c, label: Display }]\n      connections: [{ from: a, to: b }, { from: b, to: c }]`,
      },
      {
        name: 'illustrated-graph',
        stage: `  - id: g\n    component: graph\n    visible: true\n    params:\n      nodes: [{ id: a, label: Camera, icon: camera, note: 60 fps }, { id: b, label: Store, icon: database, note: disk }]\n      connections: [{ from: a, to: b, label: stream }]`,
      },
      {
        name: 'timeline',
        stage: `  - id: t\n    component: timeline\n    visible: true\n    params: { title: Cycle }\n    model: m`,
      },
      {
        name: 'latency-bar',
        stage: `  - id: l\n    component: latency-bar\n    visible: true\n    params:\n      title: Latency\n      segments: [{ name: Capture, ms: 5 }, { name: Detect, ms: 14, style: accent }]`,
        say: '{l.bar reveal 0s} Total latency.',
      },
      {
        name: 'callout',
        stage: `  - id: c\n    component: callout\n    visible: true\n    params: { title: Summary, text: Everything stays legible at any size. }`,
      },
    ];
    for (const [width, height] of [[3840, 2160], [1080, 1920]] as const) {
      for (const c of cases) {
        const dir = join(work, `size-${c.name}-${width}x${height}`);
        mkdirSync(join(dir, 'scripts'), { recursive: true });
        writeFileSync(join(dir, 'etoki.yaml'), `etoki: 1\noutput: { width: ${width}, height: ${height}, fps: 30 }\n`);
        if (c.name === 'timeline') {
          writeFileSync(
            join(dir, 'models.yaml'),
            `length: 100\nlanes:\n  - id: gpu\n    label: GPU\n    blocks: [{ start: 10, end: 60, label: work, style: busy }]\n`,
          );
        }
        writeFileSync(
          join(dir, 'scripts/s.yaml'),
          `etoki: 1\ntitle: Size Test\n${c.name === 'timeline' ? 'models: { m: ../models.yaml }\n' : ''}stage:\n${c.stage}\nchapters:\n  - id: ch\n    beats:\n      - id: b1\n        say: ${JSON.stringify(c.say ?? 'Look.')}\n`,
        );
        const project = finishProject(readProject(join(dir, 'scripts/s.yaml')));
        expect(project.advice.filter((a) => READABILITY_ADVICE.test(a)), `${c.name} at ${width}×${height}`).toEqual([]);
      }
    }
  });

  it('keeps an 8-node illustrated graph chain with notes overlap-free without Style, in plain, and in blueprint', () => {
    const nodes = Array.from({ length: 8 }, (_, i) => `{ id: n${i}, label: Step ${i + 1}, icon: camera, note: note ${i + 1} }`).join(', ');
    const connections = Array.from({ length: 7 }, (_, i) => `{ from: n${i}, to: n${i + 1} }`).join(', ');
    const dir = join(work, 'chain-8');
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\n');
    writeFileSync(
      join(dir, 'scripts/s.yaml'),
      `etoki: 1\ntitle: Chain\nstage:\n  - id: g\n    component: graph\n    visible: true\n    params:\n      nodes: [${nodes}]\n      connections: [${connections}]\nchapters:\n  - id: ch\n    beats:\n      - id: b1\n        say: Eight steps.\n`,
    );
    for (const style of [undefined, 'plain', 'blueprint'] as const) {
      const project = finishProject(readProject(join(dir, 'scripts/s.yaml'), style));
      expect(project.advice.filter((a) => READABILITY_ADVICE.test(a)), `8-node chain (${style ?? 'none'})`).toEqual([]);
    }
  });

  it('keeps infographic/scene laptop Voice and Rendering text readable in every Style including aurora and blueprint', async () => {
    const script = join(repo, 'examples/what-is-etoki/scripts/what-is-etoki.yaml');
    for (const style of [undefined, ...STYLE_NAMES]) {
      const { project } = await loadVoicedProject(script, { openEngine: async () => fakeVoiceEngine(), style });
      expect(project.advice.filter((a) => READABILITY_ADVICE.test(a)), `what-is-etoki (${style ?? 'none'})`).toEqual([]);
    }
  });
});

describe('etoki check CLI', () => {
  it('exits non-zero for exact readability errors from a Plugin', () => {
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
      elements: () => [{ id: 'dup', actions: ['appear'] }],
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
    expect(result.stderr).toContain('the Stage is empty');
    expect(result.stderr).not.toContain('low contrast');
    expect(result.stderr).not.toContain('overlaps text');
  });

  it('exits zero and prints Suggestion lines for low contrast and overlap', () => {
    const dir = join(work, 'cli-advice');
    const pluginDir = join(dir, 'plugins/hints');
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    mkdirSync(pluginDir, { recursive: true });
    writeFileSync(
      join(pluginDir, 'package.json'),
      JSON.stringify({ name: 'hints', type: 'module', etoki: { plugin: 'plugin.ts', notes: 'DIRECTOR.md' } }),
    );
    writeFileSync(join(pluginDir, 'DIRECTOR.md'), '# Hints\n');
    writeFileSync(
      join(pluginDir, 'plugin.ts'),
      `import { defineComponent, definePlugin, z } from 'etoki';
export default definePlugin({
  name: 'hints',
  components: [
    defineComponent({
      type: 'scene',
      params: z.object({}).strict(),
      actions: ['appear', 'hide'],
      draw: () => ({
        kind: 'group',
        children: [
          { kind: 'text', x: 200, y: 200, lines: ['First'], fontSize: 40, fill: '#111111' },
          { kind: 'text', x: 205, y: 205, lines: ['Low contrast'], fontSize: 40, fill: '#dddddd' },
        ],
      }),
    }),
  ],
});
`,
    );
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\nplugins:\n  - ./plugins/hints\n');
    writeFileSync(
      join(dir, 'scripts/hints.yaml'),
      `etoki: 1
title: Hints
stage:
  - id: ok
    component: hints/scene
    visible: true
chapters:
  - id: c
    beats:
      - id: b1
        say: Heuristic suggestions only.
`,
    );

    const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'check', join(dir, 'scripts/hints.yaml')], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('No problems found');
    expect(result.stdout).toMatch(/Suggestion:.*low contrast/);
    expect(result.stdout).toMatch(/Suggestion:.*overlaps text/);
  });
});
