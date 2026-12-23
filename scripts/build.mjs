// Bundles the CLI and the render page with esbuild, so Etoki runs on any Node 22+
// without TypeScript stripping (ADR 0003). Plain JavaScript so it needs no build itself.
//   node scripts/build.mjs
import { build } from 'esbuild';
import { cpSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeNotices } from './notices.mjs';
import { copyStyleFiles } from './style-files.mjs';
import { copyVoiceFiles } from './voice-files.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const common = { bundle: true, target: 'es2022', logLevel: 'warning', absWorkingDir: root, metafile: true };

const built = await Promise.all([
  // The CLI: npm dependencies stay external and are installed with Etoki.
  build({ ...common, entryPoints: ['src/cli.ts'], platform: 'node', format: 'esm', packages: 'external', outfile: 'dist/etoki.mjs', banner: { js: '#!/usr/bin/env node' } }),
  // The page the renderer runs in the browser: self-contained, Mediabunny included.
  build({ ...common, entryPoints: ['src/render/page.ts'], platform: 'browser', format: 'iife', outfile: 'dist/page.js' }),
  // The voice page: an ES module importing HeadTTS, which the voice server serves from dist/voice (ADR 0005, ADR 0008).
  build({ ...common, entryPoints: ['src/voice/page.ts'], platform: 'browser', format: 'esm', external: ['/npm/*'], outfile: 'dist/voice-page.js' }),
  // The code inside every Presentation file: self-contained.
  build({ ...common, entryPoints: ['src/presentation/page.ts'], platform: 'browser', format: 'iife', outfile: 'dist/presentation.js' }),
]);

// The Director, for `etoki init` and `etoki skill`.
rmSync(join(root, 'dist/skill'), { recursive: true, force: true });
cpSync(join(root, '.claude/skills/director'), join(root, 'dist/skill/director'), {
  recursive: true,
  // Editors leave hidden files, such as locks that name their user.
  filter: (file) => !basename(file).startsWith('.'),
});

rmSync(join(root, 'dist/voice'), { recursive: true, force: true });
const voiceFolders = copyVoiceFiles(join(root, 'dist/voice'));
rmSync(join(root, 'dist/styles'), { recursive: true, force: true });
const styleFolders = await copyStyleFiles(root, join(root, 'dist/styles'));
writeNotices(root, built.map((b) => b.metafile), [...voiceFolders, ...styleFolders], join(root, 'dist/THIRD-PARTY-NOTICES.md'));
