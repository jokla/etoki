/** A Movement in pixels (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';
import { boxGlb, turnedBy, type BoxNode } from './support/glb.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-movement-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const hue = ([r, , b]: Rgb): string => (r > b + 40 ? 'red' : b > r + 40 ? 'blue' : 'none');

/** A red plate, 40 × 20, so large that the camera has no reason to move, and in front of it a blue lever, 16 × 4. */
const LEVER: BoxNode[] = [
  { name: 'plate', box: [[-20, -10, -1], [20, 10, 0]], colour: [0.8, 0.02, 0.02] },
  { name: 'lever', translation: [0, 0, 1], box: [[-8, -2, 0], [8, 2, 1]], colour: [0.02, 0.05, 0.8] },
];
/** It goes up a quarter turn, and gets half as large. */
const TURN = {
  name: 'turn',
  channels: [
    { node: 'lever', path: 'rotation' as const, times: [0, 1], values: [[0, 0, 0, 1], turnedBy([0, 0, 1], 90)] },
    { node: 'lever', path: 'scale' as const, times: [0, 1], values: [[1, 1, 1], [0.5, 0.5, 0.5]] },
  ],
};

it('draws a Part turned and sized, in the same bytes each time, and exactly as before once it is back', async () => {
  const beat = (id: string, cue: string) => `{ id: ${id}, say: "${cue} Look at this.", hold: 2s, snapshot: true }`;
  const render = (name: string) => {
    const root = join(work, name);
    const script = assemblyProject(root, { shapes: boxGlb(LEVER, [TURN]), model: 'views: { front: { from: [0, 0, 1] } }\n', beats: [beat('closed', '{device view front 0s}'), beat('turned', '{device play turn}'), beat('again', '{device play turn back}')] });
    const { stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), 'render', script, '--out', join(root, 'out')], { encoding: 'utf8' });
    expect(stderr).toBe('');
    return (file: string) => readFileSync(join(root, 'out', file));
  };
  const [one, two] = [render('one'), render('two')];
  expect(two('device.mp4').equals(one('device.mp4'))).toBe(true);
  expect(one('snapshots/again.png').equals(one('snapshots/closed.png'))).toBe(true);

  // The plate is about 263 × 131 around (160, 76), so 1 in the file is 6.6 pixels: to the lever's end and side, whole and halved.
  const points = [[160, 76], [200, 76], [120, 76], [160, 96], [160, 56], [160, 116], [160, 36], [170, 76], [150, 76]] as const;
  const colours = async (id: string) => (await imagePixelsAt(join(work, `one/out/snapshots/${id}.png`), points)).map(hue);
  expect(await colours('closed')).toEqual(['blue', 'blue', 'blue', 'red', 'red', 'red', 'red', 'blue', 'blue']);
  expect(await colours('turned')).toEqual(['blue', 'red', 'red', 'blue', 'blue', 'red', 'red', 'red', 'red']);
}, 240_000);
