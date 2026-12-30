/**
 * Seam B for Footage on a Part in the Presentation: the bundled CLI renders it, and headless
 * Chromium opens it from disk and steps through it. 320×180, drawn in software.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { project as toArea, type Camera } from '../plugins/3d/src/camera.ts';
import type { Vec3 } from './support/glb.ts';
import { screenProject, TONES, type ScreenProject } from './support/screen.ts';

const cli = join(import.meta.dirname, '../dist/etoki.mjs');
const work = mkdtempSync(join(tmpdir(), 'etoki-footage-on-part-presentation-'));
const SOFTWARE = ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({ args: SOFTWARE });
});
afterAll(async () => {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
});

interface Face {
  centre: Vec3;
  normal: Vec3;
  right: Vec3;
  size: [number, number];
}
type Seen = PictureLayer & { data: { camera: Camera; screens: Record<string, Face> } };

/** Frame 11 (bits 1101 0000, lowest first) stands until the play; it then freezes on frame 38 (0110 0100). */
const BITS = { still: [1, 1, 0, 1, 0, 0, 0, 0], played: [0, 1, 1, 0, 0, 1, 0, 0] };
const PROJECT: ScreenProject = {
  model: 'views: { front: { from: [0, 0, 1], look: monitor } }\n',
  params: '{ file: ../assets/clip.mp4, start: 0.367s, marks: { later: 1.267s } }',
  beats: ['{ id: still, say: "{device view front 0s} Look at the screen." }', '{ id: played, say: "{clip play later} It plays on, and freezes.", hold: 1s }'],
};

/** Renders a project's Presentation; returns the HTML's path, what render said, and where the bits are in each Beat's picture. */
async function presentation(name: string, project: ScreenProject, settings = '') {
  const root = join(work, name);
  const script = screenProject(root, project);
  writeFileSync(join(root, 'etoki.yaml'), readFileSync(join(root, 'etoki.yaml'), 'utf8') + settings);
  const out = join(root, 'out');
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', cli, 'render', script, '--out', out, '--only', 'presentation'], { encoding: 'utf8' });
  // Warnings come on stderr.
  if (settings === '') expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  const { project: loaded } = await loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
  const layers = layerRenderer(loaded.scene);
  const places = Object.fromEntries(
    loaded.scene.timeline.chapters[0]!.beats.map((beat) => {
      const { box, data } = layers(settledTime(beat, loaded.scene.output.fps)).find((l) => l.kind === 'picture') as Seen;
      const { centre, normal, right, size } = data.screens['monitor']!;
      const up = [normal[1] * right[2] - normal[2] * right[1], normal[2] * right[0] - normal[0] * right[2], normal[0] * right[1] - normal[1] * right[0]];
      const bits = Array.from({ length: 8 }, (_, k) => {
        const [u, v] = [((k + 0.5) / 8 - 0.5) * size[0], 0.25 * size[1]];
        const { x, y } = toArea(data.camera, box, [0, 1, 2].map((i) => centre[i]! + u * right[i]! + v * up[i]!) as Vec3)!;
        return [Math.round(x), Math.round(y)] as [number, number];
      });
      return [beat.id, bits];
    }),
  );
  return { file: join(out, 'device.html'), out, said: result.stderr, places };
}

/** Opens a Presentation with its stage exactly the size of the frame, captions off. */
async function open(file: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 640, height: 500 } })).newPage();
  page.on('pageerror', (error) => expect.fail(error.message));
  await page.addInitScript(() => {
    const seen = { contexts: [] as WebGL2RenderingContext[], videos: [] as HTMLVideoElement[], sounding: 0, apart: -1 };
    Object.assign(window, { seen });
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      const context = getContext.apply(this, args);
      if (context instanceof WebGL2RenderingContext && !seen.contexts.includes(context)) seen.contexts.push(context);
      return context;
    } as typeof getContext;
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLVideoElement && !seen.videos.includes(this)) seen.videos.push(this);
      return play.call(this);
    };
    // How many sounds are on, but for the voice, and how many seconds away from its video the last one started.
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      seen.sounding++;
      seen.apart = Math.abs((args[1] ?? 0) - seen.videos[0]!.currentTime);
      this.addEventListener('ended', () => seen.sounding--);
      start.apply(this, args);
    };
  });
  await page.goto(pathToFileURL(file).href);
  await page.addStyleTag({ content: 'body{display:block!important}#outline,#controls{display:none!important}#stage{width:320px!important;height:180px!important}' });
  await page.keyboard.press('c');
  await shown(page);
  return page;
}

async function shown(page: Page, ready = 'true'): Promise<void> {
  await page.waitForFunction((ready) => {
    const pictures = [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')];
    return pictures.length > 0 && pictures.every((p) => p.dataset.etokiReady === ready);
  }, ready);
}

/** Next twice: plays the next Beat and skips to its settled frame. */
async function step(page: Page, beat: string, ready = 'true'): Promise<void> {
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  });
  await page.waitForFunction((b) => document.body.dataset.etokiBeat === b && document.body.dataset.etokiPhase === 'settled', beat);
  await shown(page, ready);
}

/** The frame number's bits on the screen, read from the picture's canvas: 1 white, 0 black, -1 neither. */
const bits = (page: Page, places: [number, number][]) =>
  page.evaluate((places) => {
    const ctx = document.querySelector<HTMLCanvasElement>('[data-etoki-picture="device"]')!.getContext('2d')!;
    return places.map(([x, y]) => {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return Math.min(r!, g!, b!) > 180 ? 1 : Math.max(r!, g!, b!) < 60 ? 0 : -1;
    });
  }, places);

describe('Footage on a Part in the Presentation', () => {
  it('shows the expected frame on the Part, embedded, and survives WebGL lost and given back', async () => {
    const { file, places } = await presentation('embedded', PROJECT);
    const page = await open(file);
    // Footage on a Part is not drawn flat on the stage too.
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-etoki-picture]')].map((p) => p.dataset.etokiPicture))).toEqual(['device']);
    await step(page, 'still');
    expect(await bits(page, places['still']!)).toEqual(BITS.still);
    // Kept: a lost context gives no extensions.
    const webgl = (what: 'loseContext' | 'restoreContext') =>
      page.evaluate((what) => {
        const w = window as unknown as { seen: { contexts: WebGL2RenderingContext[] }; lose?: WEBGL_lose_context };
        w.lose ??= w.seen.contexts[0]!.getExtension('WEBGL_lose_context')!;
        w.lose[what]();
      }, what);
    await webgl('loseContext');
    await shown(page, 'still');
    await step(page, 'played', 'still');
    await webgl('restoreContext');
    await shown(page);
    expect(await bits(page, places['played']!)).toEqual(BITS.played);
  }, 120_000);

  it('embeds the video all the same when Footage is kept in files, and says so', async () => {
    const { file, out, said, places } = await presentation('files', PROJECT, 'presentation: { footage: files }\n');
    expect(said).toBe('Warning: "../assets/clip.mp4" is embedded in device.html all the same, although presentation.footage is "files": it is drawn on another picture (on: …), and browsers do not let a page opened from disk draw a video from a file next to it there\n');
    expect(existsSync(join(out, 'device-footage'))).toBe(false);
    const page = await open(file);
    await step(page, 'still');
    expect(await bits(page, places['still']!)).toEqual(BITS.still);
  }, 120_000);

  it('stands still on the Part in a Pause, on a frame on its way, and plays on from it', async () => {
    const { file, places } = await presentation('paused', PROJECT);
    const page = await open(file);
    await step(page, 'still');
    /** The number of the frame on the Part. */
    const frame = async () => (await bits(page, places['played']!)).reduce((n: number, bit, k) => n + (bit === 1 ? 2 ** k : 0), 0);
    await page.keyboard.press('Space');
    // Past the start, frame 11, so the video is on its way to frame 38. The picture's canvas gets it only at rest.
    await expect.poll(() => page.evaluate(() => (window as unknown as { seen: { videos: HTMLVideoElement[] } }).seen.videos[0]!.currentTime * 30), { interval: 20 }).toBeGreaterThan(16);
    await page.keyboard.press('Space');
    await shown(page);
    const paused = await frame();
    expect(paused).toBeGreaterThan(14);
    expect(paused).toBeLessThan(38);
    expect(await page.evaluate(() => (window as unknown as { seen: { videos: HTMLVideoElement[] } }).seen.videos[0]!.paused)).toBe(true);
    await page.waitForTimeout(1500);
    expect(await frame()).toBe(paused);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    await shown(page);
    expect(await bits(page, places['played']!)).toEqual(BITS.played);
  }, 120_000);

  it('plays its sound while it plays on the Part', async () => {
    const { file } = await presentation('sound', { clip: TONES, params: '{ file: ../assets/clip.mp4, sound: true }', beats: ['{ id: still, say: Look. }', '{ id: plays, say: "It {clip play} plays.", hold: 2s }'] });
    const page = await open(file);
    await step(page, 'still');
    const video = () => page.evaluate(() => (({ videos, sounding }) => ({ paused: videos[0]!.paused, sounding }))((window as unknown as { seen: { videos: HTMLVideoElement[]; sounding: number } }).seen));
    const [on, off] = [{ paused: false, sounding: 1 }, { paused: true, sounding: 0 }];
    /**
     * Presses a key and waits until the video and its sound are both on, or both off. It starts to look before the key is pressed, for
     * the video lasts only 2 s, and on a small machine it can be over by the time the page answers again. It looks at every frame, for as long
     * as it takes: the sound comes in with the second frame of a play, and there two frames can take more than a second. Sound that never
     * comes still fails.
     */
    const press = async (key: string, state: typeof on) => {
      const there = page.waitForFunction(({ paused, sounding }) => {
        const { seen } = window as unknown as { seen: { videos: HTMLVideoElement[]; sounding: number } };
        return seen.videos[0]?.paused === paused && seen.sounding === sounding;
      }, state);
      await Promise.all([there, page.keyboard.press(key)]);
    };
    /** How far from its video the sound came in. When it does depends on how fast the machine is; that it is at the same place, give or take some slow frames, does not. */
    const apart = () => page.evaluate(() => (window as unknown as { seen: { apart: number } }).seen.apart);
    await press('ArrowRight', on);
    expect(await apart()).toBeLessThan(0.5);
    await press('Space', off);
    await page.waitForTimeout(500);
    expect(await video()).toEqual(off);
    await press('Space', on);
    expect(await apart()).toBeLessThan(0.5);
    // Skipping from a Pause leaves it silent.
    await press('Space', off);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    expect(await video()).toEqual(off);
    await page.keyboard.press('Home');
    await step(page, 'still');
    await press('ArrowRight', on);
    expect(await apart()).toBeLessThan(0.5);
    await page.waitForFunction(() => document.body.dataset.etokiPhase === 'settled');
    await page.waitForFunction(() => (window as unknown as { seen: { sounding: number } }).seen.sounding === 0);
    expect(await video()).toEqual(off);
  }, 120_000);
});
