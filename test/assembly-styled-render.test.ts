/** Assemblies in a Style in what Etoki writes (seam B): the bundled CLI, drawn in software at 320×180. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHIPPED_STYLES } from '../src/styles/looks.ts';
import { toneOf } from '../src/styles/look.ts';
import { assemblyProject } from './support/assembly.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';
import { screenProject } from './support/screen.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-styled-render-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]): Promise<{ status: number | null; out: string; err: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args]);
    let [out, err] = ['', ''];
    child.stdout.on('data', (data) => (out += data));
    child.stderr.on('data', (data) => (err += data));
    child.on('close', (status) => done({ status, out, err }));
  });
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const distance = (a: Rgb, b: Rgb) => Math.hypot(...a.map((x, i) => x - b[i]!));

const BEATS = ['{ id: whole, say: Look at this., snapshot: true }', '{ id: gone, say: "Now {left hide} {middle xray} it changes.", hold: 1s, snapshot: true }'];
/** In front of the red, the green and the blue block, and beside them. */
const [LEFT, MIDDLE, RIGHT, BESIDE] = [[62, 80], [160, 80], [255, 80], [8, 8]] as const;

describe('blocks in a Style', () => {
  const { look } = SHIPPED_STYLES.papercut;
  const seen: Record<string, Record<string, Rgb[]>> = {};
  beforeAll(async () => {
    const projects = {
      styled: assemblyProject(join(work, 'styled'), { beats: BEATS, theme: '{ style: papercut }' }),
      again: assemblyProject(join(work, 'again'), { beats: BEATS, theme: '{ style: papercut }' }),
      original: assemblyProject(join(work, 'original'), { beats: BEATS, theme: '{ style: papercut, products: original }' }),
    };
    await Promise.all(
      Object.entries(projects).map(async ([name, script]) => {
        const result = await etoki('snapshot', script, '--out', join(work, name, 'out'));
        expect(result.err).toBe('');
        seen[name] = {};
        for (const beat of ['whole', 'gone']) seen[name]![beat] = await imagePixelsAt(join(work, name, `out/snapshots/${beat}.png`), [LEFT, MIDDLE, RIGHT, BESIDE]);
      }),
    );
  }, 120_000);

  it('have the colours of its tones, not of the file, on its paper', () => {
    const { whole } = seen['styled']!;
    [1, 2, 3].forEach((tone, i) => {
      const from = [1, 2, 3].map((other) => distance(whole![i]!, rgb(toneOf(look, other))));
      expect(from.indexOf(Math.min(...from)), `block ${i + 1}: ${whole![i]}`).toBe(tone - 1);
      expect(Math.min(...from)).toBeLessThan(70);
    });
    expect(distance(whole![3]!, rgb(look.paper))).toBeLessThan(12);
  });

  it('go away and become see-through as their Cues say', () => {
    const { whole, gone } = seen['styled']!;
    expect(distance(gone![0]!, rgb(look.paper))).toBeLessThan(12);
    expect(distance(gone![1]!, rgb(look.paper))).toBeLessThan(distance(whole![1]!, rgb(look.paper)));
    expect(distance(gone![1]!, whole![1]!)).toBeGreaterThan(15);
    expect(distance(gone![2]!, whole![2]!)).toBeLessThan(6);
  });

  it('are the same bytes every time', () => {
    for (const beat of ['whole', 'gone']) expect(readFileSync(join(work, `again/out/snapshots/${beat}.png`)).equals(readFileSync(join(work, `styled/out/snapshots/${beat}.png`)))).toBe(true);
  });

  it('keep the file’s colours with products: original, still on the Style’s paper', () => {
    const [red, green, blue, beside] = seen['original']!['whole']! as [Rgb, Rgb, Rgb, Rgb];
    expect(red[0]).toBeGreaterThan(red[1] + 80);
    expect(green[1]).toBeGreaterThan(green[0] + 50);
    expect(blue[2]).toBeGreaterThan(blue[0] + 80);
    expect(distance(beside, rgb(look.paper))).toBeLessThan(12);
  });
});

it('Footage plays on a Part in a Style', async () => {
  const beats = ['{ id: look, say: "{device view front 0s} Look at this.", snapshot: true }'];
  const model = 'views:\n  front: { from: [0, 0, 1] }\n';
  const at = async (name: string, theme: string) => {
    const script = screenProject(join(work, name), { beats, model, theme });
    const result = await etoki('snapshot', script, '--out', join(work, name, 'out'));
    expect(result.err).toBe('');
    // Down the middle of the screen, through the frame number and the grey below it.
    return imagePixelsAt(join(work, name, 'out/snapshots/look.png'), [[100, 45], [130, 45], [160, 45], [190, 45], [220, 45], [130, 95], [190, 95]]);
  };
  const [plain, styled] = await Promise.all([at('film-none', '{}'), at('film-plain', '{ style: plain }')]);
  styled.forEach((colour, i) => expect(distance(colour, plain[i]!), `point ${i}: ${colour} and ${plain[i]}`).toBeLessThan(60));
  expect(Math.max(...styled.map((a) => Math.max(...styled.map((b) => distance(a, b)))))).toBeGreaterThan(150);
}, 120_000);

it('etoki styles draws a Beat in every Style, on one picture', async () => {
  const script = assemblyProject(join(work, 'sheet'), { beats: BEATS });
  const result = await etoki('styles', script, '--beat', 'gone');
  expect(result.err).toBe('');
  expect(result.status).toBe(0);
  for (const name of ['all', ...Object.keys(SHIPPED_STYLES)]) expect(existsSync(join(work, `sheet/out/styles/device/${name}.png`)), name).toBe(true);
  // The project's own background holds in all of them, which is worth knowing when choosing.
  expect(result.out).toMatch(/background/);
  const wrong = await etoki('styles', script, '--beat', 'none');
  expect(wrong.status).not.toBe(0);
  expect(wrong.err).toMatch(/there is no Beat "none" in this Script \(it has: whole, gone\)/);
}, 120_000);
