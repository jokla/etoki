/** What an Assembly without Movements looks like, to the byte (seam B): the hashes are of what Etoki drew before it had Movements. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-unchanged-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const BEATS = [
  '{ id: open, say: "{device explode} {right xray} Look at {device label} this.", hold: 2s, snapshot: true }',
  '{ id: seen, say: "{right view} Look at this.", hold: 1s, snapshot: true }',
  '{ id: shut, say: "{device view side} Look {device assemble} at {device orbit} this.", hold: 2s, snapshot: true }',
];

it.each([
  ['in its original look', '{ background: "#20486c" }', ['5a0d596e67b5da6e', 'e253f40ac70ff1a8', 'b9401395e4c4771f', 'bdad7ed162960740']],
  ['in a Style', '{ style: blueprint }', ['13fddcf608b781da', '3f658289078e7461', 'aac0859610b392a1', 'a971e8d1e64c7f5e']],
])('an Assembly without Movements is drawn in the same bytes as ever %s', (name, theme, hashes) => {
  const root = join(work, name.replaceAll(' ', '-'));
  const script = assemblyProject(root, { theme, beats: BEATS, model: 'views: { side: { from: [1, 0.4, 0.4] } }\n' });
  const { stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), 'render', script, '--only', 'video,snapshots', '--out', join(root, 'out')], { encoding: 'utf8' });
  expect(stderr).toBe('');
  expect(['device.mp4', 'snapshots/open.png', 'snapshots/seen.png', 'snapshots/shut.png'].map((file) => createHash('sha256').update(readFileSync(join(root, 'out', file))).digest('hex').slice(0, 16))).toEqual(hashes);
}, 240_000);
