/** Seam B for the labels of an Assembly in the Presentation: they hide while the product moves, and come back where it rests. */
import type { Page } from 'playwright';
import { beforeAll, describe, expect, it } from 'vitest';
import { drag, open, picture, presentation, PRODUCT, shown, step, type InPage } from './support/stage.ts';

describe('labels of an Assembly in the Presentation', () => {
  let file: string;
  beforeAll(() => {
    file = presentation('labelled', {
      beats: ['{ id: named, say: "{device label} Here are its parts.", hold: 1s }', '{ id: more, say: Look at them., hold: 3s }'],
    });
  }, 120_000);

  /** The labels on the stage: how much of them is seen, 0..1, and where their boxes are. */
  const labels = (page: Page) =>
    page.evaluate(() => {
      const over = document.querySelector('#stage [data-etoki-role="over-picture"]')!;
      const style = getComputedStyle(over);
      return { seen: style.visibility === 'hidden' ? 0 : Number(style.opacity), at: [...over.querySelectorAll('rect')].map((r) => `${r.getAttribute('x')},${r.getAttribute('y')}`) };
    });
  const seen = (page: Page, share: 0 | 1) =>
    page.waitForFunction((share) => {
      const style = getComputedStyle(document.querySelector('#stage [data-etoki-role="over-picture"]')!);
      return (style.visibility === 'hidden' ? 0 : Number(style.opacity)) === share;
    }, share);
  /**
   * Does something that hides the labels, and waits until they have been hidden since. The page itself
   * looks at every frame: they come back so soon that a look from outside can miss it on a busy machine.
   */
  async function hidesThem(page: Page, act: () => Promise<unknown>): Promise<void> {
    await page.evaluate(() => {
      const watch = { hidden: false };
      Object.assign(window, { watch });
      const look = () => {
        const over = document.querySelector('#stage [data-etoki-role="over-picture"]');
        watch.hidden ||= over !== null && getComputedStyle(over).visibility === 'hidden';
        if (!watch.hidden) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await act();
    await page.waitForFunction(() => (window as unknown as { watch: { hidden: boolean } }).watch.hidden);
  }
  const svg = (page: Page) => page.evaluate(() => [...document.querySelectorAll('#stage > svg')].map((s) => s.outerHTML).join(''));
  /** Counts the changes to the stage for half a second. */
  const changes = (page: Page) =>
    page.evaluate(async () => {
      let count = 0;
      const observer = new MutationObserver((records) => (count += records.length));
      observer.observe(document.getElementById('stage')!, { subtree: true, childList: true, attributes: true, characterData: true });
      await (window as unknown as InPage).run(0.5);
      observer.disconnect();
      return count;
    });

  it('hide while the product is turned, come back at new places once it rests, and are as before at the Script\'s camera', async () => {
    const page = await open(file);
    await step(page, 'named');
    const before = { svg: await svg(page), picture: await picture(page), labels: await labels(page) };
    expect(before.labels.seen).toBe(1);
    expect(before.labels.at.length).toBe(3);

    await hidesThem(page, () => drag(page, PRODUCT, [200, 70]));
    // Still turning, for longer than it takes to rest.
    const turning = await page.evaluate(async () => {
      const stage = document.getElementById('stage')!;
      const over = document.querySelector('#stage [data-etoki-role="over-picture"]')!;
      const looks: string[] = [];
      for (let i = 0; i < 8; i++) {
        stage.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: 204 + 4 * i, clientY: 70, bubbles: true }));
        await (window as unknown as InPage).run(0.1);
        looks.push(getComputedStyle(over).visibility);
      }
      return looks;
    });
    expect(turning).toEqual(Array(8).fill('hidden'));
    // At rest, with the button still down.
    await seen(page, 1);
    const turned = await labels(page);
    expect(turned.at.length).toBeGreaterThan(0);
    expect(turned.at).not.toEqual(before.labels.at);
    // Sharp again, too, where it was drawn with fewer pixels as it moved.
    await shown(page);
    expect(await changes(page)).toBe(0);
    await page.mouse.up();

    // The way back, to the same Beat.
    await page.keyboard.press('Home');
    expect((await labels(page).catch(() => ({ seen: 0 }))).seen).toBeLessThan(1);
    await step(page, 'named');
    await seen(page, 1);
    expect(await picture(page)).toBe(before.picture);
    await expect.poll(() => svg(page)).toBe(before.svg);
  }, 60_000);

  it('fade out on the way back, and return once the camera is back', async () => {
    const page = await open(file);
    await step(page, 'named');
    await drag(page, PRODUCT, [280, 30]);
    await page.mouse.up();
    await seen(page, 1);
    // Steps on to the next Beat, which plays while the camera goes back; sampled every frame.
    const samples = await page.evaluate(async () => {
      const samples: { back: boolean; seen: number }[] = [];
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      const start = performance.now();
      while (performance.now() - start < 3000) {
        await new Promise(requestAnimationFrame);
        const over = document.querySelector('#stage [data-etoki-role="over-picture"]')!;
        const style = getComputedStyle(over);
        samples.push({ back: document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand === 'back', seen: style.visibility === 'hidden' ? 0 : Number(style.opacity) });
        if (samples.at(-1)!.seen === 1 && !samples.at(-1)!.back) break;
      }
      return samples;
    });
    const back = samples.filter((s) => s.back);
    expect(back.length).toBeGreaterThan(3);
    expect(back.at(-1)!.seen).toBe(0);
    expect(back.every((s, i) => i === 0 || s.seen <= back[i - 1]!.seen)).toBe(true);
    expect(samples.at(-1)).toEqual({ back: false, seen: 1 });
  }, 60_000);

  it('come back on a product turned in a Pause, and after it goes on', async () => {
    const page = await open(file);
    // In one go, so that the Beat is still in the middle.
    await page.evaluate(() => {
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', ' ']) document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    });
    await page.waitForFunction(() => document.body.dataset.etokiPaused === 'true');
    await shown(page);
    await seen(page, 1);
    const paused = await labels(page);
    await hidesThem(page, () => drag(page, PRODUCT, [280, 30]));
    await page.mouse.up();
    await seen(page, 1);
    expect((await labels(page)).at).not.toEqual(paused.at);
    await hidesThem(page, () => page.keyboard.press(' '));
    await seen(page, 1);
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    await shown(page);
    expect((await labels(page)).at).toEqual(paused.at);
  }, 60_000);

  it('come back for where the camera stands when it is paused on its way back', async () => {
    const page = await open(file);
    // With captions on, the Beat plays for as long as its narration.
    await page.keyboard.press('c');
    await page.evaluate(() => {
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', ' ']) document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    });
    await shown(page);
    await seen(page, 1);
    const script = await labels(page);
    await hidesThem(page, () => drag(page, PRODUCT, [280, 30]));
    await page.mouse.up();
    await seen(page, 1);
    // In one go, so that the way back has not ended before it is paused.
    await hidesThem(page, () =>
      page.evaluate(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      }),
    );
    await seen(page, 1);
    expect(await page.evaluate(() => [document.body.dataset.etokiPaused, document.querySelector<HTMLElement>('[data-etoki-picture]')!.dataset.etokiByHand])).toEqual(['true', 'back']);
    expect((await labels(page)).at).not.toEqual(script.at);
    expect(await changes(page)).toBe(0);
    await page.keyboard.press(' ');
    await shown(page);
    await seen(page, 1);
    expect((await labels(page)).at).toEqual(script.at);
  }, 60_000);
});
