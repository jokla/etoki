/**
 * Labels of Parts through the bundled CLI (seam B): Snapshots keep them as text over the picture,
 * and the Presentation hides them while its picture is not the Script's. 320×180, in software.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';
import { imagePixelsAt } from './support/pixels.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-labels-render-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, ...args], { encoding: 'utf8' });
  return { status: result.status, err: result.stderr };
}

const BEATS = ['{ id: whole, say: "{device label} Look at this.", snapshot: true }', '{ id: open, say: "{device explode} Look at this.", hold: 3s, snapshot: true }'];

describe('labels in Snapshots', () => {
  let out: string;
  beforeAll(() => {
    const script = assemblyProject(join(work, 'snapshots'), { beats: BEATS });
    out = join(work, 'snapshots/out');
    expect(etoki('snapshot', script, '--out', out)).toEqual({ status: 0, err: '' });
  }, 120_000);

  it('are text over the image in the SVG', () => {
    const svg = readFileSync(join(out, 'snapshots/open.svg'), 'utf8');
    const image = svg.indexOf('<image');
    expect(image).toBeGreaterThan(0);
    for (const text of ['left', 'middle', 'right']) expect(svg.indexOf(`>${text}</text>`), text).toBeGreaterThan(image);
  });

  it('are drawn over the picture in the PNG, sharp', async () => {
    const svg = readFileSync(join(out, 'snapshots/open.svg'), 'utf8');
    // Inside the label's box, between its edge and the top of its words: the theme's surface colour, exactly.
    const [, x, y, width] = /<g data-etoki-role="part-label">.*?<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/.exec(svg)!.map(Number);
    const [pixel] = await imagePixelsAt(join(out, 'snapshots/open.png'), [[Math.floor(x! + width! / 2), Math.ceil(y! + 0.7)]]);
    expect(pixel).toEqual([0xee, 0xf2, 0xf8]);
  });

  it('are editable text elements over the image in Excalidraw', () => {
    const { elements } = JSON.parse(readFileSync(join(out, 'snapshots/open.excalidraw'), 'utf8')) as { elements: { type: string; text?: string }[] };
    const image = elements.findIndex((e) => e.type === 'image');
    expect(image).toBeGreaterThanOrEqual(0);
    const texts = elements.flatMap((e, i) => (e.type === 'text' ? [[e.text, i] as const] : []));
    expect(texts.map(([text]) => text).sort()).toEqual(['left', 'middle', 'right']);
    for (const [, i] of texts) expect(i).toBeGreaterThan(image);
  });
});

describe('labels in the Presentation', () => {
  let browser: Browser;
  let file: string;
  beforeAll(async () => {
    browser = await chromium.launch({ args: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const script = assemblyProject(join(work, 'presentation'), { beats: BEATS });
    expect(etoki('render', script, '--out', join(work, 'presentation/out'), '--only', 'presentation')).toEqual({ status: 0, err: '' });
    file = join(work, 'presentation/out/device.html');
  }, 120_000);
  afterAll(() => browser.close());

  async function open(from = browser, ready = 'true'): Promise<Page> {
    const page = await (await from.newContext({ viewport: { width: 640, height: 500 } })).newPage();
    page.on('pageerror', (error) => expect.fail(error.message));
    await page.goto(pathToFileURL(file).href);
    await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:320px!important;height:180px!important}' });
    await page.keyboard.press('c');
    await shown(page, ready);
    return page;
  }

  /** Waits until the picture shows what it was last asked to, and has come to rest. */
  const shown = (page: Page, ready = 'true') =>
    page.waitForFunction((ready) => {
      const picture = document.querySelector<HTMLElement>('[data-etoki-picture]');
      return picture?.dataset.etokiReady === ready && picture.dataset.etokiByHand !== 'back';
    }, ready);

  /** Presses Next, and waits for the Beat to be in that phase. */
  async function next(page: Page, beat: string, phase: string): Promise<void> {
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(([b, p]) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === p, [beat, phase]);
  }

  /** The labels on the stage, by whether they can be seen. */
  const labels = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('#stage [data-etoki-role="part-label"]')].map((label) => ({
        text: label.textContent,
        seen: label.getBoundingClientRect().width > 0 && getComputedStyle(label).visibility === 'visible',
      })),
    );
  const seen = async (page: Page) => (await labels(page)).filter((l) => l.seen).map((l) => l.text).sort();

  it('shows them, shows them again once the product turned by hand rests, and after it is back', async () => {
    const page = await open();
    await next(page, 'whole', 'settled');
    await shown(page);
    expect(await seen(page)).toEqual(['left', 'middle', 'right']);
    await page.mouse.move(160, 76);
    await page.mouse.down();
    await page.mouse.move(220, 60, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand === 'turned');
    // Fading out, and in again where it came to rest (assembly-presentation.test.ts looks closer).
    await expect.poll(() => seen(page)).toEqual(['left', 'middle', 'right']);
    // The next step glides back to the Script's camera; the labels come back once it is there.
    await next(page, 'open', 'playing');
    await shown(page);
    await next(page, 'open', 'settled');
    await shown(page);
    await expect.poll(() => seen(page)).toEqual(['left', 'middle', 'right']);
    await page.context().close();
  }, 60_000);

  it('hides them over a still while a Beat plays, for the still shows where it ends', async () => {
    const without = await chromium.launch({ args: ['--disable-3d-apis'] });
    try {
      const page = await open(without, 'still');
      await next(page, 'whole', 'settled');
      await shown(page, 'still');
      expect(await seen(page)).toEqual(['left', 'middle', 'right']);
      await next(page, 'open', 'playing');
      await shown(page, 'still');
      expect(await seen(page)).toEqual([]);
      // Also in a Pause, where the Beat stands still but is in the middle.
      await page.keyboard.press(' ');
      await page.waitForFunction(() => document.body.dataset.etokiPaused === 'true');
      await page.waitForTimeout(500);
      await shown(page, 'still');
      expect(await seen(page)).toEqual([]);
      await next(page, 'open', 'settled');
      await shown(page, 'still');
      expect(await seen(page)).toEqual(['left', 'middle', 'right']);
    } finally {
      await without.close();
    }
  }, 60_000);
});
