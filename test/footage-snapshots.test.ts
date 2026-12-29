/** Pictures in Snapshots (through the bundled CLI) and in `etoki preview`. */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPreview, type Preview } from '../src/preview/server.ts';

const fixture = join(import.meta.dirname, 'fixtures/footage');
const dist = join(import.meta.dirname, '../dist');
const work = mkdtempSync(join(tmpdir(), 'etoki-footage-snapshots-'));
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  fileId?: string;
}

describe('Snapshots with a picture', () => {
  const snapshots = (script: string) => join(work, script, 'snapshots');
  beforeAll(() => {
    for (const script of ['footage', 'states', 'marks']) {
      const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(dist, 'etoki.mjs'), 'snapshot', join(fixture, `scripts/${script}.yaml`), '--every-beat', '--out', join(work, script)], { encoding: 'utf8' });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    }
  }, 60_000);

  /** Draws both files at the frame's size in a page that can fetch nothing. */
  async function compare(svg: string, png: string) {
    const page = await browser.newPage();
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));
    try {
      const result = await page.evaluate(
        async (sources) => {
          const [a, b] = await Promise.all(sources.map(async (src) => {
            const image = new Image(640, 360);
            image.src = src;
            await image.decode();
            const ctx = new OffscreenCanvas(640, 360).getContext('2d')!;
            ctx.drawImage(image, 0, 0, 640, 360);
            return ctx.getImageData(0, 0, 640, 360).data;
          }));
          let worst = 0;
          let dark = 0;
          for (let i = 0; i < a!.length; i++) {
            worst = Math.max(worst, Math.abs(a![i]! - b![i]!));
            if (i % 4 === 0 && b![i]! < 30) dark++;
          }
          return { worst, dark };
        },
        [`data:image/svg+xml;base64,${readFileSync(svg).toString('base64')}`, `data:image/png;base64,${readFileSync(png).toString('base64')}`],
      );
      return { ...result, asked: asked.filter((url) => !url.startsWith('data:')) };
    } finally {
      await page.close();
    }
  }

  it.each([['footage', 'a'], ['states', 'shown'], ['states', 'dimmed'], ['states', 'focused'], ['states', 'hidden'], ['marks', 'two']])('the SVG of %s/%s is self-contained and looks like the PNG', async (script, beat) => {
    const file = join(snapshots(script), beat);
    const { worst, dark, asked } = await compare(`${file}.svg`, `${file}.png`);
    expect(worst).toBeLessThanOrEqual(3);
    expect(asked).toEqual([]);
    // The clip has black in it, so a picture left out of both would not pass.
    if (beat !== 'hidden' && beat !== 'dimmed') expect(dark).toBeGreaterThan(5000);
    const svg = readFileSync(`${file}.svg`, 'utf8');
    expect(svg).not.toMatch(/href="(?!data:|#)/);
    expect(svg.includes('<image ')).toBe(beat !== 'hidden');
  });

  it('the .excalidraw file holds the picture as an image, in its area, under the editable shapes', async () => {
    const file = JSON.parse(readFileSync(join(snapshots('footage'), 'a.excalidraw'), 'utf8')) as { elements: El[]; files: Record<string, { id: string; mimeType: string; dataURL: string }> };
    expect(file.elements.map((e) => e.type)).toEqual(['image', 'rectangle', 'text']);
    const image = file.elements[0]!;
    expect(image).toMatchObject({ id: 'clip', x: 0, y: 0, width: 640, height: 306, opacity: 100, status: 'saved' });
    expect(Object.keys(file.files)).toEqual([image.fileId]);
    const { id, mimeType, dataURL } = file.files[image.fileId!]!;
    expect([id, mimeType]).toEqual([image.fileId, 'image/png']);
    const page = await browser.newPage();
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, dataURL);
    expect(size).toEqual([640, 306]);
  });

  it('the .excalidraw file fades a dimmed picture, ignores the camera, and leaves out a hidden one', () => {
    const clip = (beat: string) => (JSON.parse(readFileSync(join(snapshots('states'), `${beat}.excalidraw`), 'utf8')) as { elements: El[] }).elements.filter((e) => e.id === 'clip');
    expect(clip('dimmed')).toMatchObject([{ type: 'image', opacity: 30 }]);
    expect(clip('focused')).toMatchObject([{ x: 320, y: 153, width: 320, height: 153, opacity: 100 }]);
    expect(clip('hidden')).toEqual([]);
  });
});

describe('previewing Footage', () => {
  const previews: Preview[] = [];
  afterAll(() => Promise.all(previews.map((p) => p.close())));
  const open = async (name: string, change?: (dir: string) => void) => {
    const dir = join(work, name);
    cpSync(fixture, dir, { recursive: true });
    change?.(dir);
    const preview = await startPreview(join(dir, 'scripts/marks.yaml'), { pageScript: readFileSync(join(dist, 'presentation.js'), 'utf8'), port: 0 });
    previews.push(preview);
    return { dir, preview };
  };
  const version = async (preview: Preview) => (await fetch(`${preview.url}__etoki/version`)).text();
  const tones = join(fixture, 'assets/frame-tones.mp4');

  it('shows the video, and reloads the page when its file changes', async () => {
    const { dir, preview } = await open('preview');
    const page = await browser.newPage();
    await page.goto(preview.url);
    const ready = () => page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
    await ready();
    await page.evaluate(() => Object.assign(window, { before: true }));
    writeFileSync(join(dir, 'assets/frame-numbers.mp4'), readFileSync(tones));
    await page.waitForFunction(() => !('before' in window));
    await ready();
    await page.close();
  }, 30_000);

  it('notices a change to a video outside the project, but not to one it does not use', async () => {
    const outside = join(work, 'outside.mp4');
    cpSync(tones, outside);
    const { preview } = await open('elsewhere', (dir) => {
      const script = join(dir, 'scripts/marks.yaml');
      writeFileSync(script, readFileSync(script, 'utf8').replace('../assets/frame-numbers.mp4', '../../outside.mp4'));
    });
    await fetch(preview.url);
    expect(preview.problems).toEqual([]);
    const before = await version(preview);
    expect(await version(preview)).toBe(before);
    writeFileSync(join(work, 'unrelated.mp4'), 'x');
    expect(await version(preview)).toBe(before);
    writeFileSync(outside, readFileSync(join(fixture, 'assets/frame-numbers.mp4')));
    expect(await version(preview)).not.toBe(before);
  });

  it('recovers when a missing video arrives', async () => {
    const { dir, preview } = await open('missing', (d) => renameSync(join(d, 'assets/frame-numbers.mp4'), join(work, 'kept')));
    expect(await (await fetch(preview.url)).text()).toContain('not found');
    const before = await version(preview);
    renameSync(join(work, 'kept'), join(dir, 'assets/frame-numbers.mp4'));
    expect(await version(preview)).not.toBe(before);
    expect(await (await fetch(preview.url)).text()).not.toContain('data-etoki-problems');
  });
});
