// PROTOTYPE, throwaway. Copies a rendered Presentation and injects overlay.js into it.
// Usage: node prototypes/presentation-nav/build.mjs [presentation.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = process.argv[2] ?? 'examples/frame-scheduling/out/frame-scheduling/frame-scheduling.html';
const overlay = readFileSync(join(here, 'overlay.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const html = readFileSync(source, 'utf8');
const at = html.lastIndexOf('</body>');
const out = join(here, 'prototype.html');
writeFileSync(out, `${html.slice(0, at)}<script>${overlay}</script>${html.slice(at)}`);
console.log(`Wrote ${out}`);
