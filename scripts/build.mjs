// Bundles the CLI and the render page with esbuild, so Etoki runs on any Node 22+
// without TypeScript stripping (ADR 0003). Plain JavaScript so it needs no build itself.
//   node scripts/build.mjs
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const common = { bundle: true, target: 'es2022', logLevel: 'warning', absWorkingDir: root };

await Promise.all([
  // The CLI: npm dependencies stay external and are installed with Etoki.
  build({ ...common, entryPoints: ['src/cli.ts'], platform: 'node', format: 'esm', packages: 'external', outfile: 'dist/etoki.mjs', banner: { js: '#!/usr/bin/env node' } }),
  // The page the renderer runs in the browser: self-contained, Mediabunny included.
  build({ ...common, entryPoints: ['src/render/page.ts'], platform: 'browser', format: 'iife', outfile: 'dist/page.js' }),
  // The voice page: an ES module importing HeadTTS, which the voice server serves from node_modules (ADR 0005).
  build({ ...common, entryPoints: ['src/voice/page.ts'], platform: 'browser', format: 'esm', external: ['/npm/*'], outfile: 'dist/voice-page.js' }),
  // The code inside every Presentation file: self-contained.
  build({ ...common, entryPoints: ['src/presentation/page.ts'], platform: 'browser', format: 'iife', outfile: 'dist/presentation.js' }),
]);
