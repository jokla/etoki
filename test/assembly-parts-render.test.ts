/** What Cues do to a Part, in pixels (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';
import type { BoxNode } from './support/glb.ts';
import { imagePixelsAt, type Rgb } from './support/pixels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-parts-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const BACKGROUND: Rgb = [0x20, 0x48, 0x6c];
const distance = (a: Rgb, b: Rgb) => Math.hypot(...a.map((x, i) => x - b[i]!));

/** The colours at `points` on the settled frame of each Beat; `beats` maps an id to its Cues. */
async function settled(name: string, shapes: readonly BoxNode[], beats: Record<string, string>, points: readonly (readonly [number, number])[], stage: string[] = []) {
  const root = join(work, name);
  const script = assemblyProject(root, { shapes, stage, beats: Object.entries(beats).map(([id, cues]) => `{ id: ${id}, say: ${JSON.stringify(`${cues} Look at this.`)}, hold: 1s, snapshot: true }`) });
  const result = etoki('snapshot', script, '--out', join(root, 'out'));
  expect(result.err).toBe('');
  return Object.fromEntries(await Promise.all(Object.keys(beats).map(async (id) => [id, await imagePixelsAt(join(root, `out/snapshots/${id}.png`), points)] as const)));
}

describe('a Part', () => {
  /** On the front of the red, the green and the blue block, and above them. */
  const POINTS = [[70, 82], [160, 82], [245, 82], [160, 12]] as const;
  let seen: Record<string, Rgb[]>;
  beforeAll(async () => {
    seen = await settled(
      'actions',
      [
        { name: 'left', box: [[-20, -5, -5], [-8, 5, 5]], colour: [0.8, 0.02, 0.02] },
        { name: 'middle', box: [[-6, -5, -5], [6, 5, 5]], colour: [0.02, 0.6, 0.02] },
        { name: 'right', box: [[8, -5, -5], [20, 5, 5]], colour: [0.02, 0.05, 0.8] },
      ],
      {
        plain: '',
        hidden: '{left hide}',
        shown: '{left appear}',
        highlighted: '{left highlight}',
        dimmed: '{middle dim}',
        normal: '{device dim}',
        coloured: '{left colour yellow}',
        own: '{left colour own}',
      },
      POINTS,
    );
  }, 120_000);

  it('is gone once hidden, alone, and back once it appears', () => {
    expect(seen['hidden']![0]).toEqual(BACKGROUND);
    expect(seen['hidden']!.slice(1)).toEqual(seen['plain']!.slice(1));
    expect(seen['shown']).toEqual(seen['plain']);
  });

  it('takes on the accent colour when highlighted, alone', () => {
    const [plain, highlighted] = [seen['plain']![0]!, seen['highlighted']![0]!];
    expect(highlighted[2] - plain[2]).toBeGreaterThan(50);
    expect(seen['highlighted']!.slice(1)).toEqual(seen['plain']!.slice(1));
  });

  it('fades towards the background when another is dimmed around', () => {
    for (const i of [0, 2]) {
      const share = distance(seen['dimmed']![i]!, BACKGROUND) / distance(seen['plain']![i]!, BACKGROUND);
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.35);
    }
    expect(seen['dimmed']![1]).toEqual(seen['plain']![1]);
    expect(seen['normal']).toEqual(seen['plain']);
  });

  it('is painted in the colour a Cue names, and in its own again', () => {
    const [r, g, b] = seen['coloured']![0]!;
    expect(r).toBeGreaterThan(150);
    expect(g).toBeGreaterThan(110);
    expect(b).toBeLessThan(90);
    expect(seen['coloured']!.slice(1)).toEqual(seen['plain']!.slice(1));
    expect(seen['own']).toEqual(seen['plain']);
  });

  it('never changes the background', () => {
    for (const colours of Object.values(seen)) expect(colours[3]).toEqual(BACKGROUND);
  });
});

describe('a Part around others', () => {
  /** A cabinet with a green block of its own in it and, to the right, a red motor. */
  const shapes: BoxNode[] = [
    { name: 'cabinet', children: [{ name: 'walls', box: [[-10, -5, -5], [10, 5, 5]], colour: [0.6, 0.6, 0.6] }, { name: 'board', box: [[-7, -2.5, -2.5], [-2, 2.5, 2.5]], colour: [0.02, 0.6, 0.02] }] },
    { name: 'motor', box: [[2, -2.5, -2.5], [7, 2.5, 2.5]], colour: [0.8, 0.02, 0.02] },
  ];
  /** Over the board, over the motor, and over neither, near the cabinet's left edge. */
  const POINTS = [[125, 78], [185, 78], [95, 60]] as const;
  const green = ([r, g, b]: Rgb) => g - Math.max(r, b);
  const red = ([r, g, b]: Rgb) => r - Math.max(g, b);

  it('shows what is inside it in xray, and closes again', async () => {
    const seen = await settled('xray', shapes, { closed: '', open: '{cabinet xray}', shut: '{cabinet xray off}' }, POINTS);
    expect(Math.abs(green(seen['closed']![0]!))).toBeLessThan(20);
    expect(Math.abs(red(seen['closed']![1]!))).toBeLessThan(20);
    expect(green(seen['open']![0]!)).toBeGreaterThan(25);
    expect(red(seen['open']![1]!)).toBeGreaterThan(60);
    // Its walls are still there to see.
    expect(distance(seen['open']![2]!, BACKGROUND)).toBeGreaterThan(8);
    expect(seen['shut']).toEqual(seen['closed']);
  }, 120_000);

  it('fades as a whole: another Part shows through it, its own insides do not', async () => {
    const seen = await settled('fade', shapes, { faded: '{motor dim}' }, POINTS);
    expect(red(seen['faded']![1]!)).toBeGreaterThan(60);
    expect(Math.abs(distance(seen['faded']![0]!, seen['faded']![2]!))).toBeLessThan(12);
  }, 120_000);
});

describe('faded Parts behind one another', () => {
  it('are all seen, the nearer over the further', async () => {
    const shapes: BoxNode[] = [
      { name: 'cabinet', box: [[-10, -5, -5], [10, 5, 5]], colour: [0.6, 0.6, 0.6] },
      { name: 'motor', box: [[2, -2.5, -2.5], [7, 2.5, 2.5]], colour: [0.8, 0.02, 0.02] },
      { name: 'knob', box: [[-8, -4, -4], [-7, -3, -3]], colour: [0.02, 0.6, 0.02] },
    ];
    const { faded } = await settled('two', shapes, { faded: '{knob dim}' }, [[185, 78], [95, 60]]);
    const [motor, wall] = faded as [Rgb, Rgb];
    expect(distance(wall, BACKGROUND)).toBeGreaterThan(30);
    expect(motor[0] - wall[0]).toBeGreaterThan(20);
    expect(wall[2] - motor[2]).toBeGreaterThan(5);
  }, 120_000);
});

describe('a Part that is left out', () => {
  it('is in no output, name included', async () => {
    const root = join(work, 'none');
    const script = assemblyProject(root, {
      shapes: [{ name: 'body', box: [[-5, -5, -5], [5, 5, 5]], colour: [0.6, 0.6, 0.6] }, { name: 'Zephyr-lid', box: [[-20, -5, -5], [-8, 5, 5]], colour: [0.8, 0.02, 0.02], material: 'Zephyr-paint' }],
      model: 'parts: { undisclosed: { from: ["Zephyr*"], keep: none } }\n',
    });
    const render = etoki('render', script, '--only', 'presentation,snapshots', '--out', join(root, 'out'));
    expect(render.err).toBe('');
    const html = readFileSync(join(root, 'out/device.html'), 'latin1');
    expect(html).toContain('"body"');
    for (const text of [html, ...['svg', 'excalidraw'].map((type) => readFileSync(join(root, `out/snapshots/look.${type}`), 'latin1'))]) expect(/zephyr|undisclosed/i.exec(text)?.[0]).toBeUndefined();
    // The body is alone, in the middle.
    const [left, middle] = await imagePixelsAt(join(root, 'out/snapshots/look.png'), [[40, 76], [160, 76]]);
    expect(distance(left!, BACKGROUND)).toBeLessThan(12);
    expect(distance(middle!, BACKGROUND)).toBeGreaterThan(40);
  }, 120_000);
});
