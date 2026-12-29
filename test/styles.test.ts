/** Styles through the frame function: what a project's `theme.style` makes of the same Script, and what is said about a wrong one. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { captionBand } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { projectFontFaceCss } from '../src/render/fonts.ts';
import { apart, contrast } from '../src/styles/colour.ts';
import { lettersOf } from '../src/styles/font.ts';
import { SHIPPED_STYLES } from '../src/styles/looks.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { hardToRead } from '../src/styles/load.ts';
import { boxOf, frames, problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-styles-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

const SCRIPT = `etoki: 1
title: Styles
stage:
  - id: flow
    component: graph
    params:
      nodes:
        - { id: camera, label: Camera, icon: camera }
        - { id: detector, label: Detector, note: 30 times a second, icon: target, tone: 4 }
        - { id: store, label: Store, icon: database }
      connections:
        - { from: camera, to: detector, label: frames }
        - { from: detector, to: store }
chapters:
  - id: one
    beats:
      - id: all
        say: "A {camera appear} camera {camera-detector appear} {camera-detector flow} feeds the {detector appear} {detector highlight} detector, and it {detector-store appear} fills the {store appear} store."
        hold: 2s
`;

/** Write a project in a Style. `theme` is what the settings say; `files` are more files. */
const write = (theme: string, files: Record<string, string | Uint8Array> = {}, script = SCRIPT) => writeProject(join(work, `p${counter++}`), { script, settings: theme === '' ? '' : `theme: ${theme}`, files });
const open = (theme: string, files?: Record<string, string | Uint8Array>, script?: string) => loadProject(write(theme, files, script));
const own = (yaml: string, files: Record<string, string | Uint8Array> = {}) => write('{ style: styles/brand.yaml }', { 'styles/brand.yaml': yaml, ...files });

describe.each(STYLE_NAMES)('the Style %s', (name) => {
  const project = open(`{ style: ${name} }`);
  const { timeline, scene } = project;

  it('draws every moment the same again, whatever was drawn before it', () => {
    const times = [0, 0.4, 1.1, 2.3, timeline.duration - 0.1];
    const [a, b] = [frameRenderer(scene, project.components), frameRenderer(loadProject(project.scriptPath).scene, project.components)];
    const forward = times.map((t) => a(t));
    const backward = [...times].reverse().map((t) => b(t)).reverse();
    expect(backward).toEqual(forward);
    expect(forward.join('')).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('keeps every node and label above the captions and inside the frame', () => {
    const doc = frames(project)(timeline.duration - 0.1);
    for (const id of ['camera', 'detector', 'store']) {
      const [x, y, width, height] = boxOf(doc, `flow.${id}`);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(scene.output.width);
      expect(y + height).toBeLessThanOrEqual(captionBand(scene.output).y);
    }
  });

  it('has tones that a colour-blind viewer can tell apart, and ink that can be read', () => {
    const { look } = SHIPPED_STYLES[name];
    expect(hardToRead(look)).toEqual([]);
    expect(apart(look.tones)).toBeGreaterThanOrEqual(0.05);
    expect(contrast(look.ink, look.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(look.caption, look.paper)).toBeGreaterThanOrEqual(4.5);
    expect(project.advice).toEqual([]);
  });

  it('travels with both of its fonts, under a name of its own', () => {
    const css = projectFontFaceCss(project);
    expect(scene.theme.font).toBe(`etoki-${name}`);
    expect(css.match(/@font-face/g)).toHaveLength(2);
    expect(css).toContain(`etoki-${name}`);
  });
});

it('gives each Style a picture of its own', () => {
  const pictures = STYLE_NAMES.map((name) => {
    const { scene, components, timeline } = open(`{ style: ${name} }`);
    return frameRenderer(scene, components)(timeline.duration - 0.1);
  });
  expect(new Set(pictures).size).toBe(STYLE_NAMES.length);
});

describe('a project without a Style', () => {
  it('has nothing of one in its Scene', () => {
    const plain = open('', {}, SCRIPT.replace(/, icon: \w+/g, '').replace(', tone: 4', ''));
    expect(plain.scene).not.toHaveProperty('style');
    expect(plain.scene).not.toHaveProperty('icons');
    expect(plain.scene.theme.font).toBe('Inter');
  });

  it('still draws icons and tones', () => {
    const { scene, components, timeline } = open('');
    expect(Object.keys(scene.icons!).sort()).toEqual(['camera', 'database', 'target']);
    expect(frameRenderer(scene, components)(timeline.duration - 0.1)).toContain('<path');
  });
});

describe('what etoki.yaml says itself', () => {
  it('comes before the Style', () => {
    const { scene } = open('{ style: papercut, accent: "#0b5cad", background: "#ffffff" }');
    expect(scene.style!.look).toMatchObject({ base: 'papercut', accent: '#0b5cad', paper: '#ffffff', ink: SHIPPED_STYLES.papercut.look.ink });
    expect(scene.theme).toMatchObject({ accent: '#0b5cad', background: '#ffffff' });
  });

  it.each([
    ['{ style: papercutt }', /theme\.style: there is no Style "papercutt"; did you mean "papercut"\?/],
    ['{ style: qqqqqqqq }', /there is no Style "qqqqqqqq"; choose one of plain, sketch, .*, or name a style file of your own/],
    ['{ style: styles/none.yaml }', /style file "styles\/none\.yaml" not found/],
    ['{ products: original }', /theme\.products: it says how a Style draws products, so give theme a "style" too/],
    ['{ style: plain, products: shiny }', /theme\.products: must be "styled" .* or "original"/],
  ])('%s is a problem with a way out', (theme, message) => {
    expect(problemsOf(write(theme))).toContainEqual(expect.stringMatching(message));
  });
});

describe('a style file of the project', () => {
  it('changes only what it says', () => {
    const { scene, style } = loadProject(own('extends: overprint\ninks: ["#ff7a45", "#2f9fc4", "#f7c948"]\npaper: "#FFF"\n'));
    const { look } = scene.style!;
    expect(look).toMatchObject({ base: 'overprint', paper: '#ffffff', ink: SHIPPED_STYLES.overprint.look.ink, inks: ['#ff7a45', '#2f9fc4', '#f7c948'] });
    // Each ink alone, and two of them one over the other.
    expect(look.tones).toHaveLength(5);
    expect(look.tones).not.toEqual(SHIPPED_STYLES.overprint.look.tones);
    expect(style!.files.map((file) => file.split('/').at(-1))).toEqual(['brand.yaml']);
  });

  it('takes fonts from a file, or from another Style', () => {
    const font = readFileSync(join(import.meta.dirname, '../dist/styles/fonts/inter-700.woff2'));
    const { style } = loadProject(own('extends: plain\nfonts: { heading: brand.woff2, body: transit }\n', { 'styles/brand.woff2': font }));
    expect(style!.fonts.heading).toMatch(/styles\/brand\.woff2$/);
    expect(style!.fonts.body).not.toBe(style!.fonts.heading);
    expect(style!.files).toHaveLength(2);
  });

  it('is advised, not refused, when its colours are hard to tell apart or to read', () => {
    const { advice } = loadProject(own('extends: plain\nink: "#888888"\ntones: ["#c04040", "#c14141", "#2457d6", "#e0a800", "#222222"]\n'));
    expect(advice).toContainEqual(expect.stringMatching(/^styles\/brand\.yaml: ink #888888 is hard to read on paper/));
    const tones = advice.find((line) => line.includes('look alike'))!;
    expect(tones).toMatch(/tones 1 and 2 look alike .* tones: \[/);
    // What it proposes can be told apart.
    expect(apart(tones.match(/#[0-9a-f]{6}/g)!.slice(-5))).toBeGreaterThanOrEqual(0.05);
  });

  it.each([
    ['paper: "#fff"\n', /styles\/brand\.yaml: extends: name the Style it starts from: plain, sketch/],
    ['extends: plain\npapper: "#fff"\n', /papper: a style file has no such field; did you mean "paper"\?/],
    ['extends: plain\npaper: white\n', /paper: expected a hex colour such as/],
    ['extends: plain\ntones: ["#ffffff"]\n', /tones: give 5 colours/],
    ['extends: plain\ninks: ["#ff0000", "#00ff00", "#0000ff"]\n', /inks: plain does not mix its tones from inks; give "tones" instead/],
    ['extends: overprint\ntones: ["#111111", "#222222", "#333333", "#444444", "#555555"]\n', /tones: overprint mixes its tones from three inks; give "inks" instead/],
    ['extends: plain\nfonts: { body: gone.woff2 }\n', /fonts\.body: font file "gone\.woff2" not found/],
    ['extends: plain\nfonts: { body: Arial }\n', /fonts\.body: "Arial" is neither a font file .* nor a Style/],
    ['extends: plain\n3d: { fill: 1 }\n', /3d: a style file has no such field/],
    ['extends: [\n', /styles\/brand\.yaml: YAML syntax/],
  ])('%j is a problem with a way out', (yaml, message) => {
    expect(problemsOf(own(yaml))).toContainEqual(expect.stringMatching(message));
  });

  it('says so when a font cannot be read', () => {
    expect(problemsOf(own('extends: plain\nfonts: { body: bad.woff2 }\n', { 'styles/bad.woff2': 'not a font' }))).toEqual([expect.stringMatching(/^styles\/bad\.woff2: cannot read this font/)]);
  });
});

it('measures letters as the font file has them', () => {
  const letters = lettersOf(readFileSync(join(import.meta.dirname, '../dist/styles/fonts/inter-400.woff2')), 'iW漢');
  expect(letters['W']!).toBeGreaterThan(3 * letters['i']!);
  expect(letters['W']!).toBeGreaterThan(0.8);
  expect(letters['W']!).toBeLessThan(1.1);
});

it('exports a Snapshot with icons to Excalidraw as plain lines that can be edited', () => {
  const { scene, components, timeline } = open('{ style: watercolour }');
  const { elements } = JSON.parse(excalidrawSnapshot(scene, timeline.duration - 0.1, components)) as { elements: { type: string; strokeColor: string; text?: string }[] };
  expect(elements.filter(({ type }) => type === 'line').length).toBeGreaterThan(5);
  expect(elements.filter(({ type }) => type === 'text').map(({ text }) => text)).toEqual(expect.arrayContaining(['Camera', 'Detector', 'Store']));
  expect(elements.length).toBeLessThan(120);
});
