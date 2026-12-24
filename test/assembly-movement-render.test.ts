/** A Movement in pixels (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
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
  const beat = (id: string, cue: string) => `{ id: ${id}, say: "${cue} Look at this.", hold: 1s, snapshot: true }`;
  const render = (name: string) => {
    const root = join(work, name);
    const script = assemblyProject(root, { shapes: boxGlb(LEVER, [TURN]), model: 'views: { front: { from: [0, 0, 1] } }\n', beats: [beat('closed', '{device view front 0s}'), beat('turned', '{device play turn}'), beat('again', '{device play turn back}')] });
    const { stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), 'render', script, '--only', 'video,snapshots', '--out', join(root, 'out')], { encoding: 'utf8' });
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

/** The plate, far behind a flap that hangs on its upper edge and turns up around it, and a peg that grows. Seen from the front, 640 × 360. */
const FLAP: BoxNode[] = [
  { name: 'plate', box: [[-20, -10, -1], [20, 10, 0]], colour: [0.5, 0.5, 0.5] },
  { name: 'flap', translation: [-10, 6, 4], box: [[-6, -12, 0], [6, 0, 1]], colour: [0.5, 0.5, 0.5] },
  { name: 'peg', translation: [10, 0, 0], box: [[-2, -2, 0], [2, 2, 2]], colour: [0.5, 0.5, 0.5] },
];
const OPEN = {
  name: 'open',
  channels: [
    { node: 'flap', path: 'rotation' as const, times: [0, 1], values: [[0, 0, 0, 1], turnedBy([0, 0, 1], 45)] },
    { node: 'peg', path: 'scale' as const, times: [0, 1], values: [[1, 1, 1], [2, 2, 1]] },
  ],
};

describe.each([['with lines', 'diorama', true], ['without outlines', 'plain', false]])('in a Style %s', (_, style, lines) => {
  it('a Part turned and sized has its faces, lines, tone and shadow where it is, and all is as before once it is back', async () => {
    const root = join(work, style);
    const beat = (id: string, cue: string) => `{ id: ${id}, say: "${cue} Look at this.", hold: 2s, snapshot: true }`;
    const model = 'views: { front: { from: [0, 0, 1] } }\nperspective: false\nparts:\n  plate: { from: [plate], tone: 1 }\n  flap: { from: [flap], tone: 2 }\n  peg: { from: [peg], tone: 3 }\n';
    const script = assemblyProject(root, { shapes: boxGlb(FLAP, [OPEN]), model, theme: `{ style: ${style} }`, size: [640, 360], beats: [beat('closed', '{device view front 0s}'), beat('open', '{device play open}'), beat('again', '{device play open back}')] });
    const err = await new Promise((done) => {
      const child = spawn(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), 'snapshot', script, '--out', join(root, 'out')]);
      let said = '';
      child.stderr.on('data', (data) => (said += data));
      child.on('close', () => done(said));
    });
    expect(err).toBe('');
    const file = (id: string) => join(root, 'out/snapshots', `${id}.png`);
    expect(readFileSync(file('again')).equals(readFileSync(file('closed')))).toBe(true);

    // Open, 1 in the file is 13 pixels and the plate's middle is at (320, 154). The flap is 12 wide and hangs by (-10, 6),
    // so turned by 45° its middle is at (245, 131), and its corners are 110 pixels from there: up, down, left and right.
    const at = (id: string, points: readonly (readonly [number, number])[]) => imagePixelsAt(file(id), points);
    const [plate, middle, up, down, left, right, wasFlap, peg, pegCorner, shadow, edge] = (await at('open', [[90, 60], [245, 131], [245, 35], [245, 227], [149, 131], [341, 131], [120, 60], [450, 154], [492, 112], [300, 230], [300, 76]])) as [Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb];
    const apart = (a: Rgb, b: Rgb) => Math.hypot(...a.map((x, i) => x - b[i]!));
    for (const tip of [up, down, left, right]) expect(apart(tip, middle)).toBeLessThan(6);
    expect(apart(wasFlap, plate)).toBeLessThan(6);
    expect(apart(middle, plate)).toBeGreaterThan(80);
    expect(apart(pegCorner, peg)).toBeLessThan(6);
    expect(apart(peg, plate)).toBeGreaterThan(80);
    // Its shadow falls on the plate below it to the right, turned with it.
    expect(shadow[2]).toBeLessThan(plate[2] - 20);
    // Half way along its upper right side there is a line, or none.
    if (lines) expect(Math.max(...edge)).toBeLessThan(120);
    else expect(Math.min(apart(edge, middle), apart(edge, plate))).toBeLessThan(80);
    // No stripes on it: every tenth of the way across, both ways, the same colour.
    const across = Array.from({ length: 81 }, (_, i): [number, number] => [(i % 9) - 4, Math.floor(i / 9) - 4]).map(([u, v]): [number, number] => [245 + (u + v) * 11, 131 + (u - v) * 11]);
    for (const [i, colour] of (await at('open', across)).entries()) expect(apart(colour, middle), `at ${across[i]!.join()}`).toBeLessThan(6);
  }, 120_000);
});
