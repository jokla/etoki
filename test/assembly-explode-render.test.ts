/** An Assembly that comes apart, in pixels (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-explode-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

it('shows an Assembly open, and exactly as before once it is assembled', () => {
  const beat = (id: string, cue: string) => `{ id: ${id}, say: "${cue} Look at this.", hold: 2s, snapshot: true }`;
  const script = assemblyProject(work, { beats: [beat('closed', ''), beat('open', '{device explode}'), beat('again', '{device assemble}')] });
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), 'snapshot', script, '--out', join(work, 'out')], { encoding: 'utf8' });
  expect(result.stderr).toBe('');
  const [closed, open, again] = ['closed', 'open', 'again'].map((id) => readFileSync(join(work, `out/snapshots/${id}.png`)));
  expect(open!.equals(closed!)).toBe(false);
  expect(again!.equals(closed!)).toBe(true);
}, 120_000);
