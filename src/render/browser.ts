import { createReadStream, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser, Page } from 'playwright';
import { launchBrowser } from '../browser.ts';
import type { SnapshotPicture } from '../frame/excalidraw.ts';
import type { Scene } from '../frame/scene.ts';
import { oneCoreArgs, usableCores, useCores } from './cores.ts';
import type { Stereo } from '../sound/dsp.ts';
import { FILES_PATH, SOUND_PATH } from './files.ts';
import { GraphicsError, isSoftwareRenderer, rendererArgs, webglRenderer, type Renderer } from './renderer.ts';
import type { PictureStillsRequest, PictureStillsResult, StillsRequest, StillsResult, VideoRequest, VideoResult, VoiceClipsResult, VoiceTrackRequest } from './page.ts';

/** One open render page in Etoki's pinned headless Chromium. Reuse it for every output of a render. */
export interface RenderSession {
  /**
   * Encode [from, to) seconds of the Scene as an MP4, with a voice track when `voice` is given. `sound` takes the place of
   * the voice: everything heard in that time but Footage, already mixed.
   */
  video(scene: Scene, range: { from: number; to: number; captions: boolean; voice?: VoiceTrackRequest; sound?: { mix: Stereo; spoken: boolean } }): Promise<{ bytes: Uint8Array; frames: number; renderMs: number }>;
  /** The frames at `times` as SVG (fonts and pictures embedded, no external references) and PNG, and each picture by itself. */
  stills(scene: Scene, times: number[], options?: { captions?: boolean }): Promise<{ svg: string; png: Uint8Array; pictures: SnapshotPicture[] }[]>;
  /** The pictures of these stage instances in the frames at `times`, whole and at full strength: WebP images, each once, and per time which of them each instance shows. */
  pictureStills(scene: Scene, times: number[], instances: string[]): Promise<{ images: Uint8Array[]; shown: Record<string, number>[] }>;
  /** Each Beat's speech as its own Opus-in-WebM clip, in the order given, for the Presentation. */
  voiceClips(voice: VoiceTrackRequest): Promise<Uint8Array[]>;
  /** `sound` as AAC in an .m4a file. */
  soundFile(sound: Stereo): Promise<Uint8Array>;
  /** The browser's own name for what it draws with (WebGL's unmasked renderer), when it has WebGL. */
  readonly graphics: string | undefined;
  /** Whether the video encoder counts one core whatever the machine has, so that videos of any size are the same bytes everywhere. */
  readonly oneCore: boolean;
  close(): Promise<void>;
}

export interface SessionOptions {
  /** What to draw with (default software). `gpu` checks that the browser really got a graphics card and throws if not. */
  renderer?: Renderer;
  /** Replaces the arguments that choose the renderer; for tests that need a machine without a card. */
  chromiumArgs?: string[];
}

/**
 * Start the pinned browser on a page holding the bundled frame function and Mediabunny.
 * The page is served from 127.0.0.1 because WebCodecs needs a secure context.
 * `fontFaceCss` (the project's fonts, as data URIs) is embedded into every frame.
 * `files` are the files pictures are drawn from (`Project.files`), served under their names.
 * `renderer` software is chosen explicitly, never left to the browser. With gpu the session is refused unless
 * the browser reports a graphics card: it never falls back to software silently.
 * In software the page's process starts on one core (cores.ts), so that the machine's number of cores cannot change a video.
 * `pageScript` is the bundled `dist/page.js`, which sits next to the bundled CLI.
 */
export async function openRenderSession(fontFaceCss: string, files: ReadonlyMap<string, string> = new Map(), pageScript = readFileSync(new URL('./page.js', import.meta.url), 'utf8'), { renderer = 'software', chromiumArgs }: SessionOptions = {}): Promise<RenderSession> {
  const html = `<!doctype html><meta charset="utf-8"><script>${pageScript.replace(/<\/script/gi, '<\\/script')}</script>`;
  let served: Stereo | undefined;
  const server = createServer((req, res) => {
    if (req.url === SOUND_PATH && served !== undefined) {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      for (const side of served) res.write(Buffer.from(side.buffer, side.byteOffset, side.byteLength));
      return void res.end();
    }
    if (req.url?.startsWith(FILES_PATH) === true) {
      const file = files.get(decodeURIComponent(req.url.slice(FILES_PATH.length)));
      if (file === undefined) return void res.writeHead(404).end();
      const content = createReadStream(file);
      // Unreadable since the project was loaded: the page reports it by name.
      content.once('error', () => (res.headersSent ? res.destroy() : res.writeHead(404).end()));
      return void content.pipe(res);
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser: Browser | undefined;
  try {
    const cores = renderer === 'software' ? usableCores() : undefined;
    browser = await launchBrowser({ args: [...(chromiumArgs ?? rendererArgs(renderer)), ...(cores !== undefined ? oneCoreArgs(cores) : [])] });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const context = await browser.newContext();
    // Everything a render needs is in the page; nothing is fetched from elsewhere (workers included).
    await context.route('**/*', (route) => (route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort('blockedbyclient')));
    const page: Page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/`);
    await page.waitForFunction(() => typeof window.etoki?.renderStills === 'function').catch(() => {
      throw new Error(`the render page did not start${errors.length > 0 ? `: ${errors.join('; ')}` : ''}`);
    });
    // The count the encoder uses too.
    const oneCore = (await page.evaluate(() => navigator.hardwareConcurrency)) === 1;
    if (cores !== undefined) await useCores(browser, cores);
    const graphics = await page.evaluate(webglRenderer);
    if (renderer === 'gpu' && (graphics === undefined || isSoftwareRenderer(graphics))) {
      throw new GraphicsError(graphics);
    }
    const opened = browser;
    return {
      graphics,
      oneCore,
      async video(scene, { sound, ...range }) {
        served = sound?.mix;
        const request: VideoRequest = { scene, ...range, fontFaceCss, renderer, ...(sound !== undefined ? { sound: { spoken: sound.spoken } } : {}) };
        try {
          const result: VideoResult = await page.evaluate((r) => window.etoki.renderVideo(r), request);
          return { bytes: Buffer.from(result.base64, 'base64'), frames: result.frames, renderMs: result.renderMs };
        } finally {
          // A long video's sound takes more than 100 MB.
          served = undefined;
        }
      },
      async stills(scene, times, options = {}) {
        const request: StillsRequest = { scene, times, captions: options.captions ?? false, fontFaceCss };
        const result: StillsResult = await page.evaluate((r) => window.etoki.renderStills(r), request);
        return result.stills.map((s) => ({ svg: s.svg, png: Buffer.from(s.png, 'base64'), pictures: s.pictures.map((p) => ({ ...p, png: Buffer.from(p.png, 'base64') })) }));
      },
      async pictureStills(scene, times, instances) {
        const request: PictureStillsRequest = { scene, times, instances };
        const result: PictureStillsResult = await page.evaluate((r) => window.etoki.renderPictureStills(r), request);
        return { ...result, images: result.images.map((image) => Buffer.from(image, 'base64')) };
      },
      async soundFile(sound) {
        served = sound;
        try {
          return Buffer.from(await page.evaluate(() => window.etoki.encodeSound()), 'base64');
        } finally {
          served = undefined;
        }
      },
      async voiceClips(voice) {
        const result: VoiceClipsResult = await page.evaluate((r) => window.etoki.encodeVoiceClips(r), voice);
        return result.clips.map((c) => Buffer.from(c, 'base64'));
      },
      async close() {
        await opened.close();
        server.close();
      },
    };
  } catch (error) {
    await browser?.close();
    server.close();
    throw error;
  }
}
