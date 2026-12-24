/** Seam B for pausing a Beat with an Assembly in the Presentation: taking hold of the product, and its way back. */
import { chromium, type BrowserContextOptions, type Page } from 'playwright';
import { beforeAll, describe, expect, it } from 'vitest';
import { difference, drag, open, picture, presentation, PRODUCT, shown, step, swipe, wait, wheel, type InPage } from './support/stage.ts';

describe('pausing a Beat with an Assembly', () => {
  let file: string;
  beforeAll(() => {
    // Narration long enough that the Beat still plays, with captions on, when the test has done its part.
    // With captions off it settles at once, and Autoplay waits as long.
    file = presentation('long', { beats: [`{ id: long, say: "${'Look at this product. '.repeat(20)}" }`, '{ id: after, say: Look at this. }'] });
  }, 60_000);

  const paused = (page: Page) => page.evaluate(() => `${document.body.dataset.etokiPhase} ${document.body.dataset.etokiPaused}`);
  async function playing(options: BrowserContextOptions = {}): Promise<Page> {
    const page = await open(file, options);
    await page.keyboard.press('c');
    await page.keyboard.press('ArrowRight');
    await shown(page);
    expect(await paused(page)).toBe('playing false');
    return page;
  }

  /** With Autoplay on, in its wait at the end of the first Beat. */
  async function waiting(options: BrowserContextOptions = {}): Promise<Page> {
    const page = await open(file, options);
    await page.keyboard.press('a');
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    await shown(page);
    expect(await paused(page)).toBe('settled false');
    return page;
  }

  /** Beside the product. */
  const BESIDE = [6, 6] as const;
  type Hand = (page: Page, at: readonly [number, number]) => Promise<unknown>;
  const HANDS: [string, BrowserContextOptions, Hand][] = [
    ['drag', {}, async (page, [x, y]) => {
      await drag(page, [x, y], [x + 40, y + 10]);
      await page.mouse.up();
    }],
    ['wheel', {}, (page, at) => wheel(page, at, 100)],
    // Up and down, which does not step beside the product.
    ['swipe', { hasTouch: true }, (page, [x, y]) => swipe(page, [[x, y], [x, y + 60]])],
    ['pinch', { hasTouch: true }, (page, [x, y]) => swipe(page, [[x, y], [x + 20, y]], [[x + 100, y], [x + 80, y]])],
  ];
  const WHILE = [['a playing Beat', playing, 'playing'], ["Autoplay's wait", waiting, 'settled']] as const;

  describe.each(WHILE)('while it is %s', (_, reach, phase) => {
    it.each(HANDS)('pauses when the product is taken hold of with a %s, not beside it', async (_, options, hand) => {
      const page = await reach(options);
      await hand(page, BESIDE);
      expect(await paused(page)).toBe(`${phase} false`);
      const before = await picture(page);
      await hand(page, PRODUCT);
      await shown(page);
      expect(await paused(page)).toBe(`${phase} true`);
      expect(await picture(page)).not.toBe(before);
      // And stays paused, turned, under the same hand again.
      await hand(page, PRODUCT);
      expect(await paused(page)).toBe(`${phase} true`);
    }, 60_000);
  });

  it.each([
    ['drag', {}, async (page: Page) => {
      await drag(page, BESIDE, [66, 16]);
      await page.mouse.up();
    }],
    ['swipe', { hasTouch: true }, (page: Page) => swipe(page, [[100, 6], [40, 6]])],
  ] as const)('is turned in a Pause by a %s anywhere on the stage, which does not step', async (_, options, hand) => {
    const page = await playing(options);
    await page.keyboard.press(' ');
    await shown(page);
    const before = await picture(page);
    await hand(page);
    await shown(page);
    expect(await paused(page)).toBe('playing true');
    expect(await page.evaluate(() => document.body.dataset.etokiBeat)).toBe('long');
    expect(await picture(page)).not.toBe(before);
  }, 60_000);

  it('is left alone by a wheel that only goes sideways', async () => {
    const page = await playing();
    await page.evaluate(([x, y]) => document.getElementById('stage')!.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaX: 80, deltaY: 0, cancelable: true })), PRODUCT);
    expect(await paused(page)).toBe('playing false');
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand)).toBeUndefined();
  }, 60_000);

  it('is turned without a Pause or a sign before a Beat and after it', async () => {
    const page = await open(file);
    for (const phase of ['ready', 'settled']) {
      if (phase === 'settled') await step(page, 'long');
      const before = await picture(page);
      await drag(page, PRODUCT, [220, 60]);
      await page.mouse.up();
      await wheel(page, PRODUCT, 100);
      await shown(page);
      expect(await picture(page)).not.toBe(before);
      expect(await paused(page)).toBe(`${phase} false`);
      expect(await page.locator('#paused').isVisible()).toBe(false);
    }
  }, 60_000);

  it('goes on at once while the camera glides back, to exactly the Script\'s picture', async () => {
    const page = await playing();
    const script = await picture(page);
    await drag(page, PRODUCT, [280, 30]);
    await page.mouse.up();
    await shown(page);
    expect(await paused(page)).toBe('playing true');
    const [atOnce, later] = await page.evaluate(async () => {
      const sample = () => ({ paused: document.body.dataset.etokiPaused, hand: document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand, played: parseFloat(document.querySelector<HTMLElement>('#outline .current .bar span')!.style.width) });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      const atOnce = sample();
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return [atOnce, sample()];
    });
    expect([atOnce.paused, atOnce.hand, later.hand]).toEqual(['false', 'back', 'back']);
    expect(later.played).toBeGreaterThan(atOnce.played);
    await shown(page);
    expect(await picture(page)).toBe(script);
  }, 60_000);

  it('pauses again when taken hold of on the way back, without a jump', async () => {
    const page = await playing();
    const script = await picture(page);
    await drag(page, PRODUCT, [280, 30]);
    await page.mouse.up();
    await shown(page);
    const turned = await picture(page);
    // In one go, so that the way back does not go on in between. The wheel turns so little that it cannot be seen.
    const before = await page.evaluate(async ([x, y]) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      await (window as unknown as InPage).run(0.4);
      const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
      // While it moves, the painter's own canvas shows it, whose pixels can be read only in the frame that drew them.
      await new Promise(requestAnimationFrame);
      const own = [...document.querySelectorAll<HTMLCanvasElement>('#stage > canvas')].find((c) => c !== canvas && c.style.visibility !== 'hidden');
      if (own === undefined) throw new Error('not on its own canvas');
      const [all, some] = [canvas.getBoundingClientRect(), own.getBoundingClientRect()];
      const copy = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
      const scale = 320 / all.width;
      copy.getContext('2d')!.drawImage(own, (some.x - all.x) * scale, (some.y - all.y) * scale, some.width * scale, some.height * scale);
      const before = copy.toDataURL();
      if (canvas.dataset.etokiByHand !== 'back') throw new Error('already back');
      document.getElementById('stage')!.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: 1, cancelable: true }));
      return before;
    }, PRODUCT);
    await shown(page);
    expect(await paused(page)).toBe('playing true');
    const held = await picture(page);
    // Without its lowest part, which fades out: on the painter's own canvas CSS does that.
    const upper = (url: string) =>
      page.evaluate(async (url) => {
        const copy = Object.assign(document.createElement('canvas'), { width: 320, height: 138 });
        copy.getContext('2d')!.drawImage(await createImageBitmap(await (await fetch(url)).blob()), 0, 0);
        return copy.toDataURL();
      }, url);
    expect(await difference(page, await upper(held), await upper(before))).toBeLessThan(0.5);
    expect(await difference(page, held, script)).toBeGreaterThan(2);
    expect(await difference(page, held, turned)).toBeGreaterThan(2);
    await wait(page, 0.3);
    expect(await picture(page)).toBe(held);
  }, 60_000);

  it('stops the camera on its way back, and goes on with it once continued', async () => {
    const page = await playing();
    const script = await picture(page);
    await drag(page, PRODUCT, [280, 30]);
    await page.mouse.up();
    await shown(page);
    // In one go, so that the way back has not ended before it is paused.
    await page.evaluate(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    });
    expect(await paused(page)).toBe('playing true');
    const stopped = await picture(page);
    expect(await difference(page, stopped, script)).toBeGreaterThan(2);
    // Longer than the whole way back takes.
    await wait(page, 2.5);
    expect(await picture(page)).toBe(stopped);
    await page.keyboard.press(' ');
    await shown(page);
    expect(await picture(page)).toBe(script);
  }, 60_000);

  it("keeps a turned product where it is when Autoplay is turned off in a paused wait", async () => {
    const page = await waiting();
    await drag(page, PRODUCT, [280, 30]);
    await page.mouse.up();
    await shown(page);
    const turned = await picture(page);
    await page.keyboard.press('a');
    expect(await paused(page)).toBe('settled false');
    await wait(page, 1);
    expect(await picture(page)).toBe(turned);
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand)).toBe('turned');
  }, 60_000);

  it('does not say that the product can be turned while none of its Parts is there yet', async () => {
    const all = (action: string) => ['left', 'middle', 'right'].map((part) => `{device.${part} ${action}}`).join(' ');
    const page = await open(presentation('appearing', { beats: [`{ id: gone, say: "${all('hide')} Gone." }`, `{ id: late, say: "${'Wait for it. '.repeat(20)}${all('appear')} Here." }`] }));
    await step(page, 'gone');
    await page.keyboard.press('c');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press(' ');
    await shown(page);
    expect(await paused(page)).toBe('playing true');
    await expect.poll(() => page.locator('#paused').textContent()).toBe('❚❚ Paused');
  }, 60_000);

  it('says that the product can be turned, but not over a still', async () => {
    const sign = (page: Page) => page.locator('#paused').textContent();
    const live = await playing();
    await live.keyboard.press(' ');
    expect(await sign(live)).toBe('❚❚ Paused · drag to turn');
    const without = await chromium.launch({ args: ['--disable-3d-apis'] });
    try {
      const page = await open(file, { from: without, ready: 'still' });
      await page.keyboard.press('c');
      await page.keyboard.press('ArrowRight');
      await shown(page, 'still');
      await page.keyboard.press(' ');
      await shown(page, 'still');
      expect(await paused(page)).toBe('playing true');
      expect(await sign(page)).toBe('❚❚ Paused');
    } finally {
      await without.close();
    }
  }, 60_000);

  it('shows its sign on top of what is on the stage', async () => {
    const page = await open(file, { asItIs: true, viewport: { width: 1280, height: 640 } });
    await page.evaluate(() => {
      for (const key of ['ArrowRight', ' ']) document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    });
    await shown(page);
    expect(await paused(page)).toBe('playing true');
    const sign = page.locator('#paused');
    // Its left end, which lies over the frame; the right one may lie beside it, where nothing could hide it.
    const clip = { ...(await sign.boundingBox())!, width: 60 };
    const seen = await page.screenshot({ clip });
    await sign.evaluate((sign) => (sign.style.visibility = 'hidden'));
    expect((await page.screenshot({ clip })).equals(seen)).toBe(false);
  });

  it('pauses and continues with a click on the product, not at the end of a drag', async () => {
    const page = await playing();
    const dragged = async (from: readonly [number, number]) => {
      await drag(page, from, [from[0] + 60, from[1] + 10]);
      await page.mouse.up();
      return paused(page);
    };
    expect(await dragged(BESIDE)).toBe('playing false');
    await page.mouse.click(...PRODUCT);
    expect(await paused(page)).toBe('playing true');
    expect(await dragged(PRODUCT)).toBe('playing true');
    await page.mouse.click(...PRODUCT);
    expect(await paused(page)).toBe('playing false');
    // Taken hold of, it pauses, and letting go does not continue.
    expect(await dragged(PRODUCT)).toBe('playing true');
  }, 60_000);

  it('pauses and continues with a tap on the product, not at the end of a swipe or pinch', async () => {
    const page = await playing({ hasTouch: true });
    for (const state of ['playing true', 'playing false']) {
      await page.touchscreen.tap(...PRODUCT);
      expect(await paused(page)).toBe(state);
    }
    await swipe(page, [[100, 6], [100, 6]], [[220, 6], [220, 6]]);
    expect(await paused(page)).toBe('playing false');
    await swipe(page, [PRODUCT, [90, 76]]);
    await swipe(page, [[100, 76], [140, 76]], [[220, 76], [180, 76]]);
    expect(await paused(page)).toBe('playing true');
  }, 60_000);
});
