/** Projects with one chart on the stage, called "load", and what is seen of it in a frame. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { loadProject } from '../../src/project/load.ts';
import { STYLE_NAMES } from '../../src/styles/look.ts';
import { frames, writeProject } from './project.ts';

export const work = mkdtempSync(join(tmpdir(), 'etoki-chart-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;
/** Without a Style, and in each there is. */
export const STYLES = [undefined, ...STYLE_NAMES];

export interface Options {
  /** The narration of each Beat. */
  say?: string[];
  style?: string | undefined;
  /** What else the instance says. */
  more?: string;
  hold?: string;
  /** The Model it draws, as YAML. */
  model?: string;
}
export const write = (params: string, { say = ['Look at this.'], style, more = 'visible: true,', hold = '2s', model }: Options = {}) =>
  writeProject(join(work, `p${counter++}`), {
    settings: style === undefined ? '' : `theme: { style: ${style} }`,
    files: model === undefined ? {} : { 'models/data.yaml': model },
    script: `etoki: 1
title: Chart
${model === undefined ? '' : 'models: { data: ../models/data.yaml }\n'}stage:
  - { id: load, component: chart, ${model === undefined ? '' : 'model: data, '}${more} params: ${params} }
chapters:
  - id: one
    beats:
${say.map((text, i) => `      - { id: b${i}, say: ${JSON.stringify(text)}, hold: ${hold} }`).join('\n')}
`,
  });

export const load = (params: string, options?: Options) => {
  const project = loadProject(write(params, options));
  const beats = project.timeline.chapters.flatMap((c) => c.beats);
  const cue = (n: number) => beats.flatMap((b) => b.cues)[n]!.time;
  return { project, at: frames(project), cue, end: project.timeline.duration - 0.05, settled: beats.map((b) => b.end - 0.02) };
};

export const parts = (doc: Document, id: string, role: string) => [...doc.querySelectorAll(`[data-etoki-id="${id === 'load' ? id : `load.${id}`}"] [data-etoki-role="${role}"]`)];
export const number = (el: Element, name: string) => Number(el.getAttribute(name));
/** What the values of an Element say, from left to right. */
export const values = (doc: Document, id: string) => parts(doc, id, 'value').map((el) => el.textContent);
