import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FootageFrame } from '../src/components/footage.ts';
import { frameRenderer, layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';
import { pixelsAt } from './support/pixels.ts';

const fixtures = join(import.meta.dirname, 'fixtures');
const footage = join(fixtures, 'footage/scripts/footage.yaml');
const states = join(fixtures, 'footage/scripts/states.yaml');
const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-footage-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const cueTime = (script: string, target: string, action: string) =>
  loadProject(script).timeline.chapters.flatMap((c) => c.beats).flatMap((b) => b.cues).find((c) => c.target === target && c.action === action)!.time;
const settled = (script: string, beatId: string) => {
  const project = loadProject(script);
  return settledTime(project.timeline.chapters.flatMap((c) => c.beats).find((b) => b.id === beatId)!, project.scene.output.fps);
};

/** A copy of the fixture project with its footage Script changed. */
function edited(name: string, change: (script: string) => string): string {
  const dir = join(work, name);
  cpSync(join(fixtures, 'footage'), dir, { recursive: true });
  const file = join(dir, 'scripts/footage.yaml');
  writeFileSync(file, change(readFileSync(file, 'utf8')));
  return file;
}
const problemsOf = (script: string): string[] => {
  try {
    loadProject(script);
  } catch (error) {
    if (error instanceof ProjectError) return [...error.problems];
    throw error;
  }
  return [];
};

describe('frame layers', () => {
  const layersAt = (script: string, time: number) => layerRenderer(loadProject(script).scene)(time);
  const picture = (script: string, time: number) => layersAt(script, time).find((l): l is PictureLayer => l.kind === 'picture');

  it('gives a stage without pictures as one layer, the same SVG as the frame function', () => {
    for (const script of ['one-beat/scripts/one-beat.yaml', 'graph/scripts/graph.yaml', 'areas/scripts/areas.yaml']) {
      const { scene } = loadProject(join(fixtures, script));
      for (const time of [0, 0.5, 1.3]) expect(layerRenderer(scene)(time)).toEqual([{ kind: 'svg', svg: frameRenderer(scene)(time) }]);
    }
  });

  it('puts the picture between the background and the shapes listed after it, with the caption band last', () => {
    const layers = layersAt(footage, settled(footage, 'a') - 1);
    expect(layers.map((l) => l.kind)).toEqual(['svg', 'picture', 'svg']);
    const [below, , above] = layers as [{ svg: string }, PictureLayer, { svg: string }];
    expect(below.svg).toContain('fill="#ffffff"');
    expect(below.svg).not.toContain('caption-band');
    expect(below.svg).not.toContain('data-etoki-id="note"');
    expect(above.svg).toContain('data-etoki-id="note"');
    expect(above.svg).toMatch(/data-etoki-role="caption-band".*<text.*<\/g><\/svg>$/);
    // Only the lowest layer has the background, or it would cover the picture.
    expect(above.svg).not.toContain('<rect width="640" height="360"');
  });

  it('keeps shapes listed before the picture under it', () => {
    const script = edited('under', (s) => s.replace(/stage:\n/, 'stage:\n  - { id: under, component: callout, area: { width: 0.5 }, params: { text: Under } }\n').replace('visible: true', 'area: { x: 0.5, width: 0.5 }\n    visible: true'));
    const layers = layersAt(script, 0.1) as [{ svg: string }, PictureLayer, { svg: string }];
    expect(layers[0].svg).toContain('data-etoki-id="under"');
    expect(layers[2].svg).not.toContain('data-etoki-id="under"');
  });

  it('stands on the first frame until the first play, then plays at normal speed, at any time in any order', () => {
    const play = cueTime(footage, 'clip', 'play');
    const { scene } = loadProject(footage);
    const layers = layerRenderer(scene);
    const clipTime = (time: number) => ((layers(time).find((l) => l.kind === 'picture') as PictureLayer).data as FootageFrame).time;
    expect(clipTime(play + 1.5)).toBeCloseTo(1.5, 6);
    expect(clipTime(0)).toBe(0);
    expect(clipTime(play + 0.25)).toBeCloseTo(0.25, 6);
    expect(clipTime(play)).toBe(0);
  });

  it('gives the picture the opacity of appear, hide and dim, and leaves it out while hidden', () => {
    expect(picture(states, settled(states, 'before'))).toBeUndefined();
    expect(picture(states, cueTime(states, 'clip', 'appear') + 0.2)?.opacity).toBeCloseTo(0.5, 6);
    expect(picture(states, settled(states, 'shown'))?.opacity).toBe(1);
    expect(picture(states, settled(states, 'dimmed'))?.opacity).toBeCloseTo(0.3, 6);
    expect(picture(states, settled(states, 'cleared'))?.opacity).toBe(1);
    expect(picture(states, settled(states, 'hidden'))).toBeUndefined();
  });

  it('moves the picture with the camera, inside the stage', () => {
    expect(picture(states, settled(states, 'shown'))).toMatchObject({ box: { x: 320, y: 153, width: 320, height: 153 }, clip: { x: 0, y: 0, width: 640, height: 306 } });
    // Focused with a quarter of its size around it, it fills two thirds of the stage, centred.
    const { box } = picture(states, settled(states, 'focused'))!;
    expect(box.x).toBeCloseTo(640 / 6, 3);
    expect(box.y).toBeCloseTo(306 / 6, 3);
    expect(box.width).toBeCloseTo((640 * 2) / 3, 3);
  });
});

describe('checking Footage', () => {
  it('names a file that does not exist, and where it looked', () => {
    const script = edited('missing', (s) => s.replace('frame-numbers', 'nothing'));
    expect(problemsOf(script)).toEqual(['scripts/footage.yaml: stage "clip": params.file: file "../assets/nothing.mp4" not found (looked for assets/nothing.mp4)']);
  });

  it('lets shapes lie over the video but not under it', () => {
    expect(problemsOf(footage)).toEqual([]);
    const script = edited('hidden-note', (s) => {
      const clip = /  - id: clip[\s\S]*?mp4 }\n/.exec(s)![0];
      return s.replace(clip, '').replace('chapters:', `${clip}chapters:`);
    });
    expect(problemsOf(script)).toEqual([expect.stringContaining('"clip" is drawn over "note", which is on screen in the same place; list "note" after "clip" in the stage')]);
  });
});

/** The bundled CLI, end to end, in the pinned browser. */
describe('rendering Footage', () => {
  const render = (script: string, out: string, ...args: string[]) => spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', join(work, out), '--only', 'video,clips', ...args], { encoding: 'utf8' });
  // The 16:9 clip fits the 640 by 306 stage whole: 544 wide, 48 from the left; its 8 columns are 68 wide.
  const columns = Array.from({ length: 8 }, (_, bit) => [48 + 68 * (bit + 0.5), 60] as const);

  beforeAll(() => {
    const result = render(footage, 'first');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }, 60_000);

  it('shows the expected frame of the clip in every output frame, with the callout over it', async () => {
    const play = cueTime(footage, 'clip', 'play');
    // The callout's card starts at the middle of the stage's lower half; its top left corner area is plain card colour.
    const card = [200, 220] as const;
    const frames = await pixelsAt(join(work, 'first/footage.mp4'), [...columns, card]);
    const shown = frames.map((f) => columns.reduce((n, _, bit) => n + (f[bit]![0] > 127 ? 2 ** bit : 0), 0));
    const expected = frames.map((_, i) => Math.min(59, Math.max(0, Math.floor((i / 30 - play) * 30 + 0.03))));
    expect(shown).toEqual(expected);
    // The clip must have both played and ended, or this proves little.
    expect(expected).toContain(1);
    expect(expected.filter((n) => n === 59).length).toBeGreaterThan(3);
    // #eef2f8, the card's colour, once the note is in.
    const [r, g, b] = frames.at(-1)![columns.length]!;
    expect(Math.abs(r - 0xee) + Math.abs(g - 0xf2) + Math.abs(b - 0xf8)).toBeLessThan(15);
  }, 60_000);

  it('gives byte-identical files on a second render', () => {
    expect(render(footage, 'second').status).toBe(0);
    for (const file of ['footage.mp4', '01-intro.mp4', '01-intro.png']) {
      expect(readFileSync(join(work, 'second', file)).equals(readFileSync(join(work, 'first', file))), file).toBe(true);
    }
  }, 60_000);

  it('shows appear, dim, focus and hide in the pixels', async () => {
    expect(render(states, 'states', '--no-captions').status).toBe(0);
    // The middle of the clip's own area, and the middle of the stage, which only the focused clip reaches.
    const frames = await pixelsAt(join(work, 'states/states.mp4'), [[480, 230], [300, 140]]);
    const grey = (beat: string, point: number) => frames[Math.floor(settled(states, beat) * 30)]![point]![0];
    const near = (value: number, wanted: number) => expect(Math.abs(value - wanted), `${value} is not near ${wanted}`).toBeLessThan(6);
    near(grey('before', 0), 255);
    near(grey('shown', 0), 0);
    near(grey('shown', 1), 255);
    near(grey('dimmed', 0), 255 * 0.7);
    near(grey('cleared', 0), 0);
    near(grey('focused', 1), 0);
    near(grey('hidden', 1), 255);
  }, 60_000);

  it('says how to convert a file that is not H.264 MP4', () => {
    const script = edited('not-mp4', (s) => s);
    writeFileSync(join(work, 'not-mp4/assets/frame-numbers.mp4'), 'not a video');
    const result = render(script, 'refused');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Footage "../assets/frame-numbers.mp4" is not an MP4 with H.264 video; convert it with: ffmpeg');
  }, 60_000);
});
