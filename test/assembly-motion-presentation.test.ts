/** Seam B for an Assembly that the Script moves in the Presentation: a Movement, another place, and one that comes later. */
import type { Page } from 'playwright';
import { beforeAll, describe, expect, it } from 'vitest';
import { boxGlb, turnedBy } from './support/glb.ts';
import { drag, open, picture, playAndPause, presentation, PRODUCT, productWidth, shown, step, wait } from './support/stage.ts';

describe('a Movement in the Presentation', () => {
  let file: string;
  beforeAll(() => {
    const shapes = boxGlb(
      [{ name: 'case', box: [[-10, 0, -5], [10, 6, 5]], colour: [0.8, 0.02, 0.02] }, { name: 'lid', translation: [-10, 6, 0], box: [[0, 0, -5], [20, 2, 5]], colour: [0.02, 0.05, 0.8] }],
      [{ name: 'open', channels: [{ node: 'lid', path: 'rotation', times: [0, 3], values: [[0, 0, 0, 1], turnedBy([0, 0, 1], 80)] }] }],
    );
    file = presentation('movement', { shapes, beats: ['{ id: closed, say: Look at this. }', '{ id: open, say: "{device play open} Look at this.", hold: 4s }', '{ id: shut, say: "{device play open back 1s} Look at this.", hold: 2s }'] });
  }, 60_000);
  const press = (page: Page, key: string) => page.keyboard.press(key);

  it('plays live, pauses, is turned by hand, goes on to its end, and going back shows its start', async () => {
    const page = await open(file);
    await step(page, 'closed');
    const closed = await picture(page);
    await playAndPause(page, 0.7);
    const middle = await picture(page);
    expect(middle).not.toBe(closed);
    await wait(page, 0.3);
    expect(await picture(page)).toBe(middle);

    await drag(page, PRODUCT, [220, 60]);
    await page.mouse.up();
    await shown(page);
    expect(await picture(page)).not.toBe(middle);
    await press(page, ' ');
    // It moves on, and is not at its end at once.
    await page.waitForFunction(() => document.body.dataset.etokiPaused !== 'true');
    expect(await page.evaluate(() => document.body.dataset.etokiPhase)).toBe('playing');
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    await shown(page);
    const end = await picture(page);
    expect(new Set([closed, middle, end]).size).toBe(3);

    await press(page, 'ArrowLeft');
    await shown(page);
    expect(await picture(page)).toBe(closed);
    // Stepped over, it ends in the same picture; and played back, in the one it began with.
    await step(page, 'open');
    expect(await picture(page)).toBe(end);
    await step(page, 'shut');
    expect(await picture(page)).toBe(closed);
  }, 60_000);
});

describe('an Assembly moved to another place in the Presentation', () => {
  const settled = (page: Page) => page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');

  it('is company there: a Pause does not offer to turn it, only a drag that starts on it does, and stepping back brings it home', async () => {
    const file = presentation('aside', {
      stage: ['places: { corner: { x: 0.75, y: 0, width: 0.25, height: 0.25 } }'],
      beats: ['{ id: look, say: Look at this. }', '{ id: aside, say: "{device move corner 0.3s} {all focus +2.5s} It waits there while something else is explained.", hold: 3s }'],
    });
    const page = await open(file);
    const home = await picture(page);
    expect(await productWidth(page)).toBeGreaterThan(200);
    await step(page, 'look');
    await playAndPause(page, 0.7);
    // Written in the frame after the one that drew the picture.
    await expect.poll(() => page.locator('#paused').textContent()).toBe('❚❚ Paused');
    const small = await picture(page);
    expect(await productWidth(page)).toBeLessThanOrEqual(80);
    // Where nothing is, a drag turns nothing.
    await drag(page, [100, 100], [160, 100]);
    await page.mouse.up();
    await shown(page);
    expect(await picture(page)).toBe(small);
    // On it, it does.
    await drag(page, [280, 19], [310, 30]);
    await page.mouse.up();
    await shown(page);
    expect(await picture(page)).not.toBe(small);
    await page.keyboard.press(' ');
    await settled(page);
    await shown(page);
    expect(await picture(page)).toBe(small);
    await page.keyboard.press('ArrowLeft');
    await shown(page);
    expect(await picture(page)).toBe(home);
  }, 60_000);

  it('is not drawn again while it rests there and something else moves', async () => {
    const file = presentation(
      'rests',
      { stage: ['places: { corner: { x: 0.75, y: 0, width: 0.25, height: 0.25 } }'], beats: ['{ id: aside, say: "{device move corner 0s} It waits there." }', '{ id: other, say: "{big appear 0s} {big orbit 2s} Something else is explained.", hold: 2s }'] },
      (script) => script.replace('chapters:', '  - { id: big, component: 3d/assembly, model: device }\nchapters:'),
    );
    const page = await open(file);
    await step(page, 'aside');
    await page.evaluate(() => {
      const watched = Object.assign(window, { asked: 0 });
      new MutationObserver(() => watched.asked++).observe(document.querySelector('[data-etoki-picture="device"]')!, { attributeFilter: ['data-etoki-ready'] });
    });
    await page.keyboard.press('ArrowRight');
    await settled(page);
    await shown(page);
    // Drawn once as the Beat starts, and once as it ends; each says that it is on its way and that it is there.
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBeLessThanOrEqual(4);
  }, 60_000);
});

// In Firefox each stopped the Presentation for half a second, in the middle of its first moving frames.
describe('an Assembly that comes later in the Presentation', () => {
  it.each([
    ['as the product looks', '{ background: "#20486c" }'],
    ['in a Style', '{ style: papercut }'],
  ])('has all it is drawn with before it appears, fading and solid: %s', async (_, theme) => {
    const file = presentation(
      `later-${theme.length}`,
      { theme, stage: ['visible: true'], beats: ['{ id: look, say: Look at this. }', '{ id: later, say: "{device hide 0.2s} {late appear 0.4s +0.3s} Here is another one.", hold: 1s }'] },
      (script) => script.replace('chapters:', '  - { id: late, component: 3d/assembly, model: device }\nchapters:'),
    );
    const page = await open(file);
    await step(page, 'look');
    const programs = () => page.evaluate(() => (window as unknown as { seen: { programs: number } }).seen.programs);
    // Opened in the background: until nothing more is made.
    for (let before = -1, now = await programs(); now !== before; ) {
      await wait(page, 0.7);
      [before, now] = [now, await programs()];
    }
    const before = await programs();
    expect(before).toBeGreaterThan(0);
    // Played, not skipped through, so that it is also seen half there.
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.body.dataset.etokiBeat === 'later' && document.body.dataset.etokiPhase === 'settled');
    await shown(page);
    expect(await programs()).toBe(before);
  }, 60_000);
});
