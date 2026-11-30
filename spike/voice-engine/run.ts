/**
 * Spike: which local Kokoro engine should Etoki use, HeadTTS in the render Chromium or
 * Python `kokoro`? Both speak the same corpus; each reports its own word timings; a
 * separate forced aligner (align.py) measures where the words really are in each WAV.
 *
 *   npm run spike:voice-engine            # both engines, then the comparison
 *   npm run spike:voice-engine -- head    # only HeadTTS (or: py, align)
 *
 * Needs the throwaway installs described in docs/research/voice-engine-spike.md.
 */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
import { loadCorpus } from './corpus.ts';
import type { HeadResult } from './page.ts';

const root = process.cwd();
const here = join(root, 'spike/voice-engine');
const work = join(root, 'out/spike/voice');
const python = join(work, '.venv/bin/python');
const nodeModules = join(work, 'node/node_modules');
const VOICE = process.env.VOICE ?? 'af_heart';
const steps = process.argv.slice(2);
const wants = (s: string) => steps.length === 0 || steps.includes(s);

mkdirSync(work, { recursive: true });
const corpus = loadCorpus(root);
writeFileSync(join(work, 'corpus.json'), JSON.stringify(corpus, null, 1));

if (wants('py')) {
  execFileSync(python, [join(here, 'kokoro_py.py'), join(work, 'corpus.json'), join(work, 'kokoro-py'), VOICE], { stdio: 'inherit' });
}

if (wants('head')) await runHeadTTS();

if (wants('align')) {
  execFileSync(python, [join(here, 'align.py'), work], { stdio: 'inherit' });
}

async function runHeadTTS(): Promise<void> {
  const out = join(work, 'headtts');
  mkdirSync(out, { recursive: true });
  const bundle = await build({
    entryPoints: [join(here, 'page.ts')], bundle: true, format: 'esm', write: false, target: 'es2022',
    external: ['/node_modules/*'],
  });
  const html = `<!doctype html><meta charset="utf-8"><script type="module">${bundle.outputFiles[0]!.text}</script>`;
  const types: Record<string, string> = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.txt': 'text/plain', '.json': 'application/json' };
  const server = createServer((req, res) => {
    // Cross-origin isolation lets onnxruntime-web use threads (SharedArrayBuffer).
    const headers = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    if (path === '/') {
      res.writeHead(200, { ...headers, 'content-type': 'text/html' });
      res.end(html);
      return;
    }
    const file = normalize(join(nodeModules, path.replace(/^\/node_modules\//, '')));
    if (!path.startsWith('/node_modules/') || !file.startsWith(nodeModules) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, headers);
      res.end();
      return;
    }
    res.writeHead(200, { ...headers, 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;

  // A persistent profile keeps the downloaded model in the browser cache between runs.
  const context = await chromium.launchPersistentContext(join(work, 'chromium-profile'), {
    headless: true,
    args: (process.env.HEAD_ARGS ?? '').split(' ').filter(Boolean),
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    page.on('console', (m) => { if (m.type() === 'error') console.log(`  [page] ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => typeof window.headConnect === 'function');
    const gpu = await page.evaluate(async () => Boolean((navigator as any).gpu && (await (navigator as any).gpu.requestAdapter())));
    console.log(`headtts: WebGPU adapter ${gpu ? 'available' : 'not available'}; crossOriginIsolated=${await page.evaluate(() => crossOriginIsolated)}`);
    const endpoints = (process.env.HEAD_ENDPOINTS ?? 'webgpu,wasm').split(',');
    const dtype = process.env.HEAD_DTYPE ?? 'fp32';
    const started = Date.now();
    const backend = await page.evaluate((o) => window.headConnect(o), { voice: VOICE, dtype, endpoints });
    console.log(`headtts: connected (${backend}, ${dtype}) in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    for (const line of corpus) {
      const runs: HeadResult[] = [];
      for (let i = 0; i < 2; i++) runs.push(await page.evaluate((t) => window.headSpeak(t), line.words.join(' ')));
      const [a, b] = runs as [HeadResult, HeadResult];
      const hash = (r: HeadResult) => createHash('sha256').update(r.pcmBase64).digest('hex').slice(0, 12);
      const pcm = Buffer.from(a.pcmBase64, 'base64');
      writeFileSync(join(out, `${line.id}.wav`), wav(pcm, 24000));
      writeFileSync(join(out, `${line.id}.json`), JSON.stringify({
        words: a.words, seconds: pcm.length / 2 / 24000, synthesis_seconds: a.synthesisMs / 1000,
        deterministic: hash(a) === hash(b) && JSON.stringify(a.words) === JSON.stringify(b.words),
      }, null, 1));
      console.log(`headtts ${line.id}: ${(pcm.length / 2 / 24000).toFixed(2)} s audio in ${(a.synthesisMs / 1000).toFixed(2)} s; repeat ${hash(a) === hash(b) ? 'identical' : 'DIFFERS'}`);
    }
  } finally {
    await context.close();
    server.close();
  }
}

function wav(pcm: Buffer, rate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
