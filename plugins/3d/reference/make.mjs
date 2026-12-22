// Draws a reference picture of every material and lighting setup, for the author to judge, and a
// labelled sheet of each. Everything they show is made in code, so they can be drawn again anywhere.
//   npm run reference:3d [-- <folder> [--gpu]]     default folder: out/reference
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { PRODUCT, sampleOf, writeGlb } from './samples.mjs';

const plugin = join(import.meta.dirname, '..');
const args = process.argv.slice(2);
const gpu = args.includes('--gpu');
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'out/reference');

const MATERIALS = ['white-plastic', 'black-plastic', 'brushed-aluminium', 'steel', 'brass', 'copper', 'rubber', 'circuit-board', 'glass', 'lens', 'screen', 'glow'];
const LIGHTS = ['studio', 'soft', 'dark'];
const THEMES = { light: { background: '#ffffff', ink: '#1f2a44' }, dark: { background: '#141a26', ink: '#e8edf6' } };

/** Take Snapshots of a project whose Beats show `stills`: names mapped to a Model and the light on it. */
async function draw(folder, theme, models, stills) {
  const root = mkdtempSync(join(tmpdir(), 'etoki-reference-'));
  try {
    for (const dir of ['assets', 'models', 'scripts']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'etoki.yaml'), JSON.stringify({ etoki: 1, plugins: [plugin], theme: { background: theme.background, ink: theme.ink }, output: { width: 960, height: 640 } }));
    for (const [name, shapes] of Object.entries(models)) {
      writeFileSync(join(root, `assets/${name}.glb`), await writeGlb(shapes));
      // A file's only name holds everything, so Etoki leaves it out of the names.
      const alone = new Set(shapes.map((s) => s.name)).size === 1;
      const parts = Object.fromEntries(shapes.filter((s) => s.material).map((s) => [s.name, { from: [alone ? '*' : s.name], material: s.material }]));
      writeFileSync(join(root, `models/${name}.yaml`), JSON.stringify({ type: '3d/assembly', file: `../assets/${name}.glb`, parts }));
    }
    const script = join(root, 'scripts/reference.yaml');
    const beats = Object.entries(stills).map(([name, { model, light }], i, all) => {
      const before = i > 0 ? `{${all[i - 1][1].model}-on hide 0s} ` : '';
      return { id: name, say: `${before}{${model}-on appear 0s} {${model}-on light ${light} 0s} Look.`, snapshot: true };
    });
    writeFileSync(
      script,
      JSON.stringify({
        etoki: 1,
        title: 'Reference',
        models: Object.fromEntries(Object.keys(models).map((name) => [name, `../models/${name}.yaml`])),
        stage: Object.keys(models).map((name) => ({ id: `${name}-on`, component: '3d/assembly', model: name })),
        chapters: [{ id: 'all', beats }],
      }),
    );
    const cli = join(plugin, '../../dist/etoki.mjs');
    const result = spawnSync(process.execPath, [cli, 'snapshot', script, '--out', join(root, 'out'), ...(gpu ? ['--gpu'] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
    if (result.status !== 0) throw new Error('etoki snapshot failed; see above');
    mkdirSync(join(out, folder), { recursive: true });
    for (const name of Object.keys(stills)) cpSync(join(root, `out/snapshots/${name}.png`), join(out, folder, `${name}.png`));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** One picture of many, each with its label. */
async function sheet(file, columns, tiles) {
  const cells = tiles.map(({ picture, label, theme }) => `<figure style="background:${theme.background};color:${theme.ink}"><img src="data:image/png;base64,${readFileSync(join(out, picture)).toString('base64')}"><figcaption>${label}</figcaption></figure>`);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: columns * 580 + 20, height: 100 } });
    await page.setContent(`<!doctype html><style>
      body { margin: 0; padding: 10px; background: #c9ced8; display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 10px; font: 600 24px system-ui, sans-serif }
      figure { margin: 0; overflow: hidden } img { display: block; width: 100%; aspect-ratio: 960 / 540; object-fit: cover; object-position: top } figcaption { padding: 4px 18px 16px }
    </style>${cells.join('')}`);
    await page.screenshot({ path: join(out, file), fullPage: true });
  } finally {
    await browser.close();
  }
}

const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const materials = MATERIALS.filter((m) => only === undefined || only.includes(m));
const samples = Object.fromEntries(materials.map((m) => [m, sampleOf(m).map((s) => (s.name === 'sample' ? { ...s, material: m } : s))]));
const studio = Object.fromEntries(materials.map((m) => [m, { model: m, light: 'studio' }]));
if (materials.length > 0) {
  await draw('materials', THEMES.light, samples, studio);
  await sheet('materials.png', 3, materials.map((m) => ({ picture: `materials/${m}.png`, label: m, theme: THEMES.light })));
}
const lights = LIGHTS.filter((l) => only === undefined || only.includes(l));
if (lights.length > 0) {
  for (const [name, theme] of Object.entries(THEMES)) await draw(`lights-on-${name}`, theme, { product: PRODUCT }, Object.fromEntries(lights.map((l) => [l, { model: 'product', light: l }])));
  await sheet('lights.png', lights.length, Object.entries(THEMES).flatMap(([name, theme]) => lights.map((l) => ({ picture: `lights-on-${name}/${l}.png`, label: `${l}, on a ${name} background`, theme }))));
}
console.log(`Wrote ${out}`);
