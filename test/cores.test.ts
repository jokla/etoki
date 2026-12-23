/** The machine's number of processor cores does not change a video's bytes (seam B): the bundled CLI, held to some cores with `taskset`. */
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { dependsOnCores, usableCores } from '../src/render/cores.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-cores-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const cores = usableCores();

/** The one-beat fixture at a size that Chromium encodes with several cores. */
const script = join(work, 'scripts/one-beat.yaml');
cpSync(join(import.meta.dirname, 'fixtures/one-beat'), work, { recursive: true });
writeFileSync(join(work, 'etoki.yaml'), 'etoki: 1\noutput: { width: 1280, height: 720, fps: 10 }\n');

/** Render on the cores `on`, or, without them, on all with no `taskset` to be found. */
async function render(name: string, on?: string) {
  const out = join(work, name);
  const command = [process.execPath, cli, 'render', script, '--only', 'video', '--out', out];
  const [file, ...args] = on === undefined ? command : ['taskset', '-c', on, ...command];
  const { stdout, stderr } = await promisify(execFile)(file!, args, { env: on === undefined ? { ...process.env, PATH: '/nonexistent' } : process.env });
  return { video: readFileSync(join(out, 'one-beat.mp4')), said: stdout + stderr };
}

describe.skipIf(cores === undefined || availableParallelism() < 2)('a video', () => {
  it('has the same bytes on one core as on all of them, every time', async () => {
    const [one, all, again] = await Promise.all([render('one', /^\d+/.exec(cores!)![0]), render('all', cores!), render('again', cores!)]);
    expect(all.video.equals(one.video)).toBe(true);
    expect(again.video.equals(one.video)).toBe(true);
    expect(all.said).not.toMatch(/processor cores/);
  });

  it('comes with a warning where the number of cores cannot be kept out of it', async () => {
    const { said } = await render('without');
    expect(said).toMatch(/depend on this machine's number of processor cores/);
  });
});

it('only frames from 640×480 on are cut by the number of cores', () => {
  expect(dependsOnCores(320, 180)).toBe(false);
  expect(dependsOnCores(640, 480)).toBe(true);
});
