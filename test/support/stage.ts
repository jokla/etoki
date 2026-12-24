/**
 * An Assembly on the stage of a Presentation, for the tests at seam B: the bundled CLI renders it, and
 * headless Chromium opens it from disk. 320×180, drawn in software. Each test file that imports this gets a browser and a folder
 * of its own, so that they can run side by side.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { assemblyProject, type AssemblyProject } from './assembly.ts';

const cli = join(import.meta.dirname, '../../dist/etoki.mjs');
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

// An open page goes on running, and takes the processor from the tests after it.
afterEach(async () => {
  for (const context of browser.contexts()) await context.close();
});

/** Renders a project's Presentation, and returns the HTML's path. */
export function presentation(name: string, project: AssemblyProject, edit: (script: string) => string = (s) => s): string {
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

/** Opens a Presentation with its stage exactly the size of the frame, or laid out `asItIs`, captions off, with a clock that skips nothing, counting what WebGL draws. */
export async function open(file: string, { from = browser, ready, asItIs = false, ...options }: BrowserContextOptions & { from?: Browser; ready?: string; asItIs?: boolean } = {}): Promise<Page> {
  const context = await from.newContext({ viewport: { width: 640, height: 500 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (error) => expect.fail(error.message));
  await page.addInitScript(() => {
    const seen = { draws: 0, pictures: 0, programs: 0, contexts: [] as WebGL2RenderingContext[] };
    // The page's clock goes on by a fifteenth of a second a frame at most. So where drawing in software is slow, time passes
    // slowly, and nothing that a test looks for, such as labels that are hidden for a moment, is skipped between two frames.
    // What the Presentation does when frames come late is tested in presentation-resolution.
    const clock = performance.now.bind(performance);
    const request = window.requestAnimationFrame.bind(window);
    let [now, last] = [0, clock()];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => request(() => callback(now));
    request(function tick() {
      now += Math.min(clock() - last, 1000 / 15);
      last = clock();
      request(tick);
    });
    const run = async (seconds: number) => {
      for (const until = now + seconds * 1000; now < until; ) await new Promise(requestAnimationFrame);
    };
    Object.assign(window, { seen, run });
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

/** What `open` adds to the page for the tests. */
export interface InPage {
  /** Waits until so many seconds have passed by the page's clock. */
  run(seconds: number): Promise<void>;
}

/** Lets so many seconds pass by the page's clock. */
export const wait = (page: Page, seconds: number): Promise<void> => page.evaluate((seconds) => (window as unknown as InPage).run(seconds), seconds);

/** Waits until every picture on the stage shows what it was last asked to, and has come to rest. */
export async function shown(page: Page, ready = 'true'): Promise<void> {
  await page.waitForFunction((ready) => {
    const pictures = [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')];
    return pictures.length > 0 && pictures.every((p) => p.dataset.etokiReady === ready && p.dataset.etokiByHand !== 'back');
  }, ready);
}

/** Next twice: plays the next Beat and skips to its settled frame. */
export async function step(page: Page, beat: string, ready = 'true'): Promise<void> {
  // In one go, so that a Beat without animation does not settle by itself in between.
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  });
  await page.waitForFunction((b) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === 'settled', beat);
  await shown(page, ready);
}

/** Plays the next Beat and pauses it after so many seconds, in one go. */
export async function playAndPause(page: Page, seconds: number): Promise<void> {
  await page.evaluate(async (seconds) => {
    const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    press('ArrowRight');
    await (window as unknown as InPage).run(seconds);
    press(' ');
  }, seconds);
  await page.waitForFunction(() => document.body.dataset.etokiPaused === 'true');
  await shown(page);
}

/** A picture's pixels, exactly. */
export const picture = (page: Page, instance = 'device') => page.evaluate((id) => document.querySelector<HTMLCanvasElement>(`[data-etoki-picture="${id}"]`)!.toDataURL(), instance);

/** How many columns of the frame the product is seen in: those that are not all the background's colour. */
export const productWidth = (page: Page) =>
  page.evaluate(() => {
    const { data, width, height } = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!.getContext('2d')!.getImageData(0, 0, 320, 150);
    const [r, g, b] = data;
    return Array.from({ length: width }, (_, x) => x).filter((x) => Array.from({ length: height }, (_, y) => 4 * (y * width + x)).some((i) => Math.abs(data[i]! - r!) + Math.abs(data[i + 1]! - g!) + Math.abs(data[i + 2]! - b!) > 12)).length;
  });

/** How much two pictures differ: the mean over all pixels and colours, 0..255. */
export const difference = (page: Page, a: string, b: string) =>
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

export async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
}

/** Fingers going from one place to another: a list of places for each. */
export async function swipe(page: Page, ...fingers: (readonly [from: readonly [number, number], to: readonly [number, number]])[]) {
  const cdp = await page.context().newCDPSession(page);
  const at = (share: number) => fingers.map(([a, b], id) => ({ id, x: a[0] + (b[0] - a[0]) * share, y: a[1] + (b[1] - a[1]) * share }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 5) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The middle of the product: the stage area is 320×153, above the caption band. */
export const PRODUCT = [160, 76] as const;

/** The wheel turned at a point of the window, and two frames for the stage to take it up. */
export const wheel = (page: Page, [x, y]: readonly [number, number], deltaY: number) =>
  page.evaluate(
    async ([x, y, deltaY]) => {
      document.getElementById('stage')!.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY, cancelable: true }));
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    },
    [x, y, deltaY] as const,
  );

/** Three Beats: the product whole, open, and from the side. The Presentation, and each Beat's settled picture, stepped to without touching the product. */
export async function stepped(name: string, project: AssemblyProject = {}): Promise<{ file: string; script: Record<string, string> }> {
  const file = presentation(name, {
    ...project,
    model: 'views: { side: { from: [1, 0.3, 0.6] } }\n',
    beats: ['{ id: whole, say: Look at this. }', '{ id: open, say: "{device explode} Look at this.", hold: 3s }', '{ id: side, say: "{device view side} Look at this.", hold: 2s }'],
  });
  const script: Record<string, string> = {};
  const page = await open(file);
  for (const beat of ['whole', 'open', 'side']) {
    await step(page, beat);
    script[beat] = await picture(page);
  }
  expect(new Set(Object.values(script)).size).toBe(3);
  await page.context().close();
  return { file, script };
}
