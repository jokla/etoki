/**
 * Spike: all nine styles in one Script, flat and in 3D, through Etoki's own renderer and Presentation.
 *
 *   npm run demo                  # one still per style and Beat
 *   npm run demo -- film          # the video
 *   npm run demo -- html          # the Presentation, with a row of buttons to change style
 *   npm run demo -- repeats       # the same frame twice, in two browsers
 *   npm run demo -- cost          # what a 3D frame costs in each style
 *
 * `--products=original` keeps the CAD file's own look for every product, whatever demo/styles.yaml says.
 */
import { build, type Plugin } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { parse, stringify } from 'yaml';
import { settledTime, type Scene } from '../../src/frame/scene.ts';
import { buildPresentation } from '../../src/presentation/html.ts';
import { openRenderSession } from '../../src/render/browser.ts';
import { presentationFiles, presentationVoice } from '../../src/render/render.ts';
import { loadVoicedProject, localVoice } from '../../src/voice/project.ts';
import { VOICE_SAMPLE_RATE } from '../../src/voice/engine.ts';
import { icon, NAMES } from './icons.ts';
import { LOOKS } from './looks.ts';
import type { Look } from './materials.ts';
import type { Drawn, Products } from './styled.ts';

const here = process.cwd(), repo = resolve(here, '../..'), out = join(repo, 'out/spike/styles/demo'); mkdirSync(out, { recursive: true });
const names = Object.keys(LOOKS); const args = process.argv.slice(2); const [mode = 'stills', ...chosen] = args.filter((a) => !a.startsWith('--'));

// ---- The Script: the same two Beats in every style.
const SAY: Record<string, string> = {
  plain: 'Plain: a colour, a line, and room to breathe.', sketch: 'Sketch: every line is the movement of a hand.', diorama: 'Diorama: small solid objects, all in one light.', overprint: 'Overprint: three inks, never quite in register.', aurora: 'Aurora: glass, in front of coloured light.',
  papercut: 'Papercut: sheets of paper, one above the other.', transit: 'Transit: follow the line, like on a metro map.', watercolour: 'Watercolour: a wash that dried, and then a pen.', blueprint: 'Blueprint: a working drawing, with its hidden edges.',
};
/** Cues spread over the words, from the second on: during the first, the last picture is seen in the new style. */
const cued = (say: string, cues: string[]) => { const [first, ...words] = say.split(' '); const step = Math.max(1, Math.floor(words.length / cues.length)); return `${first} ${words.map((w, i) => (i % step === 0 && i / step < cues.length ? `${cues[i / step]} ${w}` : w)).join(' ')}`; };
const script = {
  etoki: 1, title: 'Nine styles, flat and in 3D', models: { camera: '../models/camera.yaml', 'camera-original': '../models/camera-original.yaml' },
  stage: [
    { id: 'camera', component: '3d/assembly', model: 'camera', area: { x: 0, y: 0, width: 0.64, height: 1 } },
    { id: 'original', component: '3d/assembly', model: 'camera-original', area: { x: 0, y: 0, width: 0.64, height: 1 } },
    ...names.flatMap((name) => [
      { id: `flat-${name}`, component: 'styles/infographic', params: { layout: 'steps', title: LOOKS[name]!.title, items: [{ id: 'light', label: 'Light', icon: 'light', tone: 3 }, { id: 'lens', label: 'Lens', icon: 'lens', tone: 1 }, { id: 'sensor', label: 'Sensor', icon: 'sensor', tone: 2 }, { id: 'photo', label: 'Photo', icon: 'image', tone: 4 }] } },
      { id: `list-${name}`, component: 'styles/infographic', area: { x: 0.62, y: 0.06, width: 0.38, height: 0.9 }, params: { layout: 'list', items: [{ id: 'lens', label: 'Lens', text: 'bends the light', icon: 'lens', tone: 1 }, { id: 'sensor', label: 'Sensor', text: 'counts it', icon: 'sensor', tone: 2 }, { id: 'board', label: 'Board', text: 'sends the photo', icon: 'bolt', tone: 5 }] } },
    ]),
  ],
  chapters: names.map((name, i) => ({ id: name, title: LOOKS[name]!.title, beats: [
    { id: `${name}-flat`, say: cued(SAY[name]!, [`${i > 0 ? `{list-${names[i - 1]} hide} {original hide} ` : ''}{flat-${name}.light appear}`, `{flat-${name}.lens appear}`, `{flat-${name}.sensor appear}`, `{flat-${name}.photo appear}`]), hold: '0.7s' },
    { id: `${name}-solid`, say: `{flat-${name} hide} {camera assemble 0.1s} {camera view front 0.1s} The {camera appear} same camera in 3D: {camera explode 2.2s} {camera view open 2.2s} its {list-${name}.lens appear} lens, its {list-${name}.sensor appear} {camera.sensor highlight} sensor, and {camera.sensor highlight off} its {list-${name}.board appear} board.`, hold: '0.8s' },
    { id: `${name}-original`, say: `${i === 0 ? '{original explode 0.1s} {original view open 0.1s} ' : ''}{camera hide} {original appear} Or with its original look.`, hold: '1s' },
  ] })),
};
// The same product a second time, so that its Model can have a look of its own.
writeFileSync(join(here, 'demo/models/camera-original.yaml'), `# Written by ../../demo.ts: camera.yaml, which ../styles.yaml gives its original look.\n${readFileSync(join(here, 'demo/models/camera.yaml'), 'utf8').replace(/^#.*\n/, '')}`);
const file = join(here, 'demo/scripts/nine-styles.yaml'); writeFileSync(file, `# Written by ../../demo.ts.\n${stringify(script)}`);
// The voice engine looks for its files next to the program.
for (const f of ['voice', 'voice-page.js']) if (!existsSync(join(out, '..', f))) symlinkSync(join(out, '../../../../dist', f), join(out, '..', f));
const { project, voice } = await loadVoicedProject(file, localVoice(console.log));

// ---- The looks: their letters' widths and fonts.
const face = ([family, weight]: [string, number]) => readFileSync(join(here, `node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`)).toString('base64');
const css = (l: Look) => ([[400, l.font.body], [600, l.font.heading]] as const).map(([w, f]) => `@font-face{font-family:etoki-${l.material};font-weight:${w};src:url(data:font/woff2;base64,${face(f)}) format("woff2");}`).join('');
const browser = await chromium.launch(); const letters = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const looks = Object.fromEntries(await Promise.all(names.map(async (name) => { const look = LOOKS[name]!; const page = await browser.newPage(); await page.setContent(`<style>${css(look)}</style>`); const [a, b] = await page.evaluate(async ([family, letters]) => { await Promise.all([400, 600].map((w) => document.fonts.load(`${w} 100px etoki-${family}`))); const c = document.createElement('canvas').getContext('2d')!; return [400, 600].map((w) => { c.font = `${w} 100px etoki-${family}`; return Object.fromEntries(letters.map((l) => [l, c.measureText(l).width / 100])); }); }, [look.material, letters] as const); await page.close(); return [name, { look, widths: { 400: a!, 600: b! }, css: css(look) }]; }))); await browser.close();
const settings = parse(readFileSync(join(here, 'demo/styles.yaml'), 'utf8')) as { products?: Drawn; models?: Record<string, Drawn> }; const asked = args.find((a) => a.startsWith('--products='))?.slice(11) as Drawn | undefined;
const products: Products = { all: asked ?? settings.products ?? 'styled', models: asked === undefined ? settings.models ?? {} : {} };
for (const [where, value] of [['products', products.all], ...Object.entries(products.models)]) if (value !== 'styled' && value !== 'original') throw new Error(`styles.yaml: ${where} is "${value}"; it must be "styled" or "original"`);
for (const model of Object.keys(products.models)) if (!(model in script.models)) throw new Error(`styles.yaml: there is no Model "${model}" (Models: ${Object.keys(script.models).join(', ')})`);
const styles = { looks, products, chapters: Object.fromEntries(names.map((n) => [n, n])), tones: { optics: 1, sensor: 2, board: 5 } };
const scene = { ...project.scene, styles } as Scene;

// ---- Etoki's pages, with this spike's frame function and painter in place of theirs. src/ itself is not touched.
const icons = JSON.stringify(Object.fromEntries((['outline', 'duotone', 'lines'] as const).map((set) => [set, Object.fromEntries(Object.keys(NAMES).map((k) => [k, icon(k, set)]))])));
const swap: Plugin = { name: 'styles', setup(b) {
  b.onResolve({ filter: /frame\/frame\.ts$|^\.\/frame\.ts$/ }, (a) => (a.importer.startsWith(join(repo, 'src')) ? { path: join(here, 'styled.ts') } : undefined));
  b.onResolve({ filter: /picture\/plugins\.ts$/ }, () => ({ path: join(here, 'solid/plugins.ts') }));
  // Today's painter fills its picture with the theme's background. A style's backdrop has to show through: three small changes to plugins/3d, made here only.
  for (const [name, from, to] of [['painter', 'antialias: true }', 'antialias: true, alpha: true }'], ['scene', '  scene.background = background;\n', ''], ['floor', 'gl_FragColor = vec4(colour * (1.0 - near * dark.r) * (1.0 - wide * dark.g), 1.0);', 'gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - pow((1.0 - near * dark.r) * (1.0 - wide * dark.g), 1.0 / 2.2));'], ] as const) b.onLoad({ filter: new RegExp(`plugins/3d/src/draw/${name}\\.ts$`) }, ({ path }) => { let contents = readFileSync(path, 'utf8'); if (!contents.includes(from)) throw new Error(`${name}.ts has changed`); contents = contents.replace(from, to); if (name === 'floor') contents = contents.replace('ground.material.side = BackSide;', 'ground.material.side = BackSide; ground.material.transparent = true; ground.material.depthWrite = false; ground.renderOrder = -1;'); return { contents, loader: 'ts' }; });
  b.onResolve({ filter: /^etoki$/ }, () => ({ path: join(repo, 'src/plugins/api.ts') }));
  b.onLoad({ filter: /styles\/icons\.ts$/ }, () => ({ contents: `const all = ${icons}; export const icon = (name, set) => { const got = all[set][name]; if (got === undefined) throw new Error('no icon ' + name); return got; };`, loader: 'js' }));
} };
const bundle = async (entry: string) => (await build({ entryPoints: [join(repo, entry)], bundle: true, write: false, platform: 'browser', format: 'iife', target: 'es2022', logLevel: 'error', plugins: [swap], nodePaths: [join(repo, 'node_modules')], minify: true })).outputFiles[0]!.text;
const beats = scene.timeline.chapters.flatMap((c) => c.beats); const settled = beats.map((b) => settledTime(b, scene.output.fps));
const session = async (renderer: 'software' | 'gpu' = 'software') => openRenderSession('', project.files, pageScript, { renderer });
const track = voice === undefined ? undefined : { sampleRate: VOICE_SAMPLE_RATE, beats: beats.flatMap((b) => { const s = voice.beats.get(b.id); return s === undefined ? [] : [{ start: b.start, end: b.end, pcm: Buffer.from(s.pcm.buffer, s.pcm.byteOffset, s.pcm.byteLength).toString('base64') }]; }) };
const pageScript = await bundle('src/render/page.ts');
const wanted = names.filter((n) => chosen.length === 0 || chosen.includes(n));

if (mode === 'stills') {
  await Promise.all(wanted.map(async (name) => { const s = await session(); const mine = beats.filter((b) => b.chapterId === name); const at = mine.map((b) => settledTime(b, 30)); const extra = mine[1]!.start + (at[1]! - mine[1]!.start) * 0.42; const to = asked === undefined ? out : join(out, asked); mkdirSync(to, { recursive: true }); const got = await s.stills(scene, [...at, extra], { captions: true }); got.forEach((g, i) => writeFileSync(join(to, `${name}-${['flat', 'solid', 'original', 'moving'][i]}.png`), g.png)); await s.close(); }));
} else if (mode === 'film') {
  // Four at a time: drawing 3D in software uses every core there is.
  const waiting = scene.timeline.chapters.filter((c) => wanted.includes(c.id)); await Promise.all([0, 1, 2, 3].map(async () => { const s = await session(process.env.GPU ? 'gpu' : 'software'); for (let c; (c = waiting.shift()); ) { const r = await s.video(scene, { from: c.beats[0]!.start, to: c.beats.at(-1)!.end, captions: true, ...(track !== undefined ? { voice: track } : {}) }); writeFileSync(join(out, `${c.id}.mp4`), r.bytes); console.log(c.id, `${r.frames} frames, ${(r.renderMs / r.frames).toFixed(0)} ms each`); } await s.close(); }));
  writeFileSync(join(out, 'list.txt'), names.map((n) => `file '${n}.mp4'`).join('\n')); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(out, 'list.txt'), '-c', 'copy', '-movflags', '+faststart', join(out, 'nine-styles.mp4')]);
} else if (mode === 'html') {
  const s = await session(); const speech = voice === undefined ? undefined : await presentationVoice(s, project.timeline, voice); const { images, shown } = await s.pictureStills(scene, settled, ['camera', 'original']); await s.close();
  const light = { ...scene, styles: { ...styles, looks: Object.fromEntries(Object.entries(looks).map(([k, { css: _, ...rest }]: any) => [k, rest])) } } as Scene;
  const html = buildPresentation({ scene: light, pageScript: await bundle('src/presentation/page.ts'), fontFaceCss: Object.values(looks).map((l: any) => l.css).join(''), files: presentationFiles(project), ...(speech !== undefined ? { voice: speech } : {}), stills: { images, beats: Object.fromEntries(beats.map((b, i) => [b.id, shown[i]!])) } });
  writeFileSync(join(out, 'nine-styles.html'), html.replace('</body>', () => `${readFileSync(join(here, 'demo/switch.html'), 'utf8').replace('/*LOOKS*/', JSON.stringify(names.map((n) => [n, LOOKS[n]!.title, LOOKS[n]!.paper, LOOKS[n]!.ink, LOOKS[n]!.tones])))}</body>`)); console.log(`nine-styles.html, ${(html.length / 1e6).toFixed(1)} MB`);
} else if (mode === 'repeats') {
  const { createHash } = await import('node:crypto'); const times = beats.filter((b) => b.id.endsWith('-solid')).map((b) => b.start + 2.1);
  const [a, b] = await Promise.all([times, [...times].reverse()].map(async (t) => { const s = await session(); const r = await s.stills(scene, t, { captions: true }); await s.close(); return r.map((x) => createHash('sha1').update(x.png).digest('hex')); })); b!.reverse();
  console.table(names.map((name, i) => ({ style: name, 'same pixels in another browser, other order': a![i] === b![i] })));
} else if (mode === 'cost') {
  for (const renderer of ['software', 'gpu'] as const) { let s; try { s = await session(renderer); } catch { console.log(`${renderer}: not here`); continue; } const rows = []; for (const name of wanted) { const b = beats.find((x) => x.id === `${name}-solid`)!; await s.video(scene, { from: b.start + 1, to: b.start + 1.1, captions: true }); const r = await s.video(scene, { from: b.start + 2, to: b.start + 2.5, captions: true }); rows.push({ style: name, 'ms a frame': +(r.renderMs / r.frames).toFixed(0) }); } console.log(renderer, s.graphics); console.table(rows); await s.close(); }
}
