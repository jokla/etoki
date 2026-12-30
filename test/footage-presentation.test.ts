/**
 * Seam B for pictures in the Presentation: the bundled CLI renders it, and headless Chromium
 * opens it from disk and steps through it. What is on screen is read from screenshots, because
 * a page opened from disk may show a video file next to it but not read its pixels.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sizeWarning } from '../src/presentation/html.ts';
import { loadProject } from '../src/project/load.ts';
import { drawnTabIcon } from './support/tab-icon.ts';

const fixture = join(import.meta.dirname, 'fixtures/footage');
const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-footage-presentation-'));

const render = (script: string, out: string) => spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', out, '--only', 'presentation'], { encoding: 'utf8' });

/** A copy of the fixture project that leaves its videos next to the HTML. */
function besideProject(name: string): string {
  const dir = join(work, name);
  cpSync(fixture, dir, { recursive: true });
  writeFileSync(join(dir, 'etoki.yaml'), `${readFileSync(join(dir, 'etoki.yaml'), 'utf8')}\npresentation: { footage: files }\n`);
  return dir;
}

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

/** Opens a Presentation with its stage exactly the size of the frame, so screen pixels are frame pixels. */
async function open(file: string) {
  const context = await browser.newContext({ viewport: { width: 640, height: 700 } });
  const page = await context.newPage();
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:640px!important;height:360px!important}' });
  return { page, requests, errors };
}

const at = (page: Page, beat: string, phase: string) =>
  page.waitForFunction(([b, p]) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === p, [beat, phase] as const);
const settledOn = async (page: Page, beat: string) => {
  await at(page, beat, 'settled');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
};

/** The brightness on screen at each point. */
async function pixels(page: Page, points: readonly (readonly [number, number])[]): Promise<number[]> {
  const shot = (await page.screenshot({ clip: { x: 0, y: 0, width: 640, height: 360 } })).toString('base64');
  const reader = await browser.newPage();
  try {
    return await reader.evaluate(
      async ([png, points]) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return points.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0]!);
      },
      [shot, points.map(([x, y]) => [x, y] as [number, number])] as const,
    );
  } finally {
    await reader.close();
  }
}

/** The number of the clip's frame on screen: with `cover` its 8 columns are 80 wide. */
const frameShown = async (page: Page) => (await pixels(page, Array.from({ length: 8 }, (_, bit) => [80 * (bit + 0.5), 5] as const))).reduce((n, v, bit) => n + (v > 127 ? 2 ** bit : 0), 0);

/** Steps through marks.yaml: every settled frame, the video on its way, and back. */
async function stepThrough(page: Page) {
  await at(page, 'one', 'ready');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
  expect(await frameShown(page)).toBe(15);

  // It plays: in between the start and the Mark, the canvas shows frames in between.
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.body.dataset.etokiCue === 'clip play first');
  const moving: number[] = [];
  while ((await page.evaluate(() => document.body.dataset.etokiPhase)) === 'playing') moving.push(await frameShown(page));
  expect(moving).toEqual([...moving].sort((a, b) => a - b));
  expect(moving.some((n) => n > 15 && n < 30), `frames seen: ${moving.join(', ')}`).toBe(true);

  await settledOn(page, 'one');
  expect(await frameShown(page)).toBe(30);
  // Next twice: play the Beat, then skip to its settled frame, even mid-play.
  const skipTo = async (beat: string) => {
    await page.keyboard.press('ArrowRight');
    await at(page, beat, 'playing');
    await page.keyboard.press('ArrowRight');
    await settledOn(page, beat);
  };
  await skipTo('talk');
  expect(await frameShown(page)).toBe(30);
  await skipTo('two');
  expect(await frameShown(page)).toBe(45);
  await skipTo('rest');
  expect(await frameShown(page)).toBe(59);

  for (const [beat, frame] of [['two', 45], ['talk', 30], ['one', 30]] as const) {
    await page.keyboard.press('ArrowLeft');
    await settledOn(page, beat);
    expect(await frameShown(page), beat).toBe(frame);
  }
  await page.keyboard.press('Home');
  await at(page, 'one', 'ready');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
  expect(await frameShown(page)).toBe(15);
}

describe('Footage in the Presentation, embedded', () => {
  const out = join(work, 'embedded');
  const file = join(out, 'marks.html');
  beforeAll(() => {
    const result = render(join(fixture, 'scripts/marks.yaml'), out);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }, 60_000);

  it('is one file with no external references', () => {
    expect(readdirSync(out)).toEqual(['marks.html']);
    const html = readFileSync(file, 'utf8').replace(/(<script[^>]*>)[\s\S]*?<\/script>/g, '$1</script>');
    expect(html).not.toMatch(/\b(src|href)\s*=(?!\s*["']?data:)/i);
    expect(html).not.toMatch(/@import|url\((?!\s*["']?data:)/i);
  });

  it("has Etoki's icon in the tab, from the file itself", async () => {
    const { page, requests } = await open(file);
    const { url, inked } = await drawnTabIcon(page);
    expect(url).toMatch(/^data:image\/svg\+xml,/);
    expect(inked).toBeGreaterThan(60);
    expect(requests.filter((r) => !/^(blob|data):/.test(r))).toEqual([pathToFileURL(file).href]);
  });

  it('plays to each Mark and freezes there, and shows the earlier settled frames when stepping back', async () => {
    const { page, requests, errors } = await open(file);
    await stepThrough(page);
    expect(errors).toEqual([]);
    expect(requests.filter((url) => !url.startsWith('blob:') && !url.startsWith('data:'))).toEqual([pathToFileURL(file).href]);
  }, 60_000);

  it('stands on the exact frame of the moment it was paused at, and plays on from it', async () => {
    const context = await browser.newContext({ viewport: { width: 640, height: 700 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install({ time: 0 });
    await page.goto(pathToFileURL(file).href);
    await page.clock.pauseAt(1000);
    await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:640px!important;height:360px!important}' });
    /** A picture moved while the page's clock stands needs its timers and screen refreshes. */
    const shown = () =>
      expect.poll(async () => {
        await page.clock.runFor(20);
        return page.evaluate(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady);
      }).toBe('true');
    await shown();

    // The video stands at 0.5 s and plays from the Cue on: a quarter of a second later it is at 0.75 s, frame 22 of 30 a second.
    const beat = loadProject(join(fixture, 'scripts/marks.yaml')).timeline.chapters[0]!.beats[0]!;
    await page.keyboard.press('Space');
    await page.clock.runFor(Math.round((beat.cues[0]!.time - beat.start + 0.25) * 1000));
    await page.keyboard.press('Space');
    // Paused, the page's clock runs as it likes.
    await shown();
    const paused = await frameShown(page);
    expect(Math.abs(paused - 22), `frame ${paused}`).toBeLessThanOrEqual(1);
    await page.clock.runFor(10_000);
    await page.waitForTimeout(500);
    expect(await frameShown(page)).toBe(paused);

    await page.keyboard.press('Space');
    // Only until it settles: the page gives the video some time to show its last frame, and by this clock that would be over at once.
    await expect.poll(async () => {
      await page.clock.runFor(100);
      return page.evaluate(() => document.body.dataset.etokiPhase);
    }, { interval: 0, timeout: 30_000 }).toBe('settled');
    await shown();
    expect(await frameShown(page)).toBe(30);
    expect(errors).toEqual([]);
  }, 60_000);

  it('shows the last frame without moving the video to its very end, where some browsers have none', async () => {
    const context = await browser.newContext({ viewport: { width: 640, height: 700 } });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => {
        const moves: { to: number; duration: number }[] = [];
        Object.assign(window, { moves });
        const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
        Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
          ...time,
          set(this: HTMLMediaElement, to: number) {
            if (this instanceof HTMLVideoElement) moves.push({ to, duration: this.duration });
            time.set!.call(this, to);
          },
        });
      });
      await page.goto(pathToFileURL(file).href);
      await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:640px!important;height:360px!important}' });
      await page.waitForFunction(() => {
        if (document.body.dataset.etokiStep === 'end') return true;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
        return false;
      });
      await settledOn(page, 'rest');
      expect(await frameShown(page)).toBe(59);
      const moves = await page.evaluate(() => (window as unknown as { moves: { to: number; duration: number }[] }).moves);
      expect(moves.length).toBeGreaterThan(0);
      for (const { to, duration } of moves) expect(to).toBeLessThan(duration);
    } finally {
      await context.close();
    }
  });

  it('waits for the new frame where moving the video takes long, and never draws the one before', async () => {
    const context = await browser.newContext({ viewport: { width: 640, height: 700 } });
    try {
      const page = await context.newPage();
      // Stands in for a slow computer: a move takes 500 ms, and its frame can be drawn 100 ms after that.
      await page.addInitScript(() => {
        const slow = { drawn: 0, early: 0 };
        Object.assign(window, { slow });
        let [moved, shown] = [0, 0];
        const video = HTMLMediaElement.prototype;
        const time = Object.getOwnPropertyDescriptor(video, 'currentTime')!;
        const seeking = Object.getOwnPropertyDescriptor(video, 'seeking')!;
        Object.defineProperty(video, 'currentTime', {
          ...time,
          set(this: HTMLMediaElement, to: number) {
            if (!(this instanceof HTMLVideoElement)) return time.set!.call(this, to);
            [moved, shown] = [performance.now() + 500, performance.now() + 600];
            time.set!.call(this, to);
            setTimeout(() => this.dispatchEvent(new Event('seeked')), 510);
          },
        });
        Object.defineProperty(video, 'seeking', { ...seeking, get: () => performance.now() < moved });
        HTMLVideoElement.prototype.requestVideoFrameCallback = (tell) => window.setTimeout(() => tell(performance.now(), {} as VideoFrameCallbackMetadata), Math.max(0, shown - performance.now()) + 10);
        const { drawImage } = CanvasRenderingContext2D.prototype;
        CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
          if (args[0] instanceof HTMLVideoElement) {
            slow.drawn++;
            if (performance.now() < shown) slow.early++;
          }
          (drawImage as (...args: unknown[]) => void).apply(this, args);
        } as typeof drawImage;
      });
      await page.goto(pathToFileURL(file).href);
      await at(page, 'one', 'ready');
      await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
      const slow = await page.evaluate(() => (window as unknown as { slow: { drawn: number; early: number } }).slow);
      expect(slow.drawn).toBeGreaterThan(0);
      expect(slow.early).toBe(0);
    } finally {
      await context.close();
    }
  });

  it('puts shapes where the video has them, over the picture', async () => {
    const dir = join(work, 'over');
    expect(render(join(fixture, 'scripts/footage.yaml'), dir).status).toBe(0);
    const { page } = await open(join(dir, 'footage.html'));
    await at(page, 'a', 'ready');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await settledOn(page, 'a');
    // Each layer covers the whole stage, and so does the stage area inside it: above the caption band.
    const boxes = await page.evaluate(() => [...document.querySelectorAll('#stage > *')].map((e) => { const r = e.getBoundingClientRect(); return [e.tagName.toLowerCase(), r.x, r.y, r.width, r.height]; }));
    expect(boxes).toEqual([['svg', 0, 0, 640, 360], ['canvas', 0, 0, 640, 360], ['svg', 0, 0, 640, 360]]);
    // The callout's card, at the same place as in the rendered video (footage.test.ts).
    expect(Math.abs((await pixels(page, [[200, 220]]))[0]! - 0xee)).toBeLessThan(6);
  }, 60_000);
});

describe('a clearing in the Presentation', () => {
  it('goes from Footage to shapes and back again', async () => {
    const dir = join(work, 'clearing');
    cpSync(fixture, dir, { recursive: true });
    const script = join(dir, 'scripts/marks.yaml');
    // Frame 15, where the video stands, is white in its first column and black in its fifth.
    writeFileSync(script, readFileSync(script, 'utf8')
      .replace('chapters:', '  - { id: card, component: callout, params: { text: Next } }\nchapters:')
      .replace('Play {clip play first} to one.', 'Here is the video.')
      .replace('It stands still.', 'Then {all hide} {card appear} a card.')
      .replace('On {clip play second} to two.', 'And {all hide} {clip appear} back.')
      .replace('And {clip play} the rest.', 'Done.'));
    const out = join(work, 'clearing-out');
    expect(render(script, out).stderr).toBe('');
    const { page, errors } = await open(join(out, 'marks.html'));
    const points = [[40, 5], [360, 5]] as const;
    await at(page, 'one', 'ready');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'true');
    expect(await frameShown(page)).toBe(15);

    // Next twice: play the Beat, then skip to its settled frame.
    const skipTo = async (beat: string) => {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await at(page, beat, 'settled');
    };
    await page.keyboard.press('ArrowRight');
    await at(page, 'one', 'settled');
    await skipTo('talk');
    const [left, right] = await pixels(page, points);
    expect(Math.abs(left! - right!), 'the video is gone').toBeLessThan(6);
    await skipTo('two');
    await expect.poll(() => frameShown(page)).toBe(15);
    expect(errors).toEqual([]);
  }, 60_000);
});

describe('Footage next to the Presentation (`footage: files`)', () => {
  it('writes the videos into a folder next to the HTML and plays them from disk', async () => {
    const dir = besideProject('beside');
    const out = join(work, 'beside-out');
    const result = render(join(dir, 'scripts/marks.yaml'), out);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('marks-footage/frame-numbers.mp4');
    const copy = join(out, 'marks-footage/frame-numbers.mp4');
    expect(readFileSync(copy).equals(readFileSync(join(fixture, 'assets/frame-numbers.mp4')))).toBe(true);
    expect(readFileSync(join(out, 'marks.html'), 'utf8')).not.toContain(readFileSync(copy).subarray(300, 600).toString('base64'));

    // Moved together, the HTML still finds it.
    const moved = join(work, 'moved #1');
    renameSync(out, moved);
    const { page, errors } = await open(join(moved, 'marks.html'));
    await stepThrough(page);
    expect(errors).toEqual([]);
  }, 60_000);

  it('says so in the picture when the video is not there, and still steps', async () => {
    const out = join(work, 'lost');
    expect(render(join(besideProject('lost-project'), 'scripts/marks.yaml'), out).status).toBe(0);
    rmSync(join(out, 'marks-footage'), { recursive: true });
    expect(existsSync(join(out, 'marks-footage'))).toBe(false);
    const { page, errors } = await open(join(out, 'marks.html'));
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-etoki-picture]')?.dataset.etokiReady === 'error');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await at(page, 'one', 'settled');
    expect(errors).toEqual([]);
  }, 60_000);

  it('gives videos of the same name from different folders different names', () => {
    const dir = besideProject('twins');
    cpSync(join(dir, 'assets'), join(dir, 'other'), { recursive: true });
    const script = join(dir, 'scripts/marks.yaml');
    writeFileSync(script, readFileSync(script, 'utf8').replace('chapters:', '  - { id: twin, component: footage, params: { file: ../other/frame-numbers.mp4 } }\nchapters:'));
    const out = join(work, 'twins-out');
    expect(render(script, out).stderr).toBe('');
    expect(readdirSync(join(out, 'marks-footage')).sort()).toEqual(['frame-numbers-2.mp4', 'frame-numbers.mp4']);
  }, 60_000);

  it('rejects another value, saying which there are', () => {
    const dir = besideProject('wrong');
    writeFileSync(join(dir, 'etoki.yaml'), 'etoki: 1\npresentation: { footage: linked }\n');
    expect(() => loadProject(join(dir, 'scripts/marks.yaml'))).toThrow(/presentation\.footage: must be "embedded" \(one HTML file\) or "files"/);
  });
});

describe('the size warning', () => {
  it('names the largest items of a Presentation over 25 MB, largest first', () => {
    const dir = join(work, 'big');
    cpSync(fixture, dir, { recursive: true });
    // A real MP4 followed by a large box that players skip.
    const free = Buffer.alloc(24_000_000);
    free.writeUInt32BE(free.length, 0);
    free.write('free', 4, 'latin1');
    writeFileSync(join(dir, 'assets/big.mp4'), Buffer.concat([readFileSync(join(dir, 'assets/frame-numbers.mp4')), free]));
    const script = join(dir, 'scripts/marks.yaml');
    writeFileSync(script, readFileSync(script, 'utf8').replace('frame-numbers', 'big'));
    const result = render(script, join(work, 'big-out'));
    expect(result.status).toBe(0);
    expect(result.stderr).toMatch(/^Warning: marks\.html is 3\d MB; many ways of sharing a file stop at 25 MB\. Largest items: \.\.\/assets\/big\.mp4 \(32 MB\).*"presentation: \{ footage: files \}"/);
  }, 60_000);

  it('orders videos and voice by size, and says nothing below the limit', () => {
    const { scene } = loadProject(join(fixture, 'scripts/marks.yaml'));
    const input = { scene, pageScript: '', fontFaceCss: '', voice: new Map([['one', new Uint8Array(6_000_000)]]), files: new Map([['a.mp4', { bytes: new Uint8Array(3_000_000) }], ['b.mp4', { bytes: new Uint8Array(12_000_000) }], ['c.mp4', { path: 'x/c.mp4' }]]) };
    expect(sizeWarning('x.html', 'x'.repeat(28_000_000), input)).toContain('Largest items: b.mp4 (16 MB), the voice (8.0 MB), a.mp4 (4.0 MB).');
    expect(sizeWarning('x.html', 'x'.repeat(24_000_000), input)).toBeUndefined();
  });
});
