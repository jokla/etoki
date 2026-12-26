/**
 * Seam B for how an Assembly is drawn in the Presentation, as the product looks and in a Style: by the Script and turned,
 * no more often than needed, and as stills where it cannot be drawn. What the hand does (assembly-hand-presentation), pauses,
 * labels and moving products have files of their own, to run side by side.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { beforeAll, describe, expect, it } from 'vitest';
import { sizeWarning } from '../src/presentation/html.ts';
import { loadProject } from '../src/project/load.ts';
import { difference, drag, open, picture, presentation, PRODUCT, shown, step, stepped, wait } from './support/stage.ts';

describe.each([
  ['', {}],
  [' in a Style', { theme: '{ style: sketch }' }],
])('an Assembly%s in the Presentation', (name, project) => {
  let file: string;
  let script: Record<string, string>;
  beforeAll(async () => {
    ({ file, script } = await stepped(`stepped${name.replaceAll(' ', '-')}`, project));
  }, 120_000);

  it("turns when dragged and stays so, and the next step glides back to exactly the Script's picture", async () => {
    const page = await open(file);
    await step(page, 'whole');
    await drag(page, PRODUCT, [220, 60]);
    await page.mouse.up();
    await shown(page);
    const turned = await picture(page);
    expect(turned).not.toBe(script['whole']);
    await wait(page, 0.3);
    expect(await picture(page)).toBe(turned);

    await step(page, 'open');
    expect(await picture(page)).toBe(script['open']);
    // Also backwards, where the Script's camera jumps.
    await drag(page, PRODUCT, [100, 90]);
    await page.mouse.up();
    await page.keyboard.press('ArrowLeft');
    await shown(page);
    expect(await picture(page)).toBe(script['whole']);
  }, 60_000);

  it('draws nothing while nothing changes', async () => {
    const page = await open(file);
    const draws = () => page.evaluate(() => (window as unknown as { seen: { draws: number } }).seen.draws);
    await step(page, 'whole');
    await page.mouse.move(150, 70);
    const settled = await draws();
    await wait(page, 0.5);
    expect(await draws()).toBe(settled);
    await drag(page, PRODUCT, [220, 60]);
    await shown(page);
    const turned = await draws();
    expect(turned).toBeGreaterThan(settled);
    await wait(page, 0.5);
    expect(await draws()).toBe(turned);
  }, 60_000);

  it('draws it once while a Beat plays that does not change it', async () => {
    const page = await open(file);
    const draws = () => page.evaluate(() => (window as unknown as { seen: { pictures: number } }).seen.pictures);
    // With captions the Beat plays to the end of its narration.
    await page.keyboard.press('c');
    const before = await draws();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'playing');
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    // Once when it plays, and once more when it settles, at most.
    expect(await draws()).toBeLessThanOrEqual(before + 2);
  }, 60_000);

  it('shows the still while the browser takes WebGL away, and goes on live when it gives it back', async () => {
    const page = await open(file);
    await step(page, 'whole');
    await step(page, 'open');
    const webgl = (what: 'loseContext' | 'restoreContext') =>
      page.evaluate((what) => {
        const w = window as unknown as { seen: { contexts: WebGL2RenderingContext[] }; lose?: WEBGL_lose_context };
        w.lose ??= w.seen.contexts.find((c) => !c.isContextLost() && c.canvas.width === 320)!.getExtension('WEBGL_lose_context')!;
        w.lose[what]();
      }, what);
    await webgl('loseContext');
    await shown(page, 'still');
    const still = await picture(page);
    // Nothing to turn, and stepping works.
    await drag(page, PRODUCT, [220, 60]);
    await page.mouse.up();
    expect(await picture(page)).toBe(still);
    await step(page, 'side', 'still');
    expect(await picture(page)).not.toBe(still);
    await webgl('restoreContext');
    await shown(page);
    expect(await picture(page)).toBe(script['side']);
  }, 60_000);

  it('shows the still of each Beat without WebGL, and steps', async () => {
    const without = await chromium.launch({ args: ['--disable-3d-apis'] });
    try {
      const page = await open(file, { from: without, ready: 'still' });
      expect(await page.locator('#trouble').textContent()).toMatch(/cannot draw the picture here now, so a still/);
      // Each change of it is seen on the stage for a while.
      const said = await page.evaluateHandle(() => {
        const seen = { changes: 0 };
        new MutationObserver((changes) => (seen.changes += changes.length)).observe(document.getElementById('trouble')!, { childList: true, characterData: true, subtree: true });
        return seen;
      });
      const seen: Record<string, string> = {};
      for (const beat of ['whole', 'open', 'side']) {
        await step(page, beat, 'still');
        seen[beat] = await picture(page);
        expect(await difference(page, seen[beat], script[beat]!), beat).toBeLessThan(3);
      }
      expect(await difference(page, seen['whole']!, script['open']!)).toBeGreaterThan(3);
      await page.keyboard.press('ArrowLeft');
      await shown(page, 'still');
      expect(await picture(page)).toBe(seen['open']);
      // Its first frame is the settled one before it.
      await page.evaluate(() => document.querySelector<HTMLElement>('#outline [data-etoki-beat="side"]')!.click());
      await shown(page, 'still');
      expect(await picture(page)).toBe(seen['open']);
      expect(await said.evaluate(({ changes }) => changes)).toBe(0);
    } finally {
      await without.close();
    }
  }, 60_000);

  it('are one compressed image per different settled picture, counted in the size warning', () => {
    const { stills } = JSON.parse(/<script type="application\/json" id="etoki-data">(.*?)<\/script>/s.exec(readFileSync(file, 'utf8'))![1]!) as { stills: { images: string[]; beats: Record<string, Record<string, number>> } };
    expect(stills.beats).toEqual({ whole: { device: 0 }, open: { device: 1 }, side: { device: 2 } });
    for (const image of stills.images) {
      const bytes = Buffer.from(image, 'base64');
      expect(bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
      expect(bytes.length).toBeLessThan(10_000);
    }
    const { scene } = loadProject(join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml'));
    const input = { scene, pageScript: '', fontFaceCss: '', stills: { images: [new Uint8Array(9_000_000), new Uint8Array(6_000_000)], beats: {} } };
    expect(sizeWarning('x.html', 'x'.repeat(28_000_000), input)).toContain('Largest items: the stills (20 MB)');
  });
});

describe('several Assemblies in small areas, with focus', () => {
  it('turns only the one that is dragged, also when the stage is zoomed in on it', async () => {
    const file = presentation(
      'several',
      {
        stage: ['area: { x: 0, y: 0, width: 0.5, height: 1 }'],
        beats: ['{ id: both, say: Look at these. }', '{ id: near, say: "{other focus} Look at this.", hold: 2s }', '{ id: end, say: Look at this. }'],
      },
      (script) => script.replace('chapters:', '  - { id: other, component: 3d/assembly, model: device, visible: true, area: { x: 0.6, y: 0.5, width: 0.3, height: 0.4 } }\nchapters:'),
    );
    const page = await open(file);
    await step(page, 'both');
    const both = async () => ({ device: await picture(page), other: await picture(page, 'other') });
    const before = await both();
    // The small one: x 192 to 288 and y 76 to 138.
    await drag(page, [240, 107], [260, 100]);
    await page.mouse.up();
    await shown(page);
    let now = await both();
    expect(now.device).toBe(before.device);
    expect(now.other).not.toBe(before.other);
    // Between the two there is nothing to turn.
    await drag(page, [176, 20], [200, 40]);
    await page.mouse.up();
    expect(await both()).toEqual(now);

    await step(page, 'near');
    now = await both();
    const fresh = await open(file);
    await step(fresh, 'both');
    await step(fresh, 'near');
    expect(now.other).toBe(await picture(fresh, 'other'));
    await drag(page, PRODUCT, [200, 60]);
    await page.mouse.up();
    await shown(page);
    expect(await picture(page, 'other')).not.toBe(now.other);
  }, 120_000);
});
