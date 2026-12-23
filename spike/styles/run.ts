/**
 * Spike: eight styles made of materials, on the same Scripts.
 *
 *   cd spike/styles && npm install && npm start      # stills and contact sheets
 *   npm start -- film papercut                        # one style as a video
 *   npm start -- moments                              # how each style moves
 *   npm start -- check                                # readable, and tones apart for every eye
 *   npm start -- speed                                # what a frame costs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { parse } from 'yaml';
import type { ComponentRegistry } from '../../src/components/component.ts';
import { coreComponents } from '../../src/components/core.ts';
import { graph as coreGraph } from '../../src/components/graph.ts';
import { frameRenderer } from '../../src/frame/frame.ts';
import { settledTime, type Scene } from '../../src/frame/scene.ts';
import { sceneComponents } from '../../src/plugins/plugin.ts';
import { loadProject } from '../../src/project/load.ts';
import { OutputSchema } from '../../src/project/settings.ts';
import { ScriptSchema } from '../../src/script/schema.ts';
import { compileTimeline } from '../../src/timing/compile.ts';
import { current, dressed, graph, infographic, startFrame, writeRaw } from './figures.ts';
import { LOOKS } from './looks.ts';
import { MATERIALS, type Look } from './materials.ts';
import { apart, contrast, lit, overprint, seedOf, spread } from './maths.ts';

const here = process.cwd(); const repo = resolve(here, '../..'); const out = join(repo, 'out/spike/styles'); mkdirSync(out, { recursive: true });
const face = ([family, weight]: [string, number]) => readFileSync(join(here, `node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`)).toString('base64');
const fontCss = (l: Look) => ([[400, l.font.body], [600, l.font.heading]] as const).map(([w, f]) => `@font-face{font-family:etoki-style;font-weight:${w};src:url(data:font/woff2;base64,${face(f)}) format("woff2");}`).join('');

// An existing Plugin that draws with the core graph gets the new one, as it would if it were in src/.
const core = { ...coreGraph }; Object.assign(graph, { elements: (i: any) => core.elements!({ ...i, params: strip(i.params) }) });
const strip = (p: any) => ({ ...p, ...(p.nodes !== undefined ? { nodes: p.nodes.map(({ icon: _i, tone: _t, ...d }: any) => d) } : {}) });

const own: ComponentRegistry = new Map<string, any>([...coreComponents, ['graph', graph], ['infographic', infographic]]);
const scene = (file: string): Scene => { const script = ScriptSchema.parse(parse(readFileSync(join(here, file), 'utf8'))); return { output: OutputSchema.parse({}), theme: {} as Scene['theme'], timeline: compileTimeline(script), stage: script.stage, models: {} }; };
const scenes = { phone: scene('phone-camera.yaml'), release: scene('ticket-flow.yaml'), example: loadProject(join(repo, 'examples/frame-scheduling/scripts/frame-scheduling.yaml')).scene };
Object.assign(coreGraph, { draw: graph.draw }); // after loading, which draws once to check
const stops = (s: Scene) => s.timeline.chapters.flatMap((c) => c.beats).map((b) => ({ id: b.id, start: b.start, time: settledTime(b, s.output.fps) }));

const browser = await chromium.launch({ args: ['--disable-gpu'] });
const letters = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
async function widths(look: Look) {
  const page = await browser.newPage(); await page.setContent(`<style>${fontCss(look)}</style>`);
  const got = await page.evaluate(async (letters) => { await Promise.all([document.fonts.load('400 100px etoki-style'), document.fonts.load('600 100px etoki-style')]); const c = document.createElement('canvas').getContext('2d')!; return [400, 600].map((w) => { c.font = `${w} 100px etoki-style`; return Object.fromEntries(letters.map((l) => [l, c.measureText(l).width / 100])); }); }, letters);
  await page.close(); return { 400: got[0]!, 600: got[1]! };
}
function drawer(s: Scene, look: Look, w: typeof current.widths) {
  const base = s === scenes.example ? sceneComponents(s.plugins) : own; const registry: ComponentRegistry = new Map([...base].map(([type, c]) => [type, dressed(c)]));
  const surface = lit(look.paper, look.material === 'aurora' || look.material === 'blueprint' ? 0.09 : look.paper === '#ffffff' ? -0.05 : 0.035);
  const frame = frameRenderer({ ...s, theme: { background: look.paper, ink: look.ink, surface: surface, accent: look.accent, warning: '#d1452c', caption: look.ink, font: 'etoki-style' } }, registry);
  look.surface = surface; const css = fontCss(look); const { width, height } = s.output; const backdrop = MATERIALS[look.material]!.backdrop(look, width, height);
  return (time: number, fonts = true) => {
    current.look = look; current.widths = w; startFrame();
    // Captions: what has been said is in full ink, what comes is still faint. No line of accent colour left over.
    return writeRaw(frame(time, { fontFaceCss: fonts ? css : '' })).replace(/(<rect width="\d+" height="\d+" fill="[^"]*"\/>)/, `$1${backdrop}`)
      .replace(/(data-etoki-role="caption-band".*?<text [^>]*?)fill="[^"]*"/, `$1fill="${look.ink}" fill-opacity=".42"`).replace(/data-etoki-role="spoken-word" fill="[^"]*"/g, `data-etoki-role="spoken-word" fill="${look.ink}" fill-opacity="1"`)
      .replace(/<text (x="([\d.-]+)" y="([\d.-]+)"[^>]*>)(.*?)<\/text>/g, (all, head, x, y, body) => { const most = MATERIALS[look.material]!.askew; if (most === undefined) return all; const words = body.replace(/<[^>]*>/g, ''); return `<text transform="rotate(${((seedOf(words) % 1000) / 500 - 1) * most * Math.min(1, 9 / Math.max(1, words.length))} ${x} ${y})" ${head}${body}</text>`; })
      .replace(/<\/svg>(?=<g data-etoki-role="caption-band")/, `</svg>${MATERIALS[look.material]!.over?.(look, width, height) ?? ''}`);
  };
}
const [mode, ...chosen] = process.argv.slice(2);
const looks = { ...LOOKS }; if (existsSync('brand.yaml')) { const { extends: base, ...mine } = parse(readFileSync('brand.yaml', 'utf8')); const brand: Look = { ...LOOKS[base]!, ...mine }; looks.brand = brand;
  // Inks are enough: the other tones are what they make when printed over each other.
  if (mine.inks !== undefined && mine.tones === undefined) { const [a, b, c] = mine.inks; brand.tones = [a, b, c, overprint(a, b), overprint(b, c)]; } }
const names = (chosen.length > 0 ? chosen : Object.keys(looks).filter((k) => k !== 'brand' || mode === 'check' || mode === 'speed'));
const measured = Object.fromEntries(await Promise.all(names.map(async (k) => [k, await widths(looks[k]!)])));

if (mode === 'film') {
  for (const name of names) {
    const s = scenes.phone, draw = drawer(s, looks[name]!, measured[name]!); const end = s.timeline.chapters.at(-1)!.beats.at(-1)!.end; const fps = 30; const total = Math.floor(end * fps); const dir = join(out, `film-${name}`); mkdirSync(dir, { recursive: true });
    // Four pages at once; frames do not depend on each other.
    await Promise.all([0, 1, 2, 3].map(async (k) => { const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); await page.setContent(`<style>body{margin:0}svg{display:block}${fontCss(looks[name]!)}</style><div id="f"></div>`); await page.evaluate(() => Promise.all([document.fonts.load('400 40px etoki-style'), document.fonts.load('600 40px etoki-style')])); for (let i = k; i < total; i += 4) { const svg = draw(i / fps, false); await page.evaluate((v) => { document.getElementById('f')!.innerHTML = v; }, svg); await page.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 }); } await page.close(); }));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, '%04d.jpg'), '-pix_fmt', 'yuv420p', '-crf', '20', join(out, `${name}.mp4`)]); rmSync(dir, { recursive: true }); console.log(`${name}.mp4, Beats at ${stops(s).map((b) => b.start.toFixed(1)).join(' ')}`);
  }
} else if (mode === 'check') {
  // Is everything readable, and can people who see fewer colours still tell the tones apart?
  const emblem = (l: Look, key: string, i: number) => ['camera', 'gimbal', 'router'].map((icon) => MATERIALS[l.material]!.emblem(l, { cx: 200, cy: 200, s: 200, icon, tone: 2, hi: 0, t: 0.2, key, i })).join('').replace(/m[0-9a-z]{5,8}(?=[\w]*["')])/g, 'id');
  console.table(names.map((name) => { const l = looks[name]!; return { style: name, 'same picture everywhere': emblem(l, 'one.camera', 0) === emblem(l, 'other.cam', 4), 'ink on paper': +contrast(l.ink, l.paper).toFixed(1), 'tones apart, any eyes': +apart(l.tones).toFixed(3), verdict: apart(l.tones) >= 0.05 ? 'ok' : `too close, try: ${spread(l.tones, l.paper).join(' ')}` }; }));
} else if (mode === 'moments') {
  // The same Beat at several moments, to see how each style moves.
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); const files: string[] = [];
  for (const name of names) { const draw = drawer(scenes.phone, looks[name]!, measured[name]!); const beat = stops(scenes.phone)[1]!; for (const [i, k] of [0.12, 0.34, 0.45, 0.62].entries()) { await page.setContent(`<style>body{margin:0}svg{display:block}</style>${draw(beat.start + k * (beat.time - beat.start))}`); await page.evaluate(() => document.fonts.ready); const f = `v2-moment-${name}-${i}.png`; await page.screenshot({ path: join(out, f) }); files.push(f); } }
  await page.setViewportSize({ width: 1960, height: 400 }); await page.setContent(`<style>body{margin:12px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px}img{width:100%;display:block;border-radius:8px}</style>${files.map((f) => `<img src="data:image/png;base64,${readFileSync(join(out, f)).toString('base64')}">`).join('')}`); await page.screenshot({ path: join(out, 'v2-sheet-moments.jpg'), fullPage: true, type: 'jpeg', quality: 88 });
} else if (mode === 'speed') {
  const page = await browser.newPage(); const rows = [];
  for (const name of names) {
    const draw = drawer(scenes.phone, looks[name]!, measured[name]!); const beat = stops(scenes.phone)[1]!; const t0 = performance.now(); let svg = ''; for (let i = 0; i < 60; i++) svg = draw(beat.time - i / 30); const make = (performance.now() - t0) / 60;
    const frames = Array.from({ length: 24 }, (_, i) => draw(beat.start + 1 + i * 0.22));
    const paint = await page.evaluate(async (frames) => { const canvas = new OffscreenCanvas(1920, 1080), ctx = canvas.getContext('2d')!; const times = []; for (const svg of frames) { const t = performance.now(); const img = new Image(); img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); await img.decode(); ctx.drawImage(img, 0, 0); ctx.getImageData(0, 0, 1, 1); times.push(performance.now() - t); } return times.sort((a, b) => a - b)[12]!; }, frames);
    rows.push({ style: name, 'make ms': +make.toFixed(1), 'paint ms': +paint.toFixed(0), 'svg KB': Math.round(draw(beat.time, false).length / 1024), repeats: draw(beat.time) === draw(beat.time) });
  }
  console.table(rows);
} else {
  await Promise.all(names.map(async (name) => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    for (const [label, s] of Object.entries(scenes)) { const draw = drawer(s, looks[name]!, measured[name]!); for (const stop of stops(s)) { await page.setContent(`<style>body{margin:0}svg{display:block}</style>${draw(stop.time)}`); await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: join(out, `v2-${label}-${stop.id}-${name}.png`) }); } }
    await page.close();
  }));
  const sheet = async (file: string, cells: string[][], columns: number) => { const p = await browser.newPage({ viewport: { width: columns * 960 + 40, height: 400 } }); await p.setContent(`<style>body{margin:16px;display:grid;grid-template-columns:repeat(${columns},1fr);gap:16px;background:#fff}img{width:100%;display:block;border-radius:10px}</style>${cells.flat().map((c) => `<img src="data:image/png;base64,${readFileSync(join(out, c)).toString('base64')}">`).join('')}`); await p.screenshot({ path: join(out, file), fullPage: true, type: 'jpeg', quality: 88 }); await p.close(); };
  for (const [k, beat] of [['phone', 'steps-beat'], ['phone', 'flow-beat'], ['phone', 'numbers-beat'], ['phone', 'versus-beat'], ['release', 'cards-beat'], ['release', 'flow-beat'], ['example', 'output'], ['example', 'idle-frame'], ['example', 'total']] as const) await sheet(`v2-sheet-${k}-${beat}.jpg`, names.map((name) => [`v2-${k}-${beat}-${name}.png`]), 2);
  const show = (style: string, ...stills: string[]) => stills.map((x) => `v2-${x}-${style}.png`);
  if (chosen.length === 0) {
    await sheet('report-all.jpg', [show('diorama', 'phone-flow-beat'), show('overprint', 'phone-numbers-beat'), show('aurora', 'release-cards-beat'), show('papercut', 'phone-steps-beat'), show('transit', 'phone-flow-beat'), show('watercolour', 'phone-steps-beat'), show('sketch', 'release-cards-beat'), show('blueprint', 'phone-flow-beat')], 2);
    await sheet('report-series.jpg', ['papercut', 'diorama'].map((x) => show(x, 'phone-flow-beat', 'phone-numbers-beat', 'release-flow-beat', 'release-cards-beat')), 4);
  }
}
await browser.close();
