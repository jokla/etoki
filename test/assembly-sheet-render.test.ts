/** `etoki parts` end to end, in the bundled CLI and the pinned browser (seam B). */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { assemblyProject, BLOCKS } from './support/assembly.ts';
import { boxGlb } from './support/glb.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-sheet-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const etoki = (...args: string[]) => {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
};
const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe('etoki parts', () => {
  it('writes a picture and a list with the same numbers, and reads the second time from the cache', () => {
    const root = join(work, 'a');
    assemblyProject(root, { model: 'parts:\n  centre: { from: [middle], label: Centre block }\n' });
    const first = etoki('parts', join(root, 'models/device.yaml'));
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    expect(first.stdout).toMatch(/\| 1 \| centre \(Centre block\) \| Part \| 12 × 10 × 10 m \| 12 \|/);
    expect(first.stdout).toMatch(/\| 2 \| left \| unclaimed \|/);
    expect(first.stdout).toMatch(/\| 3 \| right \| unclaimed \|/);
    const png = readFileSync(join(root, 'out/parts/device/part-sheet.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(size(png)[0]).toBe(1600);
    expect(existsSync(join(root, 'out/parts/device/parts.md'))).toBe(true);
    // Nothing of the sheet is in what is drawn from a Script.
    expect(etoki('parts', join(root, 'models/device.yaml')).stdout).toContain('(from the cache)');
  });

  it('lists the Movements of the file with their lengths, and what is wrong with one that cannot be played', () => {
    const root = join(work, 'c');
    const slide = (name: string, node: string, seconds: number, from = 0) => ({ name, channels: [{ node, path: 'translation' as const, times: [0, seconds], values: [[from, 0, 0], [0, 5, 0]] }] });
    assemblyProject(root, { shapes: boxGlb(BLOCKS, [slide('Open Lid', 'left', 2.5), slide('jump', 'right', 1, 3)]) });
    const { stdout, stderr } = etoki('parts', join(root, 'models/device.yaml'));
    expect(stderr).toBe('');
    expect(stdout).toMatch(/Movements in the file, for the Cue "play"[^\n]*:\n- open-lid: 2\.5 s\n- jump: cannot be played: the Part "right" would jump as it starts/);
    const none = join(work, 'd');
    assemblyProject(none);
    expect(etoki('parts', join(none, 'models/device.yaml')).stdout).not.toContain('Movements');
  });

  it('says what is wrong with a Model instead of writing a sheet', () => {
    const root = join(work, 'b');
    assemblyProject(root, { model: 'parts:\n  centre: { from: [Midle] }\n' });
    const result = etoki('parts', join(root, 'models/device.yaml'));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/"Midle" matches nothing/);
    writeFileSync(join(root, 'models/other.yaml'), 'type: nope/thing\n');
    expect(etoki('parts', join(root, 'models/other.yaml')).stderr).toMatch(/not a Model type of a Plugin/);
  });
});
