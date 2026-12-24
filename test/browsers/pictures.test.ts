/**
 * How the Presentation looks in Firefox and in WebKit, which Safari is built on (`npm run test:browsers`): each Beat of three
 * examples, settled, against the same Beat in Chromium. Not against Etoki's own Snapshots, for the headless Chromium that
 * renders those places letters a little differently from every full browser.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch } from '../support/browsers.ts';

const repo = join(import.meta.dirname, '../..');
const work = mkdtempSync(join(tmpdir(), 'etoki-pictures-'));
/** What differs is put here, to look at. */
const kept = join(repo, 'out/browsers');
const SIZE = { width: 1920, height: 1080 };

// 3D is drawn in software everywhere, so that neither the graphics card nor its driver makes a difference. With some
// drivers, WebKit on Linux shows no video at all.
const MESA = '/usr/share/glvnd/egl_vendor.d/50_mesa.json';
const BROWSERS = {
  chromium: () => launch(chromium, { channel: 'chromium', args: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }),
  firefox: () => launch(firefox, { firefoxUserPrefs: { 'webgl.forbid-hardware': true } }),
  webkit: () => launch(webkit, { env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', ...(existsSync(MESA) ? { __EGL_VENDOR_LIBRARY_FILENAMES: MESA } : {}) } }),
};
type Name = keyof typeof BROWSERS;

const started = new Map<Name, Promise<Browser>>();
/** Started when first needed, so that one that cannot start fails its own tests only. */
function browser(name: Name): Promise<Browser> {
  const start = started.get(name) ?? BROWSERS[name]();
  started.set(name, start);
  return start;
}
afterAll(async () => {
  for (const start of started.values()) await start.then((browser) => browser.close(), () => undefined);
  rmSync(work, { recursive: true, force: true });
});

/** Steps through a Presentation in silence, and takes a picture of the stage at the end of each Beat. */
async function settled(name: Name, file: string): Promise<Map<string, Buffer>> {
  const page = await (await browser(name)).newPage({ viewport: SIZE });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls,#notes,#status{display:none!important}#stage{width:1920px!important;height:1080px!important}' });
  await page.keyboard.press('v');
  const beats = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#outline .beat')].map((row) => row.dataset.etokiBeat!));
  const pictures = new Map<string, Buffer>();
  for (const beat of beats) {
    await page.waitForFunction((beat) => {
      const { etokiBeat, etokiPhase } = document.body.dataset;
      if (etokiBeat === beat && etokiPhase === 'settled') return true;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      return false;
    }, beat, { polling: 50 });
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].every((picture) => !['false', 'moving'].includes(picture.dataset.etokiReady!)), undefined, { timeout: 60_000 });
    pictures.set(beat, await page.screenshot());
  }
  await page.close();
  expect(errors).toEqual([]);
  return pictures;
}

describe.each(['frame-scheduling', 'smart-camera', 'how-a-camera-sees'])('%s', (example) => {
  let file: string;
  let reference: Map<string, Buffer>;
  beforeAll(async () => {
    const { status, stderr } = spawnSync(process.execPath, ['--no-experimental-strip-types', join(repo, 'dist/etoki.mjs'), 'render', join(repo, `examples/${example}/scripts/${example}.yaml`), '--out', join(work, example), '--only', 'presentation'], { encoding: 'utf8' });
    expect(status, stderr).toBe(0);
    file = join(work, example, `${example}.html`);
    reference = await settled('chromium', file);
  }, 300_000);

  it.concurrent.each(['firefox', 'webkit'] as const)('looks in %s as it does in Chromium', async (name) => {
    const pictures = await settled(name, file);
    expect([...pictures.keys()]).toEqual([...reference.keys()]);
    const likeness = await worstSquares([...reference].map(([beat, picture]) => [picture, pictures.get(beat)!]));
    const report = Object.fromEntries([...reference.keys()].map((beat, i) => [beat, likeness[i]!]));
    for (const [beat, { least }] of Object.entries(report)) {
      if (least >= LIMIT) continue;
      mkdirSync(kept, { recursive: true });
      writeFileSync(join(kept, `${example}-${beat}-${name}.png`), pictures.get(beat)!);
      writeFileSync(join(kept, `${example}-${beat}-chromium.png`), reference.get(beat)!);
    }
    const unlike = Object.entries(report).filter(([, { least }]) => least < LIMIT).map(([beat, { least, x, y }]) => `${beat}: ${least.toFixed(2)} at ${x}, ${y}`);
    expect(unlike, `Beats that look different, with how alike their worst square is (at least ${LIMIT}) and where; pictures of them are in ${kept}`).toEqual([]);
  }, 300_000);
});

/** How alike the least alike square of each Beat must be. One number for the whole picture would hide a missing label. */
const LIMIT = 0.9;

/** The least alike square of 64 × 64 pixels in each pair of pictures: its structural similarity (SSIM, 1 when equal), and where it is. */
async function worstSquares(pairs: readonly (readonly [Buffer, Buffer])[]): Promise<{ least: number; x: number; y: number }[]> {
  const page = await (await browser('chromium')).newPage();
  const found = [];
  for (const [a, b] of pairs) {
    found.push(
      await page.evaluate(async (files) => {
        const TILE = 64;
        const WINDOW = 7;
        const [one, two] = await Promise.all(
          files.map(async (png) => {
            const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
            const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height);
          }),
        );
        const { width, height } = one!;
        const alike = new Float64Array(width * height);
        for (const colour of [0, 1, 2]) {
          // Sums over all pixels above and to the left, from which the sum over any window follows at once.
          const sums = Array.from({ length: 5 }, () => new Float64Array((width + 1) * (height + 1)));
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const p = one!.data[4 * (y * width + x) + colour]!;
              const q = two!.data[4 * (y * width + x) + colour]!;
              const at = (y + 1) * (width + 1) + x + 1;
              [p, q, p * p, q * q, p * q].forEach((value, i) => (sums[i]![at] = value + sums[i]![at - 1]! + sums[i]![at - width - 1]! - sums[i]![at - width - 2]!));
            }
          }
          const n = WINDOW * WINDOW;
          for (let y = 0; y + WINDOW <= height; y++) {
            for (let x = 0; x + WINDOW <= width; x++) {
              const at = y * (width + 1) + x;
              const down = WINDOW * (width + 1);
              const [p, q, pp, qq, pq] = sums.map((s) => (s[at + down + WINDOW]! - s[at + down]! - s[at + WINDOW]! + s[at]!) / n) as [number, number, number, number, number];
              const ssim = ((2 * p * q + 6.5025) * (2 * (pq - p * q) + 58.5225)) / ((p * p + q * q + 6.5025) * (pp - p * p + qq - q * q + 58.5225));
              alike[(y + 3) * width + x + 3]! += ssim / 3;
            }
          }
        }
        let worst = { least: Infinity, x: 0, y: 0 };
        for (let top = 0; top < height; top += TILE) {
          for (let left = 0; left < width; left += TILE) {
            let [sum, count] = [0, 0];
            for (let y = Math.max(3, top); y < Math.min(height - 3, top + TILE); y++) for (let x = Math.max(3, left); x < Math.min(width - 3, left + TILE); x++, count++) sum += alike[y * width + x]!;
            if (sum / count < worst.least) worst = { least: sum / count, x: left, y: top };
          }
        }
        return worst;
      }, [a, b].map((file) => file.toString('base64'))),
    );
  }
  await page.close();
  return found;
}
