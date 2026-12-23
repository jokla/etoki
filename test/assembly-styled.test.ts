/** How the project's Style reaches an Assembly, without a browser: the picture's state as plain data. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { layersOf } from '../plugins/3d/src/draw/styled.ts';
import type { Styling } from '../plugins/3d/src/drawing.ts';
import { assemblyProject } from './support/assembly.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-styled-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

/** A project whose theme says `theme`, with more lines in its Model and a style file. */
function project(theme: string, model = '', styleFile?: string): string {
  const script = assemblyProject(join(work, String(made++)), { model, theme });
  const root = join(dirname(script), '..');
  if (styleFile !== undefined) {
    mkdirSync(join(root, 'styles'));
    writeFileSync(join(root, 'styles/brand.yaml'), styleFile);
  }
  return script;
}
const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
async function picture(...args: Parameters<typeof project>) {
  const { project: loaded } = await load(project(...args));
  const layer = layerRenderer(loaded.scene)(0).find((l): l is PictureLayer => l.kind === 'picture')!;
  return layer as PictureLayer & { data: { styling?: Styling; bare?: boolean } };
}
const problems = (script: string) => load(script).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

const PARTS = (more: string) => `parts:\n  left: { from: [left]${more} }\n  middle: { from: [middle] }\n  right: { from: [right] }\n`;

describe('an Assembly', () => {
  it('keeps its own look without a Style', async () => {
    const { data } = await picture('{}');
    expect(data.styling).toBeUndefined();
    expect(data.bare).toBeFalsy();
  });

  it.each(STYLE_NAMES)('is drawn in the Style %s, its Parts in the tones in turn', async (style) => {
    const { data } = await picture(`{ style: ${style} }`);
    const { colours, drawing } = data.styling!;
    expect(Object.keys(colours)).toEqual(['left', 'middle', 'right']);
    expect(new Set(Object.values(colours).map(([, own]) => own)).size).toBe(3);
    for (const colour of Object.values(colours).flat()) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    expect(JSON.stringify(drawing)).not.toContain('null');
  });

  it('gives the Parts without a tone a quiet colour as soon as one has a tone', async () => {
    const { data } = await picture('{ style: papercut }', PARTS(', tone: 2'));
    const { left, middle, right } = data.styling!.colours;
    expect(middle).toEqual(right);
    expect(left).not.toEqual(middle);
  });

  it('keeps the CAD file’s look for the whole project, or for one Model against it', async () => {
    const original = await picture('{ style: papercut, products: original }');
    expect(original.data.styling).toBeUndefined();
    // What is behind it is the Style's paper, so it brings no background of its own.
    expect(original.data.bare).toBe(true);
    expect((await picture('{ style: papercut }', 'look: original\n')).data.styling).toBeUndefined();
    expect((await picture('{ style: papercut, products: original }', 'look: styled\n')).data.styling).toBeDefined();
  });

  it('has no floor shadow in Sketch, a light grey one in Overprint, and clear edges in Diorama and Papercut', async () => {
    const drawing = async (style: string) => (await picture(`{ style: ${style} }`)).data.styling!.drawing;
    expect((await drawing('sketch')).floor.share).toBe(0);
    expect((await drawing('overprint')).floor).toMatchObject({ plain: true });
    expect((await drawing('overprint')).floor.share).toBeLessThan(0.2);
    for (const style of ['diorama', 'papercut']) expect((await drawing(style)).line[1]).toBeGreaterThanOrEqual(3);
  });

  it('follows the block of a style file, and keeps the rest', async () => {
    const { data } = await picture('{ style: styles/brand.yaml }', '', 'extends: diorama\n3d: { line: [2, 1], floor: { share: 0 } }\n');
    expect(data.styling!.drawing).toMatchObject({ line: [2, 1], steps: 3, floor: { share: 0, colour: '#5b5890' } });
  });

  it.each([
    ['{ style: styles/brand.yaml }', '', 'extends: plain\n3d: { fill: 3 }\n', /styles\/brand\.yaml: 3d\.fill: expected 0 to 1/],
    ['{ style: plain }', 'look: shiny\n', undefined, /look: /],
    ['{ style: plain }', PARTS(', tone: 9'), undefined, /tone/],
  ])('reports a mistake: %s %s', async (theme, model, file, message) => {
    expect(await problems(project(theme, model, file))).toContainEqual(expect.stringMatching(message));
  });
});

describe('the drawings a picture is put together from', () => {
  it('are one when all is there, and one more for each amount that is not', () => {
    expect(layersOf([1, 1, 0.999])).toHaveLength(1);
    expect(layersOf([1, 0.45, 0.45, 0]).map(({ share }) => share)).toEqual([1, 0.45]);
    expect(layersOf([0, 0.001])).toEqual([]);
  });

  it('are never more than four, however many Parts fade at once', () => {
    const layers = layersOf(Array.from({ length: 12 }, (_, i) => (i + 1) / 12));
    expect(layers.length).toBeLessThanOrEqual(4);
    expect(layers[0]!.share).toBe(1);
    layers.slice(1).forEach(({ share }, i) => expect(share).toBeLessThan(layers[i]!.share));
    // The faintest Part is still in one.
    expect(layers.at(-1)!.least).toBeLessThan(1 / 12);
  });
});
