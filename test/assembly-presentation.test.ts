/**
 * Seam B for an Assembly in the Presentation: the bundled CLI renders it, and headless Chromium
 * opens it from disk, steps through it, and turns the product by hand. 320×180, drawn in software.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sizeWarning } from '../src/presentation/html.ts';
import { loadProject } from '../src/project/load.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import { boxGlb, turnedBy } from './support/glb.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-presentation-'));
const SOFTWARE = ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({ args: SOFTWARE });
});
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

/** Renders a project's Presentation, and returns the HTML's path. */
function presentation(name: string, project: AssemblyProject, edit: (script: string) => string = (s) => s): string {
  const script = assemblyProject(join(work, name), project);
  writeFileSync(script, edit(readFileSync(script, 'utf8')));
  const out = join(work, name, 'out');
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', out, '--only', 'presentation'], { encoding: 'utf8' });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  // Drawing the stills takes time, which the command used to leave out ("in 0.00 s").
  expect(Number(/ in ([\d.]+) s$/m.exec(result.stdout)?.[1])).toBeGreaterThan(0);
  return join(out, 'device.html');
}

/** Opens a Presentation with its stage exactly the size of the frame, or laid out `asItIs`, captions off, counting what WebGL draws. */
async function open(file: string, { from = browser, ready, asItIs = false, ...options }: BrowserContextOptions & { from?: Browser; ready?: string; asItIs?: boolean } = {}): Promise<Page> {
  const context = await from.newContext({ viewport: { width: 640, height: 500 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (error) => expect.fail(error.message));
  await page.addInitScript(() => {
    const seen = { draws: 0, pictures: 0, programs: 0, contexts: [] as WebGL2RenderingContext[] };
    Object.assign(window, { seen });
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      const context = getContext.apply(this, args);
      if (context instanceof WebGL2RenderingContext && !seen.contexts.includes(context)) seen.contexts.push(context);
      return context;
    } as typeof getContext;
    // A whole picture copied from WebGL onto the stage.
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if (seen.contexts.some((c) => c.canvas === args[0])) seen.pictures++;
      return (drawImage as (...a: unknown[]) => void).apply(this, args);
    } as typeof drawImage;
    const { linkProgram } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.linkProgram = function (...args) {
      seen.programs++;
      linkProgram.apply(this, args);
    };
    const { drawElements } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      seen.draws++;
      drawElements.apply(this, args);
    };
  });
  await page.goto(pathToFileURL(file).href);
  // On by default on a touch screen; these tests step by hand.
  if ((await page.evaluate(() => document.body.dataset.etokiAutoplay)) === 'true') await page.keyboard.press('a');
  if (!asItIs) await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:320px!important;height:180px!important}' });
  await page.keyboard.press('c');
  await shown(page, ready);
  return page;
}

/** Waits until every picture on the stage shows what it was last asked to, and has come to rest. */
async function shown(page: Page, ready = 'true'): Promise<void> {
  await page.waitForFunction((ready) => {
    const pictures = [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')];
    return pictures.length > 0 && pictures.every((p) => p.dataset.etokiReady === ready && p.dataset.etokiByHand !== 'back');
  }, ready);
}

/** Next twice: plays the next Beat and skips to its settled frame. */
async function step(page: Page, beat: string, ready = 'true'): Promise<void> {
  // In one go, so that a Beat without animation does not settle by itself in between.
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  });
  await page.waitForFunction((b) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === 'settled', beat);
  await shown(page, ready);
}

/** A picture's pixels, exactly. */
const picture = (page: Page, instance = 'device') => page.evaluate((id) => document.querySelector<HTMLCanvasElement>(`[data-etoki-picture="${id}"]`)!.toDataURL(), instance);

/** How many columns of the frame the product is seen in: those that are not all the background's colour. */
const productWidth = (page: Page) =>
  page.evaluate(() => {
    const { data, width, height } = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!.getContext('2d')!.getImageData(0, 0, 320, 150);
    const [r, g, b] = data;
    return Array.from({ length: width }, (_, x) => x).filter((x) => Array.from({ length: height }, (_, y) => 4 * (y * width + x)).some((i) => Math.abs(data[i]! - r!) + Math.abs(data[i + 1]! - g!) + Math.abs(data[i + 2]! - b!) > 12)).length;
  });

/** How much two pictures differ: the mean over all pixels and colours, 0..255. */
const difference = (page: Page, a: string, b: string) =>
  page.evaluate(async (urls) => {
    const [x, y] = await Promise.all(
      urls.map(async (url) => {
        const image = await createImageBitmap(await (await fetch(url)).blob());
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height).data;
      }),
    ) as [Uint8ClampedArray, Uint8ClampedArray];
    return x.reduce((sum, value, i) => sum + Math.abs(value - y[i]!), 0) / x.length;
  }, [a, b]);

async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
}

/** Fingers going from one place to another: a list of places for each. */
async function swipe(page: Page, ...fingers: (readonly [from: readonly [number, number], to: readonly [number, number]])[]) {
  const cdp = await page.context().newCDPSession(page);
  const at = (share: number) => fingers.map(([a, b], id) => ({ id, x: a[0] + (b[0] - a[0]) * share, y: a[1] + (b[1] - a[1]) * share }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 5) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The middle of the product: the stage area is 320×153, above the caption band. */
const PRODUCT = [160, 76] as const;

describe.each([
  ['', {}],
  [' in a Style', { theme: '{ style: sketch }' }],
])('an Assembly%s in the Presentation', (name, project) => {
  let file: string;
  /** Each Beat's settled picture, stepped to without touching the product. */
  const script: Record<string, string> = {};
  beforeAll(async () => {
    file = presentation(`stepped${name.replaceAll(' ', '-')}`, {
      ...project,
      model: 'views: { side: { from: [1, 0.3, 0.6] } }\n',
      beats: ['{ id: whole, say: Look at this. }', '{ id: open, say: "{device explode} Look at this.", hold: 3s }', '{ id: side, say: "{device view side} Look at this.", hold: 2s }'],
    });
    const page = await open(file);
    for (const beat of ['whole', 'open', 'side']) {
      await step(page, beat);
      script[beat] = await picture(page);
    }
    expect(new Set(Object.values(script)).size).toBe(3);
  }, 120_000);

  it("turns when dragged and stays so, and the next step glides back to exactly the Script's picture", async () => {
    const page = await open(file);
    await step(page, 'whole');
    await drag(page, PRODUCT, [220, 60]);
    await page.mouse.up();
    await shown(page);
    const turned = await picture(page);
    expect(turned).not.toBe(script['whole']);
    await page.waitForTimeout(300);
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
    await page.waitForTimeout(200);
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

  it('draws nothing while nothing changes', async () => {
    const page = await open(file);
    const draws = () => page.evaluate(() => (window as unknown as { seen: { draws: number } }).seen.draws);
    await step(page, 'whole');
    await page.mouse.move(150, 70);
    const settled = await draws();
    await page.waitForTimeout(500);
    expect(await draws()).toBe(settled);
    await drag(page, PRODUCT, [220, 60]);
    await shown(page);
    const turned = await draws();
    expect(turned).toBeGreaterThan(settled);
    await page.waitForTimeout(500);
    expect(await draws()).toBe(turned);
  }, 60_000);

  it('draws nothing while nothing changes on a phone held upright, where the stage takes its height from the picture', async () => {
    const page = await open(file, { viewport: { width: 390, height: 844 }, hasTouch: true, asItIs: true });
    const pictures = () => page.evaluate(() => (window as unknown as { seen: { pictures: number } }).seen.pictures);
    await step(page, 'whole');
    // Time for a moving picture to be drawn sharp.
    await page.waitForTimeout(500);
    const settled = await pictures();
    await page.waitForTimeout(500);
    expect(await pictures()).toBe(settled);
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

/** The wheel turned at a point of the window, and two frames for the stage to take it up. */
const wheel = (page: Page, [x, y]: readonly [number, number], deltaY: number) =>
  page.evaluate(
    async ([x, y, deltaY]) => {
      document.getElementById('stage')!.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY, cancelable: true }));
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    },
    [x, y, deltaY] as const,
  );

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
    await page.keyboard.press(' ');
    await page.waitForTimeout(400);
    // In one go, so that the way back does not go on in between. So little that it cannot be seen.
    const before = await page.evaluate(async ([x, y]) => {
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
    await page.waitForTimeout(300);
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
    await page.waitForTimeout(2500);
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
    await page.waitForTimeout(1000);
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
      await new Promise((resolve) => setTimeout(resolve, 500));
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
    // Still turning, for longer than it takes to rest. Moved and looked at within the page, as on a busy
    // machine the way there and back can take so long that it does rest.
    const turning = await page.evaluate(async () => {
      const stage = document.getElementById('stage')!;
      const over = document.querySelector('#stage [data-etoki-role="over-picture"]')!;
      const looks: { sinceMove: number; hidden: boolean }[] = [];
      for (let i = 0; i < 8; i++) {
        stage.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: 204 + 4 * i, clientY: 70, bubbles: true }));
        const moved = performance.now();
        await new Promise((resolve) => setTimeout(resolve, 100));
        looks.push({ sinceMove: performance.now() - moved, hidden: getComputedStyle(over).visibility === 'hidden' });
      }
      return looks;
    });
    const soon = turning.filter(({ sinceMove }) => sinceMove < 300);
    expect(soon.length).toBeGreaterThan(4);
    expect(soon.every(({ hidden }) => hidden)).toBe(true);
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
  const paused = (page: Page) => page.waitForFunction(() => document.body.dataset.etokiPaused === 'true');

  it('plays live, pauses, is turned by hand, goes on to its end, and going back shows its start', async () => {
    const page = await open(file);
    await step(page, 'closed');
    const closed = await picture(page);
    await press(page, 'ArrowRight');
    await page.waitForTimeout(700);
    await press(page, ' ');
    await paused(page);
    await shown(page);
    const middle = await picture(page);
    expect(middle).not.toBe(closed);
    await page.waitForTimeout(300);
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
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(700);
    await page.keyboard.press(' ');
    await page.waitForFunction(() => document.body.dataset.etokiPaused === 'true');
    await shown(page);
    expect(await page.locator('#paused').textContent()).toBe('❚❚ Paused');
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
      await page.waitForTimeout(700);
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
