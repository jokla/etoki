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

/** A point of the stage, above its captions. */
async function middle(page: Page): Promise<[number, number]> {
  const box = (await page.locator('#stage').boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}
const click = async (page: Page) => page.mouse.click(...(await middle(page)));
const tap = async (page: Page) => page.touchscreen.tap(...(await middle(page)));
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
/** A finger going across the stage, from its middle. */
async function swipe(page: Page, dx: number, dy: number): Promise<void> {
  await page.locator('#stage').evaluate(
    (el, [dx, dy]) => {
      const box = el.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const at = (type: string, clientX: number, clientY: number) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', clientX, clientY, bubbles: true }));
      at('pointerdown', x, y);
      at('pointermove', x + dx!, y + dy!);
      at('pointerup', x + dx!, y + dy!);
    },
    [dx, dy],
  );
}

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

  it('stops with a click on the stage, and plays on with another', async () => {
    const page = await open();
    await halfway(page);
    await click(page);
    const paused = await stage(page);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
    expect(await stage(page)).toBe(paused);
    await click(page);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
  });

  it('pauses once while Space is held down', async () => {
    const page = await open();
    await halfway(page);
    await page.keyboard.down('Space');
    for (let i = 0; i < 3; i++) await page.keyboard.down('Space');
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
    await page.keyboard.up('Space');
    expect((await state(page)).paused).toBe('true');
  });

  it('does nothing with a click before a Beat or after it', async () => {
    const page = await open();
    for (const phase of ['ready', 'settled']) {
      await click(page);
      expect(await state(page)).toEqual({ beat: 'first', phase, paused: 'false' });
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
    }
  });

  it('steps on with a tap before and after a Beat, and pauses and continues it with one while it plays', async () => {
    const page = await open(PHONE);
    await page.keyboard.press('a'); // Autoplay off
    await tap(page);
    await page.clock.runFor(MOVING);
    await tap(page);
    const paused = await stage(page);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
    expect(await stage(page)).toBe(paused);
    expect(await hint(page)).toBe('Paused · Tap to continue');
    await tap(page);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
    await tap(page);
    expect(await state(page)).toEqual({ beat: 'second', phase: 'playing', paused: 'false' });
  });

  it('neither pauses nor continues at the end of a drag or swipe', async () => {
    const page = await open();
    await halfway(page);
    const [x, y] = await middle(page);
    for (const paused of ['false', 'true']) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 100, y, { steps: 5 });
      await page.mouse.up();
      expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused });
      for (const [dx, dy] of [[20, 0], [0, -100], [-100, 0], [100, 0]] as const) {
        await swipe(page, dx, dy);
        expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused });
      }
      await page.keyboard.press('Space');
    }
  });

  it('pauses with a click after a drag that was let go outside the stage', async () => {
    const page = await open();
    await halfway(page);
    const [x, y] = await middle(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y);
    await page.mouse.move(2, page.viewportSize()!.height - 2);
    await page.mouse.up();
    await click(page);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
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

/** With Autoplay on, plays the first Beat to its end and most of the way through the wait that follows. */
async function inTheWait(page: Page): Promise<void> {
  // A touch screen has it on already, waiting to be asked: turned off and on again, it plays.
  if ((await page.locator('#autoplay').getAttribute('aria-pressed')) === 'true') await page.keyboard.press('a');
  await page.keyboard.press('a');
  while ((await state(page)).phase !== 'settled') await page.clock.runFor(100);
  // The wait is the Script's hold of 1 s; this leaves less than 0.4 s of it.
  await page.clock.runFor(600);
  expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
}

describe('pausing Autoplay in its wait', () => {
  it.each([
    ['Space', {}, (page: Page) => page.keyboard.press('Space'), 'Space'],
    ['a click', {}, click, 'Space'],
    ['a tap', PHONE, tap, 'Tap'],
  ])('pauses it with %s, and continues with what was left of it', async (_, options, press, how) => {
    const page = await open(options);
    await inTheWait(page);
    await press(page);
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'true' });
    expect(await sign(page).isVisible()).toBe(true);
    expect(await hint(page)).toBe(`Paused · ${how} to continue`);
    expect(await page.locator('#autoplay').getAttribute('aria-pressed')).toBe('true');

    await press(page);
    expect(await sign(page).isVisible()).toBe(false);
    await page.clock.runFor(200);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
    await page.clock.runFor(300);
    expect(await state(page)).toEqual({ beat: 'second', phase: 'playing', paused: 'false' });
  });

  it('plays the next Beat at once with →, also from a paused wait', async () => {
    const page = await open();
    for (const paused of [false, true]) {
      await page.keyboard.press('Home');
      await inTheWait(page);
      if (paused) await page.keyboard.press('Space');
      await page.keyboard.press('ArrowRight');
      expect(await state(page)).toEqual({ beat: 'second', phase: 'playing', paused: 'false' });
      await page.keyboard.press('a');
    }
  });

  it('ends a Pause when Autoplay is turned on', async () => {
    const page = await open();
    await halfway(page);
    await page.keyboard.press('Space');
    await page.keyboard.press('a');
    expect((await state(page)).paused).toBe('false');
    expect(await sign(page).isVisible()).toBe(false);
    await page.clock.runFor(10_000);
    expect((await state(page)).beat).toBe('second');
  });

  it('leaves a settled Beat, with no sign, when Autoplay is turned off in a paused wait', async () => {
    const page = await open();
    await inTheWait(page);
    await page.keyboard.press('Space');
    await page.keyboard.press('a');
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
    expect(await sign(page).isVisible()).toBe(false);
    expect(await hint(page)).not.toContain('Paused');
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
  });

  it('cannot pause at the end of the last Beat, which has no wait', async () => {
    const page = await open();
    await page.keyboard.press('a');
    await page.clock.runFor(30_000);
    for (const press of [() => page.keyboard.press('Space'), () => click(page)]) {
      await press();
      expect(await state(page)).toEqual({ beat: 'second', phase: 'settled', paused: 'false' });
      expect(await sign(page).isVisible()).toBe(false);
    }
  });
});

describe('the buttons beside the stage of a phone', () => {
  const SIDEWAYS = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
  const button = (page: Page, name: 'restart' | 'play') => page.locator(`#controls .${name}`);
  const press = async (page: Page, name: 'restart' | 'play') => {
    const box = (await button(page, name).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  /** What the main button says, and whether it is highlighted as the thing to press. */
  const main = (page: Page) => button(page, 'play').evaluate((el) => `${el.textContent}${el.classList.contains('due') ? ' (due)' : ''}`);
  const until = async (page: Page, beat: string, phase: string) => {
    for (let i = 0; i < 200; i++) {
      const now = await state(page);
      if (now.beat === beat && now.phase === phase) return;
      await page.clock.runFor(100);
    }
    expect(await state(page)).toMatchObject({ beat, phase });
  };

  it.each([['upright', PHONE], ['sideways', SIDEWAYS]])('play, pause and continue through to the end, and play again, held %s', async (_, options) => {
    const page = await open(options);
    // On by default, but nothing plays before it is asked to.
    expect(await page.locator('#autoplay').getAttribute('aria-pressed')).toBe('true');
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'ready', paused: 'false' });
    expect(await main(page)).toBe('▶ Play (due)');
    expect(await button(page, 'restart').isDisabled()).toBe(true);
    expect(await page.locator('#controls button').count()).toBe(3);
    const place = await button(page, 'play').boundingBox();
    const onStage = (await page.locator('#stage').boundingBox())!;
    expect(place!.x >= onStage.x + onStage.width || place!.y >= onStage.y + onStage.height).toBe(true);
    expect(place!.x + place!.width).toBeLessThanOrEqual(options.viewport.width);

    await press(page, 'play');
    await page.clock.runFor(MOVING);
    expect(await main(page)).toBe('❚❚ Pause');
    expect(await button(page, 'restart').isDisabled()).toBe(false);
    await press(page, 'play');
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'true' });
    expect(await main(page)).toBe('▶ Play (due)');
    await press(page, 'play');
    await until(page, 'first', 'settled');
    expect(await main(page)).toBe('❚❚ Pause');
    await until(page, 'second', 'settled');
    expect(await main(page)).toBe('↺ Play again (due)');
    expect(await button(page, 'play').boundingBox()).toEqual(place);

    await press(page, 'play');
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'false' });
  });

  it('starts over from anywhere, also from a Pause', async () => {
    const page = await open(PHONE);
    await press(page, 'play');
    await until(page, 'second', 'playing');
    await press(page, 'play');
    expect((await state(page)).paused).toBe('true');
    await press(page, 'restart');
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'false' });
  });

  it('plays one Beat at a time with Autoplay turned off, also before the first', async () => {
    const page = await open(PHONE);
    await page.locator('#autoplay').click();
    expect(await page.locator('#autoplay').getAttribute('aria-pressed')).toBe('false');
    await press(page, 'play');
    await until(page, 'first', 'settled');
    await page.clock.runFor(10_000);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'settled', paused: 'false' });
    expect(await main(page)).toBe('▶ Play (due)');
    await press(page, 'play');
    expect(await state(page)).toMatchObject({ beat: 'second' });
  });

  it('closes the outline over the stage once a Beat is picked, and when turned sideways', async () => {
    const page = await open(SIDEWAYS);
    const outline = page.locator('#outline');
    expect(await outline.isVisible()).toBe(false);
    await page.locator('#controls .beats').click();
    expect(await outline.isVisible()).toBe(true);
    await outline.locator('[data-etoki-beat="second"]').click();
    expect(await outline.isVisible()).toBe(false);
    expect((await state(page)).beat).toBe('second');

    await page.setViewportSize(PHONE.viewport);
    await expect.poll(() => outline.isVisible()).toBe(true);
    // Held upright it is below the stage, and stays.
    await outline.locator('[data-etoki-beat="first"]').click();
    expect(await outline.isVisible()).toBe(true);
    await page.setViewportSize(SIDEWAYS.viewport);
    await expect.poll(() => outline.isVisible()).toBe(false);
  });

  it('plays a Beat picked in the outline', async () => {
    const page = await open(PHONE);
    await page.locator('#outline [data-etoki-beat="second"]').click();
    await until(page, 'second', 'settled');
  });
});

describe('Back with Autoplay on', () => {
  it('plays the Beat before again, from its start', async () => {
    const page = await open();
    await inTheWait(page);
    await page.clock.runFor(600);
    expect((await state(page)).beat).toBe('second');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowLeft');
    await page.clock.runFor(100);
    expect(await state(page)).toEqual({ beat: 'first', phase: 'playing', paused: 'false' });
  });
});
