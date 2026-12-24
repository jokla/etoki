/** Assemblies from STEP files end to end (seam B): through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject, plugin3d } from './support/assembly.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';
import { stepFile, type StepAssembly, type StepPart } from './support/step.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-step-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const hue = ([r, g, b]: Rgb): string => {
  const [first, second] = [r, g, b].sort((x, y) => y - x) as [number, number, number];
  return first - second < 40 ? 'none' : first === r ? (g - b > 60 ? 'yellow' : 'red') : first === g ? 'green' : 'blue';
};

/** A red slab with the same green post on both ends of it, one as it is and one turned; z up, 100 × 40 × 20. */
const post: StepPart = { name: 'post', colour: [0, 0.8, 0], box: [40, 10, 10] };
const SEESAW: StepAssembly = {
  name: 'Seesaw',
  first: { name: 'slab', colour: [0.9, 0, 0], box: [100, 40, 10] },
  rest: [
    { name: 'near', of: post, at: [0, 0, 10] },
    { name: 'far', of: post, at: [100, 0, 10], quarter: true },
  ],
};

/** A video would show nothing more: the Presentation holds the prepared Model, and what a Model gives is drawn as one from a GLB is. */
const ONLY = ['--only', 'presentation,snapshots'];

describe('an Assembly from a STEP file', () => {
  const root = join(work, 'first');
  const project = async (root: string) =>
    assemblyProject(root, {
      shapes: await stepFile(SEESAW),
      file: 'device.step',
      model: 'views:\n  front: { from: [0, 0, 1] }\n',
      beats: ['plain', 'painted'].map((id) => `{ id: ${id}, say: "${id === 'plain' ? '{device view front 0.1s}' : '{near colour yellow}'} Look at this.", hold: 1s, snapshot: true }`),
    });
  beforeAll(async () => {
    const render = etoki('render', await project(root), '--out', join(root, 'out'), ...ONLY);
    expect(render.err).toBe('');
    expect(render.status).toBe(0);
  }, 120_000);

  /** Seen from the front: on the slab, on the near post, between the posts and on the far one. */
  const seen = async (beat: string) => (await imagePixelsAt(join(root, `out/snapshots/${beat}.png`), POINTS)).map(hue);
  const POINTS = [[160, 85], [110, 60], [180, 60], [283, 60]] as const;

  it('stands upright, with repeated Parts each in their own place', async () => {
    expect(await seen('plain')).toEqual(['red', 'green', 'none', 'green']);
  });

  it('changes one of its repeated Parts without the other', async () => {
    expect(await seen('painted')).toEqual(['red', 'yellow', 'none', 'green']);
  });

  it('gives the same bytes when prepared and rendered again', async () => {
    const again = join(work, 'again');
    expect(etoki('render', await project(again), '--out', join(again, 'out'), ...ONLY).err).toBe('');
    for (const file of ['device.html', 'snapshots/plain.png']) expect(readFileSync(join(again, 'out', file)).equals(readFileSync(join(root, 'out', file))), file).toBe(true);
  }, 120_000);

  it('leaves nothing of the CAD library in any output', () => {
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => /^(out|\.etoki)\/.*\.\w+$/.test(f));
    expect(files).toEqual(expect.arrayContaining(['out/device.html', 'out/snapshots/plain.svg', 'out/snapshots/plain.excalidraw']));
    for (const file of files) expect(readFileSync(join(root, file), 'latin1'), file).not.toMatch(/occt|open ?cascade|xcaf/i);
  });
});

describe('without occt-wasm', () => {
  // The Plugin as it is installed elsewhere, next to every package but occt-wasm.
  const elsewhere = join(work, 'elsewhere');
  const plugin = join(elsewhere, '3d');
  beforeAll(() => {
    cpSync(plugin3d, plugin, { recursive: true, filter: (path) => !path.includes('node_modules') });
    const installed = join(import.meta.dirname, '../node_modules');
    mkdirSync(join(elsewhere, 'node_modules'));
    for (const name of readdirSync(installed)) if (name !== 'occt-wasm' && !name.startsWith('.')) symlinkSync(join(installed, name), join(elsewhere, 'node_modules', name));
  });

  it('a STEP file is an error with the command that installs it', async () => {
    const { status, err } = etoki('check', assemblyProject(join(work, 'step'), { shapes: await stepFile(SEESAW), file: 'device.step', plugin }));
    expect(status).toBe(1);
    expect(err).toContain('models/device.yaml: ../assets/device.step: reading a STEP file needs occt-wasm, which is not installed; run "npm install occt-wasm@5" where the 3D Plugin is installed');
  });

  it('a GLB works', () => {
    expect(etoki('check', assemblyProject(join(work, 'glb'), { plugin }))).toMatchObject({ status: 0, err: '' });
  });
});
