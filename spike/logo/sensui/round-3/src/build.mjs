// node build.mjs writes ../movement.html: one file, works offline.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { icon } from '../../src/icon.mjs';
import { colours } from '../../../../../logo/src/shapes.mjs';
const here = (p) => new URL(p, import.meta.url);
const fonts = [400, 700].map((w) => `@font-face{font-family:Figtree;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(new URL(import.meta.resolve(`@fontsource/figtree/files/figtree-latin-${w}-normal.woff2`))).toString('base64')}) format("woff2")}`).join('\n');
const { outputFiles: [js] } = await build({ entryPoints: [here('main.js').pathname], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', legalComments: 'inline', logLevel: 'warning' });
const html = readFileSync(here('page.html'), 'utf8')
  .replace('/*FAVICON*/', () => encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${icon(colours.ink, colours.accent)}</svg>`))
  .replace('/*FONTS*/', () => fonts).replace('/*SCRIPT*/', () => js.text.replaceAll('</script', '<\\/script'));
writeFileSync(here('../movement.html'), html);
console.log(`movement.html: ${(html.length / 1024).toFixed(0)} KB`);
