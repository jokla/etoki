// Shows the Assembly in a small explainer of its own, made by the built Etoki, for check.mjs and sheet.mjs. The projects are in out/logo.
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
const at = (path) => new URL(`../../${path}`, import.meta.url).pathname;

/** The Cues that open the logo as its page does, for the first word of a Beat. The showcase, examples/what-is-etoki, has the same, with more for its size. */
export const OPEN = '{logo play open} {logo view open 1s +0.3s} {logo view word 1.1s +1.6s}';

/** Runs `how` (render or snapshot) on a Script with these Beats, each [id, say, hold], and returns the folder of what came out. */
export async function make(name, how, { style, beats, size: [width, height], fps = 30, extra }) {
  const root = at(`out/logo/${name}`);
  rmSync(root, { recursive: true, force: true });
  for (const dir of ['models', 'scripts', 'styles']) mkdirSync(`${root}/${dir}`, { recursive: true });
  for (const file of ['sensui.glb', 'sensui.yaml']) cpSync(at(`logo/${file}`), `${root}/models/${file}`);
  cpSync(at('logo/style.yaml'), `${root}/styles/sensui.yaml`);
  if (extra !== undefined) writeFileSync(`${root}/styles/extra.yaml`, extra);
  writeFileSync(`${root}/etoki.yaml`, `etoki: 1\nplugins: [${JSON.stringify(at('plugins/3d'))}]\ntheme: { style: ${style} }\noutput: { width: ${width}, height: ${height}, fps: ${fps} }\n`);
  writeFileSync(`${root}/scripts/logo.yaml`, `etoki: 1
title: Sensui
models: { logo: ../models/sensui.yaml }
stage: [{ id: logo, component: 3d/assembly, model: logo, visible: true }]
chapters:
  - id: only
    beats:
${beats.map(([id, say, hold]) => `      - { id: ${id}, say: ${JSON.stringify(say)}, hold: ${hold}s, snapshot: true }\n`).join('')}`);
  await promisify(execFile)(process.execPath, [at('dist/etoki.mjs'), how, `${root}/scripts/logo.yaml`, '--out', `${root}/out`]);
  return `${root}/out`;
}

/** A page with nothing in it. */
export async function blank() {
  const browser = await chromium.launch();
  return { browser, page: await browser.newPage() };
}
