/** Assemblies written as code end to end (seam B): through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject, plugin3d } from './support/assembly.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';
import { TOWER } from './support/code.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-code-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const hue = ([r, g, b]: Rgb): string => {
  const [first, second] = [r, g, b].sort((x, y) => y - x) as [number, number, number];
  return first - second < 40 ? 'none' : first === r ? 'red' : first === g ? 'green' : 'blue';
};

const project = (root: string, plugin?: string) =>
  assemblyProject(root, { shapes: Buffer.from(TOWER), file: 'device.ts', ...(plugin !== undefined ? { plugin } : {}), model: 'views:\n  front: { from: [0, 0, 1] }\n', beats: ['{ id: look, say: "{device view front 0.1s} Look at this.", hold: 1s, snapshot: true }'] });

/** A video would show nothing more: the Presentation holds the prepared Model, and what a Model gives is drawn as one from a GLB is. */
const ONLY = ['--only', 'presentation,snapshots'];

describe('an Assembly written as code', () => {
  const root = join(work, 'first');
  beforeAll(() => {
    const render = etoki('render', project(root), '--out', join(root, 'out'), ...ONLY);
    expect(render.err).toBe('');
    expect(render.status).toBe(0);
  }, 120_000);

  it('is drawn, each Part in its own colour', async () => {
    const seen = (await imagePixelsAt(join(root, 'out/snapshots/look.png'), POINTS)).map(hue);
    expect(seen).toEqual(['red', 'green']);
  });
  const POINTS = [[130, 135], [190, 60]] as const;

  it('gives the same bytes when prepared and rendered again', () => {
    const again = join(work, 'again');
    expect(etoki('render', project(again), '--out', join(again, 'out'), ...ONLY).err).toBe('');
    for (const file of ['device.html', 'snapshots/look.png']) expect(readFileSync(join(again, 'out', file)).equals(readFileSync(join(root, 'out', file))), file).toBe(true);
  }, 120_000);

  it('leaves nothing of the code or of the CAD libraries in any output', () => {
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => /^(out|\.etoki)\/.*\.\w+$/.test(f));
    expect(files).toEqual(expect.arrayContaining(['out/device.html', 'out/snapshots/look.svg']));
    for (const file of files) expect(readFileSync(join(root, file), 'latin1'), file).not.toMatch(/replicad|occt|open ?cascade|xcaf|makeBox|defineParts/i);
  });
});

describe('without replicad', () => {
  // The Plugin as it is installed elsewhere, next to every package but replicad and its kernel.
  const elsewhere = join(work, 'elsewhere');
  const plugin = join(elsewhere, '3d');
  beforeAll(() => {
    cpSync(plugin3d, plugin, { recursive: true, filter: (path) => !path.includes('node_modules') });
    const installed = join(import.meta.dirname, '../node_modules');
    mkdirSync(join(elsewhere, 'node_modules'));
    for (const name of readdirSync(installed)) if (!/^replicad/.test(name) && !name.startsWith('.')) symlinkSync(join(installed, name), join(elsewhere, 'node_modules', name));
  });

  it('code is an error with the command that installs it', () => {
    const { status, err } = etoki('check', project(join(work, 'code'), plugin));
    expect(status).toBe(1);
    expect(err).toContain('models/device.yaml: ../assets/device.ts: Parts written as code need replicad, which is not installed; run "npm install replicad@1 replicad-opencascadejs@1" where the 3D Plugin is installed');
  });

  it('a GLB works', () => {
    expect(etoki('check', assemblyProject(join(work, 'glb'), { plugin }))).toMatchObject({ status: 0, err: '' });
  });
});
