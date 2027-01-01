// Bundles the CLI and the render page with esbuild, so Etoki runs on any Node 22+
// without TypeScript stripping (ADR 0003). Plain JavaScript so it needs no build itself.
//   node scripts/build.mjs
import { build } from 'esbuild';
import { cpSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeNotices } from './notices.mjs';
import { copyStyleFiles } from './style-files.mjs';
import { copyVoiceFiles } from './voice-files.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const common = { bundle: true, target: 'es2022', logLevel: 'warning', absWorkingDir: root, metafile: true };

const built = await Promise.all([
  // The CLI: npm dependencies stay external and are installed with Etoki. Its only dev dependency, the synthesizer, is put into it:
  // that one asks npm for the latest version of its decoder, and another version could make other bytes.
  build({ ...common, entryPoints: ['src/cli.ts'], platform: 'node', format: 'esm', external: Object.keys(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies), outfile: 'dist/etoki.mjs', banner: { js: '#!/usr/bin/env node' } }),
  // The page the renderer runs in the browser: self-contained, Mediabunny included.
  build({ ...common, entryPoints: ['src/render/page.ts'], platform: 'browser', format: 'iife', outfile: 'dist/page.js' }),
  // The voice page: an ES module importing HeadTTS, which the voice server serves from dist/voice (ADR 0005, ADR 0008).
  build({ ...common, entryPoints: ['src/voice/page.ts'], platform: 'browser', format: 'esm', external: ['/npm/*'], outfile: 'dist/voice-page.js' }),
  // The code inside every Presentation file: self-contained. A project without sound gets one that knows nothing of it.
  build({ ...common, entryPoints: ['src/presentation/page.ts'], platform: 'browser', format: 'iife', dropLabels: ['SOUND'], outfile: 'dist/presentation.js' }),
  build({ ...common, entryPoints: ['src/presentation/page.ts'], platform: 'browser', format: 'iife', outfile: 'dist/presentation-sound.js' }),
]);

// The Director, for `etoki init` and `etoki skill`.
rmSync(join(root, 'dist/skill'), { recursive: true, force: true });
cpSync(join(root, '.claude/skills/director'), join(root, 'dist/skill/director'), {
  recursive: true,
  // Editors leave hidden files, such as locks that name their user.
  filter: (file) => !basename(file).startsWith('.'),
});

// What sound needs beside the code: the starter Scores and the recorded Sound effects.
for (const folder of ['scores', 'effects']) {
  rmSync(join(root, 'dist', folder), { recursive: true, force: true });
  cpSync(join(root, 'src/sound', folder), join(root, 'dist', folder), { recursive: true });
}

rmSync(join(root, 'dist/voice'), { recursive: true, force: true });
const voiceFolders = copyVoiceFiles(join(root, 'dist/voice'));
rmSync(join(root, 'dist/styles'), { recursive: true, force: true });
const styleFolders = await copyStyleFiles(root, join(root, 'dist/styles'));

// Where the sounds are from is in Etoki's own code, beside what downloads them.
const { outputFiles } = await build({ ...common, entryPoints: ['src/sound/sources.ts'], platform: 'node', format: 'esm', write: false });
const sounds = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
for (const file of readdirSync(join(root, 'dist/effects'))) if (!sounds.SHIPPED.some((s) => s.file === `effects/${file}`)) throw new Error(`src/sound/effects/${file} has no source; add it to src/sound/sources.ts`);
writeNotices(root, built.map((b) => b.metafile), [...voiceFolders, ...styleFolders], { shipped: sounds.SHIPPED, downloaded: sounds.DOWNLOADED, texts: join(root, 'src/sound/licences') }, join(root, 'dist/THIRD-PARTY-NOTICES.md'));
