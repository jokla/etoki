/**
 * What the Presentation says of itself, in headless Chromium: how smoothly it runs, in the debug view, and
 * why it does not, where scripts do not run, do not start, or something cannot be shown or heard.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContextOptions } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FrameTimes, pictureLine, Stops } from '../src/presentation/debug.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-debug-'));
const file = join(work, 'marks.html');
let browser: Browser;
beforeAll(async () => {
  const cli = join(import.meta.dirname, '../dist/etoki.mjs');
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', join(import.meta.dirname, 'fixtures/footage/scripts/marks.yaml'), '--out', work, '--only', 'presentation'], { encoding: 'utf8' });
  expect(result.stderr).toBe('');
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  rmSync(work, { recursive: true, force: true });
});

async function open(options: BrowserContextOptions = {}, { path = file, hash = '' } = {}) {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 1000 }, ...options })).newPage();
  await page.goto(pathToFileURL(path).href + hash);
  return page;
}
const starts = { timeout: 10_000 };

describe('the numbers of the debug view', () => {
  it('counts frames a second, late ones, the slowest, and the work on each', () => {
    const times = new FrameTimes();
    expect(String(times)).toBe('–');
    for (const passed of [16, 17, 17, 50]) times.add(passed, 5);
    expect(String(times)).toBe('40 fps · 1 of 4 late · slowest 50 ms · work 5.0 ms');
  });

  it('counts the times a video stopped, which frames a second do not show', () => {
    const stops = new Stops();
    for (const stayed of [17, 33, 100]) stops.add(stayed);
    expect(String(stops)).toBe('');
    for (const stayed of [250, 17, 590]) stops.add(stayed);
    expect(String(stops)).toBe(' · video stopped 2×, 0.8 s in all, longest 590 ms');
  });

  it('says how often a picture was drawn, and when it rests', () => {
    const logo = { instance: 'logo', state: 'true', width: 1728, height: 972, draws: 7 };
    expect(pictureLine(logo, 7, 0.5)).toBe('logo: at rest · 1728×972');
    expect(pictureLine({ ...logo, state: 'moving', draws: 37 }, 7, 0.5)).toBe('logo: drawn 60×/s · 1728×972 · moving');
  });
});

describe('the debug view', () => {
  it('opens with D, shows the pictures, the playing video and each Beat played, and closes with D', async () => {
    const page = await open();
    const view = page.locator('#debug');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
    expect(await view.isVisible()).toBe(false);
    await page.keyboard.press('d');
    await expect.poll(() => view.textContent()).toMatch(/Now: \d+ fps[^]*clip: at rest/);
    await page.keyboard.press('a');
    await expect.poll(() => view.textContent(), { interval: 20, timeout: 10_000 }).toMatch(/video frame-numbers\.mp4: \d+ new pictures\/s/);
    await expect.poll(() => view.textContent(), { timeout: 20_000 }).toMatch(/Beats played:\n. 1 one: \d+ fps · \d+ of \d+ late/);
    await page.keyboard.press('d');
    expect(await view.isVisible()).toBe(false);
  }, 40_000);

  it('says when a video stopped while its Beat went on, but not when the Beat was paused', async () => {
    const stoppedIn = async (halt: 'video' | 'Beat') => {
      const page = await open({}, { hash: '#debug' });
      await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
      if (halt === 'video') {
        // A stop as in Safari: the page is not told, and the browser says the video is playing.
        await page.evaluate(() => {
          const ask = HTMLVideoElement.prototype.requestVideoFrameCallback;
          let pictures = 0;
          HTMLVideoElement.prototype.requestVideoFrameCallback = function (tell) {
            return ask.call(this, (now, about) => (++pictures === 3 ? setTimeout(() => tell(performance.now(), about), 300) : tell(now, about)));
          };
        });
      }
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.6);
      if (halt === 'Beat') {
        await page.keyboard.press('Space');
        await page.waitForTimeout(400);
        await page.keyboard.press('Space');
      }
      await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
      await expect.poll(() => page.locator('#debug').textContent()).toMatch(/Beats played:\n {2}1 one: /);
      return (await page.locator('#debug').textContent())!;
    };
    expect(await stoppedIn('video')).toMatch(/1 one: .* · video stopped 1×, 0\.[3-6] s in all/);
    expect(await stoppedIn('Beat')).not.toMatch(/video stopped/);
  }, 40_000);

  it('opens with #debug, also when that is added to the address of an open page', async () => {
    const page = await open({}, { hash: '#debug' });
    await page.locator('#debug').waitFor({ state: 'visible', ...starts });
    await page.evaluate(() => (location.hash = ''));
    await page.locator('#debug').waitFor({ state: 'hidden', ...starts });
    await page.evaluate(() => (location.hash = '#debug'));
    await page.locator('#debug').waitFor({ state: 'visible', ...starts });
  });
});

describe('a Presentation that cannot run', () => {
  it('says to open it in a browser where scripts do not run, as in the preview of an iPad, with no buttons that do nothing in sight', async () => {
    const page = await open({ javaScriptEnabled: false });
    expect(await page.locator('#starting').innerText()).toMatch(/Open it in a web browser, such as Safari/);
    // What is at the middle of a button is the message over it.
    const box = (await page.locator('#controls .play').boundingBox())!;
    const cover = (await page.locator('#starting').boundingBox())!;
    expect(cover).toEqual({ x: 0, y: 0, width: 700, height: 1000 });
    expect(box.y).toBeLessThan(cover.height);
    expect(await page.locator('#starting').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(17, 17, 17)');
  });

  it('says what went wrong when its script does not start', async () => {
    const broken = join(work, 'broken.html');
    // As in a browser too old to read it.
    writeFileSync(broken, readFileSync(file, 'utf8').replace(/<script>(?!addEventListener\("error")/, '<script>let 1;'));
    const page = await open({}, { path: broken });
    expect(await page.locator('#starting').isVisible()).toBe(true);
    expect(await page.locator('#failed').textContent()).toMatch(/It could not start here: .*SyntaxError/);
  });

  it('says nothing once it runs', async () => {
    const page = await open();
    await page.locator('#starting').waitFor({ state: 'hidden', ...starts });
    expect(await page.locator('#trouble').isVisible()).toBe(false);
  });

  it('says so when the browser cannot play the voice, until the voice is turned off', async () => {
    const mute = join(work, 'mute.html');
    // Speech in a format that no browser knows.
    writeFileSync(mute, readFileSync(file, 'utf8').replace(/(id="etoki-data">\{)/, '$1"voice":{"one":"bm90IGF1ZGlv"},'));
    const page = await open({}, { path: mute });
    await expect.poll(() => page.locator('#trouble').textContent()).toMatch(/cannot play the voice/);
    await page.keyboard.press('v');
    await expect.poll(() => page.locator('#trouble').textContent()).toBe('');
  });
});
