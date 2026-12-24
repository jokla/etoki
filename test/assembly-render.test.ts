/** Assemblies end to end (seam B): the 3D Plugin through the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { afterAll, describe, expect, it } from 'vitest';
import { assemblyProject, BLOCKS, plugin3d } from './support/assembly.ts';
import type { BoxNode } from './support/glb.ts';
import { imagePixelsAt, pixelsAt, type Rgb } from './support/pixels.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

/** The strongest channel of a colour that has one, by some distance. */
const hue = ([r, g, b]: Rgb): string => {
  const [first, second] = [r, g, b].sort((x, y) => y - x) as [number, number, number];
  return first - second < 40 ? 'none' : first === r ? 'red' : first === g ? 'green' : 'blue';
};

describe('an Assembly from a GLB', () => {
  const root = join(work, 'blocks');
  const script = assemblyProject(root);
  const out = join(root, 'out/first');

  it('is where it should be in the video, lit, on the background of the theme', async () => {
    const render = etoki('render', script, '--out', out);
    expect(render.err).toBe('');
    expect(render.status).toBe(0);
    // The stage is the 153 rows above the caption band.
    const frames = await pixelsAt(join(out, 'device.mp4'), [[70, 76], [160, 76], [245, 76], [8, 8], [312, 8], [160, 12], [160, 145]]);
    const [left, middle, right, ...around] = frames.at(-1)!;
    expect([left, middle, right].map((c) => hue(c!))).toEqual(['red', 'green', 'blue']);
    for (const colour of around) colour.forEach((value, i) => expect(Math.abs(value - [0x20, 0x48, 0x6c][i]!)).toBeLessThanOrEqual(6));
  }, 120_000);

  it('blends into the frame around it: the background is exactly the colour of the theme', async () => {
    const [behind, , band] = await imagePixelsAt(join(out, 'snapshots/look.png'), [[8, 8], [160, 76], [8, 170]]);
    expect(behind).toEqual([0x20, 0x48, 0x6c]);
    expect(behind).toEqual(band);
  });

  it('gives the same Presentation and Snapshots, to the byte, when prepared and rendered again', () => {
    const again = join(work, 'again');
    // Not the video, whose bytes assembly-unchanged-render has on record.
    const render = etoki('render', assemblyProject(again), '--out', join(again, 'out'), '--only', 'presentation,snapshots');
    expect(render.out).toContain('Prepared 1 Model, 0 from the cache');
    const files = readdirSync(join(again, 'out'), { recursive: true, encoding: 'utf8' }).filter((file) => /\.\w+$/.test(file));
    expect(files).toEqual(expect.arrayContaining(['device.html', 'snapshots/look.png', 'snapshots/look.svg']));
    for (const file of files) expect(readFileSync(join(again, 'out', file)).equals(readFileSync(join(out, file))), file).toBe(true);
  }, 120_000);

  it('is drawn by the Presentation, from disk with nothing else', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const requests: string[] = [];
      page.on('request', (r) => requests.push(r.url()));
      const url = pathToFileURL(join(out, 'device.html')).href;
      await page.goto(url);
      await page.waitForSelector('[data-etoki-picture][data-etoki-ready="true"]', { state: 'attached' });
      const colours = await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
        const at = (x: number) => [...canvas.getContext('2d')!.getImageData((x / 320) * canvas.width, (76 / 180) * canvas.height, 1, 1).data].slice(0, 3);
        return [70, 160, 245].map(at);
      });
      expect(colours.map((c) => hue(c as Rgb))).toEqual(['red', 'green', 'blue']);
      expect(requests.filter((r) => !/^(blob|data):/.test(r))).toEqual([url]);
    } finally {
      await browser.close();
    }
  });
});

describe('three.js', () => {
  const inPage = (root: string, script: string) => {
    expect(etoki('render', script, '--only', 'presentation', '--out', join(root, 'out')).err).toBe('');
    return readFileSync(join(root, 'out', readdirSync(join(root, 'out')).find((f) => f.endsWith('.html'))!), 'utf8').includes('THREE.');
  };

  it('is in the output of a project that shows an Assembly, and of no other', () => {
    const shown = join(work, 'shown');
    expect(inPage(shown, assemblyProject(shown))).toBe(true);

    for (const plugins of ['[]', JSON.stringify([plugin3d])]) {
      const root = join(work, `without-${plugins.length}`);
      const script = assemblyProject(root);
      writeFileSync(join(root, 'etoki.yaml'), `etoki: 1\nplugins: ${plugins}\n`);
      writeFileSync(script, 'etoki: 1\ntitle: None\nstage:\n  - { id: note, component: callout, params: { text: Hello }, visible: true }\nchapters:\n  - id: a\n    beats:\n      - { id: b, say: Hello. }\n');
      expect(inPage(root, script)).toBe(false);
    }
  }, 120_000);
});

describe('merging', () => {
  /** What the prepared GLB draws: for each Part, the materials of its pieces. */
  const pieces = (root: string) => {
    const folder = join(root, '.etoki/prepared');
    const file = readdirSync(folder, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith('.glb'))!;
    const glb = readFileSync(join(folder, file));
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const nodes = json.scenes[0].nodes.map((i: number) => json.nodes[i]);
    return Object.fromEntries(nodes.map((node: any) => [node.name, json.meshes[node.mesh].primitives.map((p: any) => json.materials[p.material].pbrMetallicRoughness.baseColorFactor)]));
  };

  it('leaves one piece per Part and material, and the same picture', async () => {
    const [left, middle, right] = BLOCKS as [BoxNode, BoxNode, BoxNode];
    const cap: BoxNode = { box: [[-3, 5, -3], [3, 8, 3]], colour: right.colour! };
    // The Parts as one box per material...
    const whole = join(work, 'whole');
    const plain = assemblyProject(whole, { shapes: [left, { ...middle, children: [cap] }, right] });
    // ...and as CAD exports them: a face at a time, in halves, nested, scaled, mirrored and without normals.
    const [x0, x1] = [-20, -14];
    const split = join(work, 'split');
    const scattered = assemblyProject(split, {
      shapes: [
        {
          name: 'export',
          children: [
            {
              name: 'left',
              children: [
                { name: 'Body_0437', faces: true, box: [[x0, -5, -5], [x1, 5, 5]], colour: left.colour! },
                { name: 'Body_0438', faces: true, normals: false, scale: [2, 5, 5], translation: [-14, 0, 0], box: [[0, -1, -1], [3, 1, 1]], colour: left.colour! },
              ],
            },
            { name: 'middle', children: [{ name: 'Body_0439', faces: true, scale: [-1, 1, 1], box: [[-6, -5, -5], [6, 5, 5]], colour: middle.colour! }, { ...cap, faces: true }] },
            { ...right, faces: true },
          ],
        },
      ],
    });
    for (const script of [plain, scattered]) expect(etoki('snapshot', script, '--out', join(script, '../../out')).err).toBe('');

    const one = expect.any(Array);
    expect(pieces(split)).toEqual({ left: [one], middle: [one, one], right: [one] });
    const points = Array.from({ length: 40 * 19 }, (_, i): [number, number] => [(i % 40) * 8 + 4, Math.floor(i / 40) * 8 + 4]);
    const [expected, actual] = await Promise.all([whole, split].map((root) => imagePixelsAt(join(root, 'out/snapshots/look.png'), points)));
    expect(new Set(expected!.map(hue))).toEqual(new Set(['none', 'red', 'green', 'blue']));
    const off = actual!.map((colour, i) => Math.max(...colour.map((value, c) => Math.abs(value - expected![i]![c]!))));
    expect(Math.max(...off)).toBeLessThanOrEqual(2);
  }, 120_000);
});
