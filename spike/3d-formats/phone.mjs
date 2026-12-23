/** Makes out/phone.html, one file with everything in it, to open on a phone. */
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const here = (path) => new URL(path, import.meta.url).pathname;
const { outputFiles } = await build({ entryPoints: [here('src/phone.ts')], bundle: true, minify: true, format: 'esm', write: false, target: 'es2022', external: ['module', 'node:*', 'fs', 'path', 'url', 'replicad', 'replicad-opencascadejs'], define: { WEBGPU: 'false' }, nodePaths: [here('node_modules')] });
const data = { camera: 'out/assets/camera.glb', arm: 'out/assets/arm.glb', manifold: 'node_modules/manifold-3d/manifold.wasm' };
const blocks = Object.entries(data).map(([id, path]) => `<script type="text/plain" id="${id}">${readFileSync(here(path)).toString('base64')}</script>`).join('\n');
const page = readFileSync(here('src/phone.html'), 'utf8').replace('<!-- data -->', () => blocks).replace('/* code */', () => outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
writeFileSync(here('out/phone.html'), page);
console.log(`out/phone.html ${(page.length / 1e6).toFixed(1)} MB`);
