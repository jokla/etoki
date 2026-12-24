/** Seam B for taking hold of an Assembly in the Presentation with the mouse, the wheel and fingers, and on a phone. How it looks in a Style makes no difference here. */
import type { Page } from 'playwright';
import { beforeAll, describe, expect, it } from 'vitest';
import { drag, open, picture, PRODUCT, productWidth, shown, step, stepped, swipe, wait } from './support/stage.ts';

describe('an Assembly taken hold of in the Presentation', () => {
  let file: string;
  let script: Record<string, string>;
  beforeAll(async () => {
    ({ file, script } = await stepped('hand'));
  }, 120_000);

  it('glides back as soon as autoplay plays the Beat, not at its end', async () => {
    const page = await open(file);
    await drag(page, PRODUCT, [220, 60]);
    await page.mouse.up();
    await shown(page);
    expect(await page.evaluate(() => document.body.dataset.etokiPhase)).toBe('ready');
    // In one go: the Beat is short.
    const [beat, hand] = await page.evaluate(async () => {
      document.getElementById('autoplay')!.click();
      while (document.body.dataset.etokiPhase !== 'playing') await new Promise(requestAnimationFrame);
      return [document.body.dataset.etokiBeat, document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand];
    });
    expect([beat, hand]).toEqual(['whole', 'back']);
  }, 60_000);

  it('lets go when a key steps on in the middle of a drag, whatever the mouse still does', async () => {
    const page = await open(file);
    await step(page, 'whole');
    await drag(page, PRODUCT, [220, 60]);
    await page.keyboard.press('ArrowRight');
    await page.mouse.move(80, 100, { steps: 5 });
    // Skip to the settled frame, unless the Beat got there by itself meanwhile.
    await page.evaluate(() => {
      if (document.body.dataset.etokiPhase === 'playing') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
    await page.waitForFunction(() => document.body.dataset.etokiBeat === 'open' && document.body.dataset.etokiPhase === 'settled');
    await page.mouse.move(200, 40, { steps: 5 });
    await page.mouse.up();
    await shown(page);
    expect(await picture(page)).toBe(script['open']);
  }, 60_000);

  it('is zoomed by the wheel on the product, not beside it', async () => {
    const page = await open(file);
    await step(page, 'whole');
    await page.mouse.move(6, 6);
    await page.mouse.wheel(0, -200);
    await wait(page, 0.2);
    expect(await picture(page)).toBe(script['whole']);
    const width = () => productWidth(page);
    const before = await width();
    await page.mouse.move(...PRODUCT);
    await page.mouse.wheel(0, 300);
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand === 'turned');
    await shown(page);
    expect(await width()).toBeLessThan(before * 0.8);
    await step(page, 'open');
    expect(await picture(page)).toBe(script['open']);
  }, 60_000);

  it('draws nothing while nothing changes on a phone held upright, where the stage takes its height from the picture', async () => {
    const page = await open(file, { viewport: { width: 390, height: 844 }, hasTouch: true, asItIs: true });
    const pictures = () => page.evaluate(() => (window as unknown as { seen: { pictures: number } }).seen.pictures);
    await step(page, 'whole');
    // Time for a moving picture to be drawn sharp.
    await wait(page, 0.5);
    const settled = await pictures();
    await wait(page, 0.5);
    expect(await pictures()).toBe(settled);
  }, 60_000);

  describe('on a touch screen', () => {
    const beat = (page: Page) => page.evaluate(() => document.body.dataset.etokiBeat);

    it('is turned by a swipe that starts on it, also up and down, while one elsewhere does nothing', async () => {
      const page = await open(file, { hasTouch: true });
      await step(page, 'whole');
      for (const to of [[90, 76], [160, 150]] as const) {
        const before = await picture(page);
        await swipe(page, [PRODUCT, to]);
        await shown(page);
        expect(await beat(page)).toBe('whole');
        expect(await picture(page)).not.toBe(before);
      }
      const turned = await picture(page);
      for (const [from, to] of [[100, 40], [40, 100]] as const) await swipe(page, [[from, 6], [to, 6]]);
      expect(await beat(page)).toBe('whole');
      expect(await picture(page)).toBe(turned);
      // A tap is no swipe: it steps on the product too.
      await page.touchscreen.tap(...PRODUCT);
      await page.waitForFunction(() => document.body.dataset.etokiBeat === 'open');
    }, 60_000);

    it('is zoomed by a pinch, which never steps', async () => {
      const page = await open(file, { hasTouch: true });
      await step(page, 'whole');
      const before = await productWidth(page);
      await swipe(page, [[100, 76], [140, 76]], [[220, 76], [180, 76]]);
      await shown(page);
      expect(await beat(page)).toBe('whole');
      expect(await productWidth(page)).toBeLessThan(before * 0.6);
      await swipe(page, [[20, 6], [120, 6]], [[300, 6], [200, 6]]);
      expect(await beat(page)).toBe('whole');
    }, 60_000);
  });
});
