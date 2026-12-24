/** Materials, light and shadows in pixels (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-materials-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const BACKGROUND: Rgb = [0x20, 0x48, 0x6c];
const distance = (a: Rgb, b: Rgb) => Math.hypot(...a.map((x, i) => x - b[i]!));
const brightness = ([r, g, b]: Rgb) => 0.3 * r + 0.6 * g + 0.1 * b;

/** Take the Snapshots of a project; `beats` maps the id of a Beat to its Cues. Returns the colours at points of one of them. */
function shoot(name: string, { beats, ...options }: Omit<AssemblyProject, 'beats'> & { beats: Record<string, string> }) {
  const root = join(work, name);
  const script = assemblyProject(root, { ...options, beats: Object.entries(beats).map(([id, cues]) => `{ id: ${id}, say: ${JSON.stringify(`${cues} Look at this.`)}, hold: 1s, snapshot: true }`) });
  const result = etoki('snapshot', script, '--out', join(root, 'out'));
  expect(result.err).toBe('');
  return (id: string, points: readonly (readonly [number, number])[]) => imagePixelsAt(join(root, `out/snapshots/${id}.png`), points);
}

/** Boxes in a row along x, and what is behind them. */
const row = (names: string[], colour: Vec3): BoxNode[] => names.map((name, i) => ({ name, box: [[i * 12, 0, 0], [i * 12 + 10, 10, 10]], colour }));
const materials = (names: string[]) => `parts:\n${names.map((name) => `  ${name}: { from: [${name}], material: ${name} }\n`).join('')}`;

describe('a material', () => {
  // Fronts of four boxes in a row.
  const POINTS = [[57, 88], [125, 88], [190, 88], [252, 88]] as const;
  const fronts = async (names: string[]) => {
    const at = shoot(names[0]!, { shapes: row(names, [0.8, 0.02, 0.02]), model: materials(names), beats: { plain: '' } });
    return Object.fromEntries((await at('plain', POINTS)).map((colour, i) => [names[i]!, colour])) as Record<string, Rgb>;
  };

  it('gives a Part its own colour in place of the file’s', async () => {
    const seen = { ...(await fronts(['white-plastic', 'black-plastic', 'brass', 'copper'])), ...(await fronts(['glow', 'steel', 'circuit-board', 'rubber'])) };
    const [r, g, b] = seen['white-plastic']!;
    expect(brightness(seen['white-plastic']!)).toBeGreaterThan(180);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(12);
    for (const dark of ['black-plastic', 'rubber']) expect(brightness(seen[dark]!)).toBeLessThan(60);
    // Brass is yellow, copper redder than that, a glowing Part amber.
    const warmth = ([r, g, b]: Rgb) => [r - g, g - b] as const;
    expect(warmth(seen['brass']!)[1]).toBeGreaterThan(40);
    expect(warmth(seen['copper']!)[0]).toBeGreaterThan(warmth(seen['brass']!)[0] + 15);
    expect(seen['glow']![0]).toBeGreaterThan(200);
    const board = seen['circuit-board']!;
    expect(board[1]).toBeGreaterThan(board[0]);
  }, 120_000);

  it('image-sensor shimmers in several colours across the chip', async () => {
    const at = shoot('sensor', { shapes: [{ name: 'chip', box: [[0, 0, 0], [32, 18, 1]], colour: [0.5, 0.5, 0.5] }], model: materials(['chip']).replace('material: chip', 'material: image-sensor'), beats: { plain: '' } });
    const across = (await at('plain', [[90, 90], [125, 90], [160, 90], [195, 90], [230, 90]])) as Rgb[];
    const strongest = new Set(across.map((colour) => colour.indexOf(Math.max(...colour))));
    expect(strongest.size).toBeGreaterThan(1);
  }, 120_000);

  it('left out keeps the colour the file has', async () => {
    const at = shoot('own', { shapes: row(['left', 'right', 'steel'], [0.8, 0.02, 0.02]), model: materials(['steel']), beats: { plain: '' } });
    const [left, right, steel] = (await at('plain', [[70, 85], [160, 85], [245, 85]])) as [Rgb, Rgb, Rgb];
    for (const [r, g, b] of [left, right]) expect(r - Math.max(g, b)).toBeGreaterThan(80);
    expect(Math.abs(steel[0] - steel[1])).toBeLessThan(30);
  }, 120_000);

  it.each(['glass', 'lens'])('%s shows the background, and another Part behind it', async (clear) => {
    const shapes: BoxNode[] = [
      { name: 'pane', box: [[0, 0, 4], [40, 16, 5]], colour: [0.5, 0.5, 0.5] },
      { name: 'behind', box: [[2, 2, 0], [16, 14, 1]], colour: [0.8, 0.02, 0.02] },
    ];
    const at = shoot(clear, { shapes, model: `parts: { pane: { from: [pane], material: ${clear} } }\n`, beats: { plain: '' } });
    const [red, clearly] = (await at('plain', [[100, 80], [220, 80]])) as [Rgb, Rgb];
    expect(red[0] - Math.max(red[1], red[2])).toBeGreaterThan(50);
    // Not white, as it is where the background is not in the scene.
    expect(distance(clearly, BACKGROUND)).toBeLessThan(70);
    expect(clearly[2]).toBeGreaterThan(clearly[0]);
  }, 120_000);
});

describe('the light', () => {
  let at: ReturnType<typeof shoot>;
  const MIDDLE = [[160, 82]] as const;
  beforeAll(() => {
    at = shoot('light', {
      shapes: row(['lid', 'white-plastic', 'glow'], [0.7, 0.7, 0.7]),
      model: materials(['white-plastic', 'glow']),
      beats: { studio: '', dark: '{device light dark}', soft: '{device light soft}', again: '{device light studio}' },
    });
  }, 120_000);

  it('changes how bright Parts are, but never the background', async () => {
    const [studio, dark, soft, again] = await Promise.all(['studio', 'dark', 'soft', 'again'].map(async (id) => (await at(id, [...MIDDLE, [8, 8]])) as [Rgb, Rgb]));
    expect(brightness(dark![0])).toBeLessThan(0.6 * brightness(studio![0]));
    expect(brightness(soft![0])).toBeGreaterThan(1.5 * brightness(dark![0]));
    expect(again).toEqual(studio);
    for (const [, behind] of [studio!, dark!, soft!]) expect(behind).toEqual(BACKGROUND);
  });

  it('leaves a glowing Part as bright as it was', async () => {
    const [studio, dark] = await Promise.all(['studio', 'dark'].map(async (id) => (await at(id, [[245, 82]]))[0]!));
    expect(brightness(dark!)).toBeGreaterThan(0.9 * brightness(studio!));
  });
});

describe('the shadow on the floor', () => {
  const shapes = (name: string): BoxNode[] => [{ name, box: [[0, 0, 0], [10, 10, 10]], colour: [0.6, 0.6, 0.6] }, { name: 'far', box: [[24, 0, 0], [26, 2, 2]], colour: [0.6, 0.6, 0.6] }];
  /** On the floor, right beside the large box. */
  const POINT = [[150, 104]] as const;

  it('is there, only darker than the background, and goes with its Part', async () => {
    const at = shoot('shadow', { shapes: shapes('box'), beats: { there: '', faded: '{far dim}', gone: '{box hide}' } });
    const [there, faded, gone] = await Promise.all(['there', 'faded', 'gone'].map(async (id) => (await at(id, POINT))[0]!));
    const dark = (colour: Rgb) => 1 - brightness(colour) / brightness(BACKGROUND);
    expect(dark(there!)).toBeGreaterThan(0.1);
    // Of the background's hue still.
    expect(there![2] / there![0]).toBeCloseTo(BACKGROUND[2] / BACKGROUND[0], 0);
    expect(dark(faded!)).toBeGreaterThan(0.02);
    expect(dark(faded!)).toBeLessThan(0.6 * dark(there!));
    expect(gone).toEqual(BACKGROUND);
  }, 120_000);

  it('is not thrown by a Part that glows', async () => {
    const at = shoot('glowing', { shapes: shapes('beam'), model: 'parts: { beam: { from: [beam], material: glow } }\n', beats: { there: '' } });
    expect((await at('there', POINT))[0]).toEqual(BACKGROUND);
  }, 120_000);
});

describe('rendering with materials', () => {
  const names = ['lens', 'glass', 'brushed-aluminium', 'circuit-board', 'screen'];
  const project = (root: string, output = 'width: 320, height: 180, fps: 10') => {
    const script = assemblyProject(root, { shapes: row(names, [0.5, 0.5, 0.5]), model: materials(names), beats: ['{ id: look, say: "{device light dark 1s} Look at this.", snapshot: true }'] });
    writeFileSync(join(root, 'etoki.yaml'), readFileSync(join(root, 'etoki.yaml'), 'utf8').replace(/output: .*/, `output: { ${output} }`));
    return script;
  };

  it('gives the same bytes in every file when rendered again', () => {
    const [first, second] = ['first', 'second'].map((name) => {
      const root = join(work, name);
      expect(etoki('render', project(root), '--only', 'video,presentation,snapshots', '--out', join(root, 'out')).status).toBe(0);
      return join(root, 'out');
    }) as [string, string];
    const files = readdirSync(first, { recursive: true, encoding: 'utf8' }).filter((file) => /\.\w+$/.test(file));
    expect(files).toEqual(expect.arrayContaining(['device.mp4', 'device.html', 'snapshots/look.png']));
    for (const file of files) expect(readFileSync(join(second, file)).equals(readFileSync(join(first, file))), file).toBe(true);
  }, 180_000);

  it('says that refracting lenses are the reason when it is slow, and only then', () => {
    const [lens, glass] = ['lens', 'glass'].map((material) => {
      const root = join(work, `slow-${material}`);
      const script = assemblyProject(root, { shapes: row(['front', 'body'], [0.5, 0.5, 0.5]), model: `parts: { front: { from: [front], material: ${material} } }\n`, beats: ['{ id: look, say: Look. }'] });
      // More pictures a second than a processor draws.
      writeFileSync(join(root, 'etoki.yaml'), readFileSync(join(root, 'etoki.yaml'), 'utf8').replace(/output: .*/, 'output: { width: 640, height: 360, fps: 60 }'));
      const { status, err } = etoki('render', script, '--only', 'video', '--out', join(root, 'out'));
      expect(status).toBe(0);
      return err;
    });
    expect(lens).toMatch(/^Warning: drawing in software was slow \(0\.\d+× real time\), because "device" has refracting lenses \(front\).*--gpu/);
    expect(glass).toBe('');
  }, 180_000);
});
