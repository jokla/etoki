/** The Part sheet's list without a browser (seam A): what is numbered, how big it is, how many triangles. */
import { describe, expect, it } from 'vitest';
import { AssemblyModel, type AssemblyFile } from '../plugins/3d/src/model.ts';
import { readGlb, readShapes } from '../plugins/3d/src/prepare/shapes.ts';
import { sheetEntries, sheetText } from '../plugins/3d/src/sheet/entries.ts';
import { layoutSheet, numbers } from '../plugins/3d/src/sheet/layout.ts';
import { countTriangles } from '../plugins/3d/src/prepare/triangles.ts';
import { boxGlb, type BoxNode } from './support/glb.ts';

const box = (name: string, at: number, size = 1, children?: BoxNode[]): BoxNode => ({ name, box: [[at, 0, 0], [at + size, 2 * size, 3 * size]], colour: [1, 1, 1], ...(children ? { children } : {}) });

const open = async (nodes: BoxNode[], model: Record<string, unknown> = {}) => {
  const shapes = await readShapes(await readGlb(boxGlb(nodes), 'x.glb'), 'x.glb');
  const file = AssemblyModel.parse({ file: 'x.glb', ...model }) as AssemblyFile;
  return { shapes, file };
};

describe('the Part sheet entries', () => {
  it('numbers Parts first, then the unclaimed shapes, in the file order, each with size and triangles', async () => {
    const { shapes, file } = await open([box('Motor', 0, 1), box('Case', 2, 2), box('Lid', 5, 1)], { parts: { drive: { from: ['Motor'], label: 'Drive unit' } } });
    const entries = sheetEntries(shapes, file);
    expect(entries.map(({ number, name, kind }) => [number, name, kind])).toEqual([
      [1, 'drive', 'part'],
      [2, 'case', 'unclaimed'],
      [3, 'lid', 'unclaimed'],
    ]);
    expect(entries[0]!.label).toBe('Drive unit');
    expect(entries[1]!.size).toEqual([2, 4, 6]);
    expect(entries[1]!.triangles).toBe(12);
    expect(countTriangles(shapes)).toBe(36);
  });

  it('lists a Part that is left out with keep: none, and says so', async () => {
    const { shapes, file } = await open([box('Motor', 0), box('Crate', 2)], { parts: { crate: { from: ['Crate'], keep: 'none' } } });
    const entries = sheetEntries(shapes, file);
    expect(entries.map((e) => [e.name, e.leftOut])).toEqual([['crate', true], ['motor', false]]);
    expect(sheetText(entries, 'm')).toMatch(/crate.*left out/);
  });

  it('splits one big group into its inner names so that something can be told apart', async () => {
    const { shapes, file } = await open([box('Body', 0, 1, [box('Door', 0), box('Wheel A', 2), box('Wheel B', 4)])]);
    const names = sheetEntries(shapes, file).map((e) => e.name);
    expect(names).toEqual(['Body', 'Body/Door', 'Body/Wheel A', 'Body/Wheel B']);
  });

  it('writes the list with the same numbers, sizes in the file units and the shapes inside each entry', async () => {
    const { shapes, file } = await open([box('Frame', 0, 1, [box('Rail', 0), box('Pin', 2)]), box('Cover', 4)], { parts: { frame: { from: ['Frame'] } } });
    const text = sheetText(sheetEntries(shapes, file), 'm');
    expect(text).toMatch(/\| 1 \| frame \|.*\| 3 × 2 × 3 m \| 36 \|/);
    expect(text).toMatch(/\| 2 \| cover \|/);
    expect(text).toContain('Frame/Rail');
    expect(text).toContain('Frame/Pin');
  });

  it('draws a tile for every entry under its number, even for one that is small or hidden inside another', async () => {
    const { shapes, file } = await open([box('Case', 0, 10), { name: 'Chip', box: [[2, 2, 2], [2.1, 2.1, 2.1]], colour: [1, 1, 1] }, { name: 'Core', box: [[3, 3, 3], [5, 5, 5]], colour: [1, 1, 1] }]);
    const entries = sheetEntries(shapes, file);
    const pages = layoutSheet(entries, 'x.glb', 'm');
    const tiles = pages.flatMap((page) => page.draw.filter((item) => item.kind === 'image' && item.width === 320)).length;
    expect(tiles).toBe(entries.length);
    const captions = pages.flatMap((page) => page.draw.flatMap((item) => (item.kind === 'text' && /^(case|chip|core)$/.test(item.text) ? [item.text] : [])));
    expect(captions.sort()).toEqual(['case', 'chip', 'core']);
    const hidden = pages[0]!.draw.find((item) => item.kind === 'text' && item.text.startsWith('Not visible'));
    expect(hidden).toMatchObject({ text: expect.stringContaining('2, 3') });
  });
});

describe('the list of entries not visible from the front', () => {
  it('writes runs as ranges and cuts a long list off with how many more, so that it fits on the page', () => {
    expect(numbers([1, 2, 5, 6, 7, 8, 12], 140)).toBe('1, 2, 5-8, 12');
    // A robot arm with 82 screws hidden in it gave a line wider than the page.
    const many = Array.from({ length: 60 }, (_, i) => 3 * i + 1);
    const text = numbers(many, 140);
    expect(text.length).toBeLessThanOrEqual(140);
    expect(text).toMatch(/^1, 4, 7, .*, and \d+ more$/);
    const shown = text.replace(/, and \d+ more$/, '').split(', ').length;
    expect(Number(text.match(/and (\d+) more$/)![1]) + shown).toBe(60);
  });
});
