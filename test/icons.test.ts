/** Icons by name: Etoki's own, all of Tabler, and a project's. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { ICON_NAMES } from '../src/styles/icon-names.ts';
import { findIcon, searchIcons } from '../src/styles/find-icon.ts';
import { iconOf } from '../src/styles/icon.ts';
import { problemsOf, writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-icons-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

const svg = (inside: string, attributes = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${inside}</svg>`;
const SQUARE = 'M4 4h16v16h-16z';
const script = (icon: string) => `etoki: 1
title: Icons
stage:
  - { id: flow, component: graph, visible: true, params: { nodes: [{ id: a, label: A, icon: ${JSON.stringify(icon)} }] } }
chapters: [{ id: one, beats: [{ id: b, say: Look at this. }] }]
`;
const write = (icon: string, icons: Record<string, string> = {}) =>
  writeProject(join(work, `p${counter++}`), { script: script(icon), files: Object.fromEntries(Object.entries(icons).map(([name, text]) => [`icons/${name}.svg`, text])) });

it('has a drawing for every one of Etoki’s names, made of lines that can be followed', () => {
  for (const name of Object.keys(ICON_NAMES)) {
    const paths = findIcon(name, work);
    expect(paths, name).toBeInstanceOf(Array);
    const icon = iconOf({ [name]: paths as string[] }, name)!;
    for (const [x, y] of icon.paths.flatMap(({ points }) => points.flat())) {
      expect(x, name).toBeGreaterThanOrEqual(0);
      expect(x, name).toBeLessThanOrEqual(24);
      expect(y, name).toBeGreaterThanOrEqual(0);
      expect(y, name).toBeLessThanOrEqual(24);
    }
  }
});

describe('a Script', () => {
  it('carries only the icons it names, the project’s own before Etoki’s', () => {
    expect(Object.keys(loadProject(write('tabler:anchor')).scene.icons!)).toEqual(['tabler:anchor']);
    expect(loadProject(write('camera', { camera: svg(`<path d="${SQUARE}"/>`), unused: svg(`<path d="${SQUARE}"/>`) })).scene.icons).toEqual({ camera: [SQUARE] });
  });

  it.each([
    ['camra', /there is no icon "camra"; did you mean "camera"\?/],
    ['tabler:ancor', /there is no icon "tabler:ancor"; did you mean "tabler:anchor"\?/],
    ['anchor', /there is no icon "anchor"; Tabler has one: "tabler:anchor"/],
    ['qqqqqqqq', /there is no icon "qqqqqqqq"; find one with: etoki icons qqqqqqqq/],
  ])('that names "%s" is told what to write', (icon, message) => {
    expect(problemsOf(write(icon))).toEqual([expect.stringMatching(message)]);
  });
});

describe('an icon of the project', () => {
  it('may be as Tabler and drawing programs write it', () => {
    const file = `<?xml version="1.0"?>\n<!-- a <circle> of old -->\n${svg(`<title>Box</title><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="${SQUARE}"/>`)}`;
    expect(problemsOf(write('box', { box: file }))).toEqual([]);
  });

  it.each([
    [svg(`<path d="${SQUARE}"/>`, 'viewBox="0 0 32 32" stroke-width="2"'), /its viewBox must be "0 0 24 24"/],
    [svg(`<path d="${SQUARE}"/>`, 'viewBox="0 0 24 24" stroke-width="1.5"'), /its lines must be 2 wide/],
    [svg('<circle cx="12" cy="12" r="4"/>'), /it may only hold <path>, not <circle>/],
    [svg(`<path d="${SQUARE}" fill="#ff0000"/>`), /it may name no colours \(#ff0000\)/],
    [svg(`<path transform="scale(2)" d="${SQUARE}"/>`), /it may have no transform/],
    [svg(''), /it has no <path>/],
    [svg('<path d="M0 0 url(javascript:x)"/>'), /holds something that is not a drawing/],
    [svg(`<script>alert(1)</script><path d="${SQUARE}"/>`), /it may only hold <path>, not <script>/],
  ])('%s is refused with the rule it breaks', (file, message) => {
    expect(problemsOf(write('box', { box: file }))).toEqual([expect.stringMatching(message)]);
  });
});

describe('the search', () => {
  const first = (...words: string[]) => searchIcons(words)[0]?.name;
  it('finds an icon by its name, by what it is for, and by the start of a word', () => {
    expect(first('camera')).toBe('camera');
    expect(first('storage')).toBeDefined();
    expect(searchIcons(['databa']).map(({ name }) => name)).toContain('database');
    expect(searchIcons(['qqqqqqqq'])).toEqual([]);
  });

  it('puts the project’s own first and lists its own names without words', () => {
    const root = join(write('box', { box: svg(`<path d="${SQUARE}"/>`) }), '../..');
    expect(searchIcons([], root)[0]).toEqual({ name: 'box', from: 'project' });
    expect(searchIcons([]).map(({ name }) => name).sort()).toEqual(Object.keys(ICON_NAMES).sort());
  });
});
