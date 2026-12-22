/**
 * Seam B for pausing a Beat: the bundled CLI renders the Presentation, and headless Chromium
 * opens it from disk. The page's clock is the test's, so a Beat stops at a known moment.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { DEFAULT_TRANSITION } from '../src/stage/state.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const script = join(import.meta.dirname, 'fixtures/two-beats/scripts/two-beats.yaml');
const work = mkdtempSync(join(tmpdir(), 'etoki-pause-presentation-'));
const file = join(work, 'two-beats.html');
const first = loadProject(script).timeline.chapters[0]!.beats[0]!;
/** Milliseconds from the start of the first Beat to the middle of its note appearing. */
const MOVING = Math.round((first.cues[0]!.time - first.start + DEFAULT_TRANSITION / 2) * 1000);

let browser: Browser;
beforeAll(async () => {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', work, '--only', 'presentation'], { encoding: 'utf8' });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

async function open(options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (error) => expect.fail(error.message));
  await page.clock.install({ time: 0 });
  await page.goto(pathToFileURL(file).href);
  await page.clock.pauseAt(1000);
  return page;
}

const state = (page: Page) =>
  page.evaluate(() => {
    const { etokiBeat: beat, etokiPhase: phase, etokiPaused: paused } = document.body.dataset;
    return { beat, phase, paused };
  });
const stage = (page: Page) => page.locator('#stage').innerHTML();
const sign = (page: Page) => page.locator('#paused');
const hint = (page: Page) => page.locator('#outline [aria-current="step"] .hint').textContent();

/** Plays the first Beat up to the middle of its movement. */
async function halfway(page: Page): Promise<void> {
  await page.keyboard.press('Space');
  await page.clock.runFor(MOVING);
  expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'false' });
}

describe('pausing a Beat of the Presentation', () => {
  it('stops the picture with Space, and plays on from it to the settled frame with Space again', async () => {
    const page = await open();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const settled = await stage(page);
    await page.keyboard.press('Home');

    await halfway(page);
    await page.keyboard.press('Space');
    const paused = await stage(page);
    expect(paused).not.toBe(settled);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
    expect(await stage(page)).toBe(paused);

    await page.keyboard.press('Space');
    expect(await stage(page)).toBe(paused);
    await page.clock.runFor(100);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'false' });
    expect(await stage(page)).not.toBe(paused);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
    expect(await stage(page)).toBe(settled);
  });

  it('keeps → and Page Down as they were, which skip to the settled frame also from a Pause', async () => {
    const page = await open();
    for (const key of ['ArrowRight', 'PageDown']) {
      await page.keyboard.press('Home');
      await page.keyboard.press(key);
      expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'false' });
      await page.keyboard.press(key);
      expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
      await page.keyboard.press(key);
      expect(await state(page)).toEqual({ beat: 'second', phase: 'playing', paused: 'false' });

      await page.keyboard.press('Home');
      await halfway(page);
      await page.keyboard.press('Space');
      await page.keyboard.press(key);
      expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
    }
    // After a Beat, Space plays the next one.
    await page.keyboard.press('Space');
    expect(await state(page)).toEqual({ beat: 'second', phase: 'playing', paused: 'false' });
  });

  it('says that the Beat is paused, on the stage and in the Beat outline, only while it is', async () => {
    const page = await open();
    expect(await sign(page).isVisible()).toBe(false);
    await halfway(page);
    expect(await sign(page).isVisible()).toBe(false);
    expect(await hint(page)).not.toContain('Paused');
    await page.keyboard.press('Space');
    expect(await sign(page).textContent()).toBe('❚❚ Paused');
    expect(await sign(page).isVisible()).toBe(true);
    expect(await hint(page)).toBe('Paused · Space to continue');
    await page.keyboard.press('Space');
    expect(await sign(page).isVisible()).toBe(false);
    expect(await hint(page)).not.toContain('Paused');

    for (const key of ['ArrowLeft', 'Home']) {
      await page.keyboard.press('Space');
      await page.keyboard.press('Space');
      await page.keyboard.press(key);
      expect((await state(page)).paused).toBe('false');
      expect(await sign(page).isVisible()).toBe(false);
      await page.keyboard.press('Home');
    }
  });

  it('keeps the Pause when C turns the captions off or on', async () => {
    const page = await open();
    await halfway(page);
    await page.keyboard.press('Space');
    for (const captions of ['false', 'true']) {
      await page.keyboard.press('c');
      await page.clock.runFor(10_000);
      expect(await page.evaluate(() => document.body.dataset.etokiCaptions)).toBe(captions);
      expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
    }
  });

  it('has an Autoplay button that does not look like a Pause', async () => {
    const page = await open();
    for (let i = 0; i < 2; i++) {
      expect(await page.locator('#autoplay').textContent()).not.toContain('❚❚');
      await page.keyboard.press('a');
    }
  });

  it.each([
    ['upright', { width: 390, height: 844 }],
    ['sideways', { width: 844, height: 390 }],
  ])('shows a legible sign in a corner of the stage on a phone held %s', async (_, viewport) => {
    const page = await open({ viewport, hasTouch: true, isMobile: true });
    await halfway(page);
    await page.keyboard.press('Space');
    const box = (await sign(page).boundingBox())!;
    const over = (await page.locator('#stage').boundingBox())!;
    expect(await sign(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
    expect(box.x).toBeGreaterThanOrEqual(over.x);
    expect(box.y).toBeGreaterThanOrEqual(over.y);
    expect(box.x + box.width).toBeLessThanOrEqual(over.x + over.width);
    expect(box.y + box.height).toBeLessThanOrEqual(over.y + over.height);
    // A corner, not the middle.
    expect(box.x).toBeGreaterThan(over.x + over.width / 2);
    expect(box.y + box.height).toBeLessThan(over.y + over.height / 3);
  });
});
