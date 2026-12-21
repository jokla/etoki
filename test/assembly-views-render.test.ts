/** What views do to the picture (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { project as toArea, type Camera } from '../plugins/3d/src/camera.ts';
import { assemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-views-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const BACKGROUND: Rgb = [0x20, 0x48, 0x6c];
const green = ([r, g, b]: Rgb) => g - Math.max(r, b);
const red = ([r, g, b]: Rgb) => r - Math.max(g, b);

describe('a Part behind another one', () => {
  /** A red lid hides a green board from the front. */
  const shapes: BoxNode[] = [
    { name: 'lid', box: [[-10, -5, 4], [10, 5, 6]], colour: [0.8, 0.02, 0.02] },
    { name: 'board', box: [[-4, -3, -5], [4, 3, -3]], colour: [0.02, 0.6, 0.02] },
  ];
  const BEATS = { before: '{device view front}', viewed: '{board view}', turned: '{device orbit half 1s}', after: '{device view front}' };
  /** By Beat, the colours in the middle of the picture and near its top. */
  let seen: Record<string, Rgb[]>;
  let script: string;
  beforeAll(async () => {
    const root = join(work, 'line');
    script = assemblyProject(root, {
      shapes,
      model: 'views: { front: { from: [0, 0, 1] } }\n',
      beats: Object.entries(BEATS).map(([id, cue]) => `{ id: ${id}, say: ${JSON.stringify(`${cue} Look at this.`)}, hold: 2s, snapshot: true }`),
    });
    expect(etoki('snapshot', script, '--out', join(root, 'out')).err).toBe('');
    seen = Object.fromEntries(await Promise.all(Object.keys(BEATS).map(async (id) => [id, await imagePixelsAt(join(root, `out/snapshots/${id}.png`), [[160, 77], [160, 3]])] as const)));
  }, 120_000);

  it('is seen once it is viewed, and the one in front is back afterwards', () => {
    expect(red(seen['before']![0]!)).toBeGreaterThan(60);
    expect(green(seen['viewed']![0]!)).toBeGreaterThan(50);
    expect(seen['after']).toEqual(seen['before']);
  });

  it('is seen from behind after an orbit half round', () => {
    expect(green(seen['turned']![0]!)).toBeGreaterThan(50);
  });

  it('is drawn where the camera, as plain data, says it is', async () => {
    const { project } = await loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
    const { box, data } = layerRenderer(project.scene)(project.scene.timeline.chapters[0]!.beats[2]!.end - 0.01).find((l): l is PictureLayer => l.kind === 'picture')! as PictureLayer & { data: { camera: Camera } };
    // Seen from behind, the back of the board and its edges: 2% inside is green, 2% outside is not.
    const { min, max } = (project.scene.models['device'] as { parts: { name: string; box: { min: Vec3; max: Vec3 } }[] }).parts.find((p) => p.name === 'board')!.box;
    const at = (x: number, y: number) => toArea(data.camera, box, [x, y, min[2]])!;
    const [w, h] = [max[0] - min[0], max[1] - min[1]].map((size) => size * 0.04) as [number, number];
    const inside = [at(min[0] + w, min[1] + h), at(max[0] - w, max[1] - h)];
    const outside = [at(min[0] - w, 0), at(0, max[1] + h)];
    const colours = await imagePixelsAt(join(work, 'line/out/snapshots/turned.png'), [...inside, ...outside].map(({ x, y }) => [Math.round(x), Math.round(y)] as const));
    for (const colour of colours.slice(0, 2)) expect(green(colour)).toBeGreaterThan(50);
    for (const colour of colours.slice(2)) expect(green(colour)).toBeLessThan(20);
    expect(seen['turned']![1]).toEqual(BACKGROUND);
  });
});
