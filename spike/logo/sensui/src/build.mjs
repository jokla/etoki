// Sensui, the Etoki logo. What to do with it, and why: "The idea" in spike/logo/README.md
// node build.mjs writes ../sensui.html (one file, works offline) and the SVG files.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { icon } from './icon.mjs';
import { colours } from './shapes.mjs';
import './svg.mjs';
const here = (p) => new URL(p, import.meta.url);
const fonts = [400, 700].map((w) => `@font-face{font-family:Figtree;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(new URL(import.meta.resolve(`@fontsource/figtree/files/figtree-latin-${w}-normal.woff2`))).toString('base64')}) format("woff2")}`).join('\n');
const { outputFiles: [js] } = await build({ entryPoints: [here('main.js').pathname], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', legalComments: 'inline', logLevel: 'warning' });
const html = readFileSync(here('page.html'), 'utf8')
  .replace('/*FAVICON*/', () => encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${icon(colours.ink, colours.accent)}</svg>`))
  .replace('/*FONTS*/', () => fonts).replace('/*SCRIPT*/', () => js.text.replaceAll('</script', '<\\/script'));
writeFileSync(here('../sensui.html'), html);
console.log(`sensui.html: ${(html.length / 1024).toFixed(0)} KB`);
