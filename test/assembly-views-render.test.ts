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

describe('a camera without perspective', () => {
  /** Two equal blocks, the red one far in front of the blue one; from the front, side by side. */
  const PAIR: BoxNode[] = [
    { name: 'near', box: [[-10, -4, 6], [-2, 4, 8]], colour: [0.8, 0.02, 0.02] },
    { name: 'far', box: [[2, -4, -8], [10, 4, -6]], colour: [0.02, 0.05, 0.8] },
  ];
  /** One Part: a small block far in front of the face of a large one, with nothing between them but depth. */
  const STEP: BoxNode[] = [
    { name: 'front', box: [[-4, -4, 8], [4, 4, 10]], colour: [0.5, 0.5, 0.5] },
    { name: 'back', box: [[-10, -8, -10], [10, 8, -8]], colour: [0.5, 0.5, 0.5] },
  ];
  const front = 'perspective: false\nviews: { front: { from: [0, 0, 1] } }\n';
  const beats = ['{ id: look, say: "{device view front 0s} Look at this.", snapshot: true }'];
  const [WIDTH, HEIGHT] = [640, 360];
  const still = (name: string, options: Parameters<typeof assemblyProject>[1]) => {
    const script = assemblyProject(join(work, name), { model: front, beats, size: [WIDTH, HEIGHT], ...options });
    expect(etoki('snapshot', script, '--out', join(work, name, 'out')).err).toBe('');
    return join(work, name, 'out/snapshots/look.png');
  };
  const line = (length: number, at: (i: number) => [number, number]) => Array.from({ length }, (_, i) => at(i));

  /** The first and last pixel of a line that differ from the first one, which is the background. */
  async function extent(file: string, points: [number, number][], background?: Rgb): Promise<[number, number]> {
    const colours = await imagePixelsAt(file, points);
    const behind = background ?? colours[0]!;
    const differs = colours.map((colour) => Math.hypot(...colour.map((x, i) => x - behind[i]!)) > 40);
    return [differs.indexOf(true), differs.lastIndexOf(true)];
  }

  it.each([
    ['in the original look', 'flat-original', undefined],
    ['in a Style', 'flat-styled', '{ style: transit }'],
  ])('draws equal Parts at different depths at the same size, %s', async (_, name, theme) => {
    const file = still(name, { shapes: PAIR, ...(theme !== undefined ? { theme } : {}) });
    const colours = await imagePixelsAt(file, line(WIDTH, (x) => [x, 154]));
    const half = (from: number) => line(WIDTH / 2, (x) => [from + x, 154]);
    const [left, right] = [await extent(file, half(0), colours[0]), await extent(file, half(WIDTH / 2), colours[0])];
    const width = ([first, last]: [number, number]) => last - first + 1;
    // Each is 0.4 of the whole, which takes up 0.86 of the picture's width; with perspective they differ by some 40 pixels.
    expect(width(left)).toBeGreaterThan(200);
    expect(Math.abs(width(left) - width(right))).toBeLessThanOrEqual(2);
    const [a, b] = [await extent(file, line(300, (y) => [left[0] + 50, y]), colours[0]), await extent(file, line(300, (y) => [WIDTH / 2 + right[0] + 50, y]), colours[0])];
    expect(Math.abs(width(a) - width(b))).toBeLessThanOrEqual(2);

    // And the camera, as plain data, puts each block where it is drawn, as labels need. A Style draws lines around it.
    if (theme !== undefined) return;
    const { project } = await loadVoicedProject(join(work, name, 'scripts/device.yaml'), { openEngine: async () => expect.fail('opened a voice engine') });
    const { box, data } = layerRenderer(project.scene)(project.scene.timeline.chapters[0]!.beats[0]!.end - 0.01).find((l): l is PictureLayer => l.kind === 'picture')! as PictureLayer & { data: { camera: Camera } };
    const { parts } = project.scene.models['device'] as { parts: { box: { min: Vec3; max: Vec3 } }[] };
    for (const [i, [first, last]] of [left, right].entries()) {
      const { min, max } = parts[i]!.box;
      const offset = i * (WIDTH / 2);
      expect(Math.abs(toArea(data.camera, box, [min[0], 0, max[2]])!.x - (offset + first))).toBeLessThan(2);
      expect(Math.abs(toArea(data.camera, box, [max[0], 0, max[2]])!.x - (offset + last + 1))).toBeLessThan(2);
    }
  }, 120_000);

  it('draws the line where one face of a Part stands before another, in a Style', async () => {
    const file = still('flat-step', { shapes: STEP, model: `${front}parts: { block: { from: [front, back] } }\n`, theme: '{ style: transit }' });
    // Across the left edge of the small block, which is 0.3 of the picture's height from its middle.
    const across = await imagePixelsAt(file, line(120, (i) => [190 + i, 154]));
    const face = across[0]!;
    expect(Math.max(...across.map((colour) => Math.hypot(...colour.map((x, i) => x - face[i]!))))).toBeGreaterThan(60);
  }, 120_000);

  it('draws a flat face without lines on it, however thin its triangles are, in a Style', async () => {
    const plate: BoxNode[] = [{ name: 'plate', slivers: 1500, box: [[-10, -6, -2], [10, 6, 2]], colour: [0.5, 0.5, 0.5] }];
    const file = still('flat-slivers', { shapes: plate, model: 'perspective: false\nviews: { front: { from: [0.62, 0.39, 0.68] } }\n', theme: '{ style: plain }' });
    // Every pixel of a square on the front face, which is to the left as the plate is seen from the right.
    const face = await imagePixelsAt(file, Array.from({ length: 100 * 100 }, (_, i) => [230 + (i % 100), 110 + Math.floor(i / 100)]));
    const odd = face.filter((colour) => Math.max(...colour.map((x, i) => Math.abs(x - face[0]![i]!))) > 3);
    expect(odd).toEqual([]);
  }, 120_000);
});
