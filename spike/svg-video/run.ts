/**
 * Spike: can SVG frames become an MP4 inside a headless browser, deterministically,
 * with no FFmpeg? Bundles page.ts, serves it on 127.0.0.1 (WebCodecs needs a secure
 * context), renders the same clip twice per browser and compares pixel hashes.
 *
 *   npm run spike:svg-video            # Chromium
 *   npm run spike:svg-video -- firefox  # also try Firefox (and webkit)
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium, firefox, webkit, type BrowserType } from 'playwright';
import type { SpikeResult } from './page.ts';

// Paths are relative to the project root, where npm runs scripts.
const here = join(process.cwd(), 'spike/svg-video');
const outDir = join(process.cwd(), 'out/spike');
mkdirSync(outDir, { recursive: true });

const require = createRequire(join(process.cwd(), 'package.json'));
const fontPath = join(dirname(require.resolve('@fontsource/inter/package.json')), 'files/inter-latin-400-normal.woff2');
const fontBase64 = readFileSync(fontPath).toString('base64');

const bundle = await build({ entryPoints: [join(here, 'page.ts')], bundle: true, format: 'esm', write: false, target: 'es2022' });
const html = `<!doctype html><meta charset="utf-8"><script type="module">${bundle.outputFiles[0]!.text}</script>`;

const server = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(html);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = (server.address() as { port: number }).port;

const browsers: Record<string, BrowserType> = { chromium, firefox, webkit };
const wanted = ['chromium', ...process.argv.slice(2).filter((b) => b !== 'chromium')];
const options = { seconds: 4, fps: 30, fontBase64 };
const hashesByBrowser: Record<string, string[]> = {};

for (const name of wanted) {
  const type = browsers[name];
  if (!type) {
    console.log(`${name}: unknown browser, skipped`);
    continue;
  }
  let browser;
  try {
    browser = await type.launch();
  } catch (error) {
    console.log(`${name}: could not launch (${(error as Error).message.split('\n')[0]})`);
    continue;
  }
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => typeof window.etokiSpike === 'function');
    const runs: SpikeResult[] = [];
    for (let i = 0; i < 2; i++) {
      const started = Date.now();
      runs.push(await page.evaluate((o) => window.etokiSpike(o), options));
      console.log(`${name} run ${i + 1}: ${runs[i]!.frames} frames in ${Date.now() - started} ms (raster+hash ${runs[i]!.rasterMs.toFixed(0)} ms, encode ${runs[i]!.encodeMs.toFixed(0)} ms)`);
    }
    const [a, b] = runs as [SpikeResult, SpikeResult];
    const differing = a.frameHashes.filter((h, i) => h !== b.frameHashes[i]).length;
    console.log(`${name}: ${differing === 0 ? 'deterministic' : `${differing} frames differ between runs`} (pixel hashes)`);
    console.log(`${name}: ${a.container}, video bytes ${a.videoBase64 === b.videoBase64 ? 'identical' : 'differ'} between runs`);
    const file = join(outDir, `${name}.${a.container.endsWith('mp4') ? 'mp4' : 'webm'}`);
    writeFileSync(file, Buffer.from(a.videoBase64, 'base64'));
    console.log(`${name}: wrote ${file}`);
    hashesByBrowser[name] = a.frameHashes;
    const still = await page.evaluate((o) => window.etokiSnapshot(o), { t: 4, fontBase64 });
    writeFileSync(join(outDir, `${name}-snapshot.png`), Buffer.from(still.pngBase64, 'base64'));
    console.log(`${name}: embedded font ${still.fontUsed ? 'used' : 'NOT used (fallback font)'}; wrote ${name}-snapshot.png`);
  } catch (error) {
    console.log(`${name}: failed: ${(error as Error).message.split('\n')[0]}`);
  } finally {
    await browser.close();
  }
}

const names = Object.keys(hashesByBrowser);
for (let i = 1; i < names.length; i++) {
  const base = hashesByBrowser[names[0]!]!;
  const other = hashesByBrowser[names[i]!]!;
  const same = base.filter((h, j) => h === other[j]).length;
  console.log(`${names[0]} vs ${names[i]}: ${same}/${base.length} frames pixel-identical`);
}
server.close();
