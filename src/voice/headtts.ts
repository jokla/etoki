/**
 * The real voice engine (ADR 0005): HeadTTS with Kokoro on WASM at fp32, in a Web Worker
 * of Etoki's pinned Chromium. A local server gives the page HeadTTS, transformers.js,
 * ONNX Runtime's WASM and the model files; any request for anything else is refused and
 * fails the engine, so nothing is fetched from a CDN at render time.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import { launchBrowser } from '../browser.ts';
import type { VoiceEngine } from './engine.ts';
import { brokenVoiceModel, MODEL_ID, MODEL_REVISION } from './model.ts';
import type { VoicePageSpeech } from './page.ts';
import { styleName, voiceStyle } from './mood.ts';
import { MOODS } from '../sound/names.ts';
import { speechItems } from './pronounce.ts';

/** The engine's files, which the build copies into `dist/voice` (ADR 0008): next to the bundled CLI, or there from the source. */
function engineDir(): string {
  const found = ['./voice', '../../dist/voice'].map((path) => fileURLToPath(new URL(path, import.meta.url))).find((dir) => existsSync(join(dir, 'engine.json')));
  if (found === undefined) throw new Error('the voice engine is not built; in a checkout of Etoki, run "npm run build"');
  return found;
}

const ORT_WASM = 'ort-wasm-simd-threaded.asyncify';
/** Goes up with every change to what the engine is given for the same words (pronounce.ts, mood.ts), so that no speech from before is used. */
const WAY = 3;
/** ONNX Runtime threads, fixed so the audio does not depend on the machine's core count. */
const ORT_THREADS = 4;

/**
 * Loaded by HeadTTS's worker in place of transformers.js: the same module, set to load
 * the model and ONNX Runtime from the local server only, with no browser caching.
 */
const TRANSFORMERS_MODULE = `import { env } from '/npm/@huggingface/transformers/dist/transformers.min.js';
export * from '/npm/@huggingface/transformers/dist/transformers.min.js';
env.allowRemoteModels = false;
env.allowLocalModels = true;
// A path, not a URL: transformers.js checks local files only by path. HeadTTS runs this in a
// worker started from a blob: URL, so paths are resolved against the server here.
env.localModelPath = '/model/';
const origin = new URL(import.meta.url).origin;
const fetchLocal = globalThis.fetch.bind(globalThis);
env.fetch = (url, init) => fetchLocal(new URL(String(url), origin), init);
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = {
  mjs: origin + '/npm/onnxruntime-web/dist/${ORT_WASM}.mjs',
  wasm: origin + '/npm/onnxruntime-web/dist/${ORT_WASM}.wasm',
};
env.backends.onnx.wasm.numThreads = ${ORT_THREADS};
`;

const TYPES: Record<string, string> = {
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};

// Cross-origin isolation lets ONNX Runtime use threads (SharedArrayBuffer).
const ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };

/**
 * The name the HeadTTS engine will have, known without starting it (so the speech cache
 * can be read without the model): the versions of HeadTTS, transformers.js and ONNX
 * Runtime, the model and its revision, the backend, precision and thread count.
 */
export function headTtsEngineName(): string {
  const versions = JSON.parse(readFileSync(join(engineDir(), 'engine.json'), 'utf8')) as Record<string, string>;
  return (
    `headtts ${versions['@met4citizen/headtts']}, transformers.js ${versions['@huggingface/transformers']}, onnxruntime-web ${versions['onnxruntime-web']}, ` +
    `Kokoro-82M v1.0 ONNX @${MODEL_REVISION.slice(0, 12)}, wasm fp32, ${ORT_THREADS} threads, Etoki's way of speaking ${WAY}`
  );
}

export interface HeadTtsOptions {
  /** The folder holding the model files (see model.ts). */
  modelDir: string;
  /** The first voice to load. */
  voice: string;
  /** The bundled `dist/voice-page.js`, which sits next to the bundled CLI. */
  pageScript?: string;
}

/** Start the pinned browser on the voice page and load the model. Close it when done. */
export async function openHeadTtsEngine(options: HeadTtsOptions): Promise<VoiceEngine> {
  const pageScript = options.pageScript ?? readFileSync(new URL('./voice-page.js', import.meta.url), 'utf8');
  const roots: Record<string, string> = {
    '/npm/': engineDir(),
    [`/model/${MODEL_ID}/`]: options.modelDir,
  };
  const html = `<!doctype html><meta charset="utf-8"><script type="module">${pageScript.replace(/<\/script/gi, '<\\/script')}</script>`;
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    if (path === '/') {
      res.writeHead(200, { ...ISOLATED, 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (path === '/voice/transformers.mjs') {
      res.writeHead(200, { ...ISOLATED, 'content-type': 'text/javascript' });
      res.end(TRANSFORMERS_MODULE);
      return;
    }
    const styled = /^(.*\/voices\/[a-z_]+)(?:~([a-z]+))?\.bin$/.exec(path);
    const mood = MOODS.find((m) => m === styled?.[2]);
    const file = localFile(roots, styled === null ? path : `${styled[1]}.bin`);
    if (file === undefined) {
      res.writeHead(404, ISOLATED);
      res.end();
      return;
    }
    if (styled !== null) {
      res.writeHead(200, { ...ISOLATED, 'content-type': 'application/octet-stream' });
      res.end(voiceStyle(readFileSync(file), mood));
      return;
    }
    res.writeHead(200, { ...ISOLATED, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  let browser: Browser | undefined;
  try {
    browser = await launchBrowser();
    const context = await browser.newContext();
    const refused: string[] = [];
    // Workers' requests go through the context too.
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(`${origin}/`)) return route.continue();
      refused.push(url);
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    context.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const failed = (what: string, error: unknown) =>
      new Error(
        `the voice engine ${what}: ${error instanceof Error ? error.message : String(error)}` +
          (refused.length > 0 ? `; it tried to fetch ${refused.join(', ')}, but Etoki serves the voice only from local files` : '') +
          (errors.length > 0 ? `; ${errors.join('; ')}` : ''),
      );
    await page.goto(`${origin}/`);
    await page.waitForFunction(() => typeof window.etokiVoice?.connect === 'function').catch((error: unknown) => {
      throw failed('did not start', error);
    });
    await page.evaluate((o) => window.etokiVoice.connect(o), { voice: options.voice, model: MODEL_ID }).catch((error: unknown) => {
      throw brokenVoiceModel(options.voice, options.modelDir, failed('could not load the model', error).message);
    });
    const opened = browser;
    return {
      name: headTtsEngineName(),
      async speak(request) {
        let speech: VoicePageSpeech;
        try {
          speech = await page.evaluate((r) => window.etokiVoice.speak(r), { groups: speechItems(request.words, request.pronounce), voice: styleName(request.voice, request.mood), speed: request.speed });
        } catch (error) {
          throw failed(`could not speak "${request.words.join(' ')}"`, error);
        }
        if (refused.length > 0) throw failed('fetched from outside', new Error('refused'));
        const bytes = Buffer.from(speech.pcm, 'base64');
        const pcm = new Int16Array(bytes.length / 2);
        for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readInt16LE(i * 2);
        return { pcm, words: speech.words };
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

/** The file a request path names under one of `roots`, if it exists; never outside them. */
function localFile(roots: Record<string, string>, path: string): string | undefined {
  for (const [prefix, root] of Object.entries(roots)) {
    if (!path.startsWith(prefix)) continue;
    const file = normalize(join(root, path.slice(prefix.length)));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return undefined;
    return file;
  }
  return undefined;
}
