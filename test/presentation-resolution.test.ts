/**
 * Seam B for sharp pictures: the Presentation draws each picture at the size it is shown, in
 * device pixels, and again when that changes; a video is the same bytes as before. The bundled CLI
 * renders, headless Chromium in software opens the Presentation from disk.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assemblyProject } from './support/assembly.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-presentation-resolution-'));
const SOFTWARE = ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({ args: SOFTWARE });
});
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

function render(name: string, only: string, { theme, output }: { theme?: string; output?: string } = {}): string {
  const script = assemblyProject(join(work, name), { ...(theme !== undefined ? { theme } : {}) });
  const settings = join(work, name, 'etoki.yaml');
  if (output !== undefined) writeFileSync(settings, readFileSync(settings, 'utf8').replace(/^output:.*$/m, `output: ${output}`));
  const out = join(work, name, 'out');
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', out, '--only', only], { encoding: 'utf8' });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  return out;
}

/** Opens a Presentation with only the stage, `css` pixels in size, captions off, counting the WebGL contexts. */
async function open(file: string, deviceScaleFactor: number, css = { width: 320, height: 180 }): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: Math.max(640, css.width), height: Math.max(500, css.height + 100) }, deviceScaleFactor });
  const page = await context.newPage();
  page.on('pageerror', (error) => expect.fail(error.message));
  await page.addInitScript(() => {
    const contexts: WebGL2RenderingContext[] = [];
    Object.assign(window, { contexts });
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      const context = getContext.apply(this, args);
      if (context instanceof WebGL2RenderingContext && !contexts.includes(context)) contexts.push(context);
      return context;
    } as typeof getContext;
  });
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:var(--w)!important;height:var(--h)!important}' });
  await size(page, css);
  await page.keyboard.press('c');
  await shown(page);
  return page;
}

async function size(page: Page, { width, height }: { width: number; height: number }): Promise<void> {
  await page.evaluate(([w, h]) => {
    document.body.style.setProperty('--w', `${w}px`);
    document.body.style.setProperty('--h', `${h}px`);
  }, [width, height]);
}

async function shown(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const pictures = [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')];
    return pictures.length > 0 && pictures.every((p) => p.dataset.etokiReady === 'true');
  });
}

/**
 * The picture's canvas and the WebGL drawing buffer it was drawn from, in pixels, and how many
 * columns of the canvas show the product: those not all the background's colour.
 */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
    const gl = (window as unknown as { contexts: WebGL2RenderingContext[] }).contexts[0]!;
    const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const [r, g, b] = data;
    let columns = 0;
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = 4 * (y * width + x);
        if (Math.abs(data[i]! - r!) + Math.abs(data[i + 1]! - g!) + Math.abs(data[i + 2]! - b!) > 12) {
          columns++;
          break;
        }
      }
    }
    return { canvas: [canvas.width, canvas.height], webgl: [gl.drawingBufferWidth, gl.drawingBufferHeight], columns };
  });

describe('a picture in the Presentation', () => {
  let file: string;
  let plain: Awaited<ReturnType<typeof drawn>>;
  beforeAll(async () => {
    file = join(render('sharp', 'presentation'), 'device.html');
    const page = await open(file, 1);
    plain = await drawn(page);
    await page.context().close();
    expect(plain.canvas).toEqual([320, 180]);
  }, 60_000);

  it('is drawn in device pixels on a high-density screen, 3D included', async () => {
    const page = await open(file, 3);
    const sharp = await drawn(page);
    expect(sharp.canvas).toEqual([960, 540]);
    expect(sharp.webgl[0]).toBeGreaterThanOrEqual(900);
    expect(sharp.columns).toBeGreaterThan(plain.columns * 2.9);
    expect(sharp.columns).toBeLessThan(plain.columns * 3.1);
  }, 60_000);

  it('is drawn again at its new size when the stage is resized, and kept to the shape of the frame', async () => {
    const page = await open(file, 1);
    await size(page, { width: 800, height: 600 });
    await page.waitForFunction(() => document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!.width === 800);
    await shown(page);
    const large = await drawn(page);
    expect(large.canvas).toEqual([800, 450]);
    expect(large.columns).toBeGreaterThan(plain.columns * 2.4);
  }, 60_000);

  it('is drawn again when the device pixel ratio changes, as on moving the window to another screen', async () => {
    const page = await open(file, 1);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 500, deviceScaleFactor: 2, mobile: false });
    await page.waitForFunction(() => document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!.width === 640);
    await shown(page);
    expect((await drawn(page)).canvas).toEqual([640, 360]);
  }, 60_000);

  it('is drawn with fewer pixels, never fewer than the frame has, while it turns too slowly, and sharp again once it stops', async () => {
    // Drawing in software is slow, so a large picture turned by hand cannot keep up.
    const page = await open(file, 1, { width: 1280, height: 720 });
    await page.evaluate(() => {
      const widths: number[] = [];
      Object.assign(window, { widths });
      const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
      new MutationObserver(() => widths.push(canvas.width)).observe(canvas, { attributes: true, attributeFilter: ['width'] });
    });
    // A move on every frame, as a hand that keeps turning gives; sent in the page, so that a busy machine cannot space them out.
    await page.evaluate(async () => {
      const stage = document.getElementById('stage')!;
      const pointer = (type: string, x: number) => stage.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: 304, bubbles: true }));
      pointer('pointerdown', 640);
      for (let i = 1; i <= 30; i++) {
        pointer('pointermove', 640 + i * 6);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      pointer('pointerup', 820);
    });
    const moving = await page.evaluate(() => (window as unknown as { widths: number[] }).widths);
    expect(Math.min(...moving)).toBeLessThan(1280);
    expect(Math.min(...moving)).toBeGreaterThanOrEqual(320);
    await shown(page);
    expect((await drawn(page)).canvas).toEqual([1280, 720]);
  }, 60_000);

  it('never gets more pixels again while it moves, as every change of size costs a late frame', async () => {
    const page = await open(file, 1, { width: 1280, height: 720 });
    const widths = await page.evaluate(async () => {
      const stage = document.getElementById('stage')!;
      const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
      const pointer = (type: string, x: number) => stage.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: 304, bubbles: true }));
      const widths: number[] = [];
      // The page's clock: the first frames come late and then all of them in time, however fast this machine is.
      let now = performance.now();
      performance.now = () => now;
      pointer('pointerdown', 640);
      for (let i = 1; i <= 90; i++) {
        pointer('pointermove', 640 + (i % 40) * 6);
        now += i <= 12 ? 40 : 16;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (widths.at(-1) !== canvas.width) widths.push(canvas.width);
      }
      pointer('pointerup', 640);
      delete (performance as { now?: unknown }).now;
      return widths;
    });
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    // Not in many small steps either.
    expect(widths.length, widths.join(', ')).toBeLessThanOrEqual(4);
    await shown(page);
    expect((await drawn(page)).canvas).toEqual([1280, 720]);
  }, 60_000);

  it('gets fewer pixels than the frame has in a Style, where it costs more, stays with them until it stops, and is then as sharp as before', async () => {
    const page = await open(join(render('styled', 'presentation', { theme: '{ style: sketch }', output: '{ width: 1280, height: 720, fps: 10 }' }), 'device.html'), 1, { width: 1280, height: 720 });
    const picture = () => page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
      return [...canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data];
    });
    const before = await picture();
    // To the right and back to where it was, a move on every frame.
    const widths = await page.evaluate(async () => {
      const stage = document.getElementById('stage')!;
      const canvas = document.querySelector<HTMLCanvasElement>('[data-etoki-picture]')!;
      const pointer = (type: string, x: number) => stage.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: 304, bubbles: true }));
      const widths: number[] = [];
      pointer('pointerdown', 640);
      for (let i = 1; i <= 40; i++) {
        pointer('pointermove', 640 + (i <= 20 ? i : 40 - i) * 6);
        await new Promise((resolve) => requestAnimationFrame(resolve));
        widths.push(canvas.width);
      }
      pointer('pointerup', 640);
      return widths;
    });
    expect(Math.min(...widths)).toBeLessThan(1280);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(640);
    // Slow frames in between are not taken for rest, after which it would be drawn sharp and slowly again.
    expect(Math.max(...widths.slice(10))).toBeLessThan(1280);
    await shown(page);
    const after = await picture();
    expect(after.length).toBe(before.length);
    expect(after.reduce((sum, value, i) => sum + Math.abs(value - before[i]!), 0) / after.length).toBeLessThan(0.5);
  }, 60_000);
});

describe('a video', () => {
  // Recorded again when the studio light and the soft edges changed; it must not change with how the Presentation draws.
  it('is the same bytes whatever the Presentation draws in', () => {
    const out = render('video', 'video');
    expect(createHash('sha256').update(readFileSync(join(out, 'device.mp4'))).digest('hex')).toBe('6e01c658e254791ca8e5ec1c84c309f60733c09ed1b764fb61cbc0f9c36dc0ed');
  }, 60_000);
});
