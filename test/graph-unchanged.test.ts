/** Graphs without Versions, to the byte: the hashes are of what Etoki drew before a graph could have them (ADR 0016). */
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';
import { STYLE_NAMES } from '../src/styles/look.ts';
import { writeProject } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-graph-unchanged-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

/** Each kind of graph, one after another, built with every kind of Cue. */
const graph = (id: string, direction: string, icon: string, lane: string) => `  - id: ${id}
    component: graph
    params:
      direction: ${direction}
      nodes:
        - { id: ${id}-in, label: Gateway${icon && ', icon: cloud'}${lane && ', lane: front'} }
        - { id: ${id}-mid, label: Orders, note: 30 a second, tone: 4${icon && ', icon: server'}${lane && ', lane: back'} }
        - { id: ${id}-out, label: Store${icon && ', icon: database'}${lane && ', lane: back'} }
        - { id: ${id}-log, label: Log${icon && ', icon: file'}${lane && ', lane: front'} }
      connections:
        - { from: ${id}-in, to: ${id}-mid, label: calls }
        - { from: ${id}-mid, to: ${id}-out }
        - { from: ${id}-in, to: ${id}-out, id: ${id}-past }
        - { from: ${id}-out, to: ${id}-in, id: ${id}-back, label: again }
        - { from: ${id}-in, to: ${id}-log }`;
const KINDS = [['boxes', 'right', '', ''], ['boxes-down', 'down', '', ''], ['lanes', 'right', '', 'y'], ['lanes-down', 'down', 'y', 'y'], ['icons', 'right', 'y', ''], ['icons-down', 'down', 'y', '']] as const;
const script = `etoki: 1
title: Unchanged
stage:
${KINDS.map(([id, direction, icon, lane]) => graph(id, direction, icon, lane)).join('\n')}
chapters:
  - id: one
    beats:
${KINDS.map(([id], i) => `      - { id: b-${id}, say: "${i === 0 ? '' : `{${KINDS[i - 1]![0]} hide 0s} `}{${id}-in appear} One {${id}-in-${id}-mid appear 0.2s} two {${id} appear} three {${id}-in-${id}-mid flow 1s} four {${id}-mid pulse} five {${id}-mid highlight} six {${id}-out dim} seven.", hold: 2s }`).join('\n')}
`;

const HASHES: Record<string, string> = {
  none: '5e055e20a7ef40b2',
  plain: '0f80dad02682da23',
  sketch: 'df8b8295e756aed1',
  diorama: '43de68b62e3400e5',
  overprint: '53d7cef59ff73504',
  aurora: '3cb7901677e694da',
  papercut: '82aad11e8acca3dc',
  transit: '62ad4ef041d9ac10',
  watercolour: '31dbb30947992a84',
  blueprint: 'd7da1b25a2728253',
};

it.each(['none', ...STYLE_NAMES])('a graph without Versions is drawn in the same bytes as ever: %s', (style) => {
  const { scene, components, timeline } = loadProject(writeProject(join(work, style), { script, settings: style === 'none' ? '' : `theme: { style: ${style} }` }));
  const frame = frameRenderer(scene, components);
  const hash = createHash('sha256');
  for (let time = 0.1; time < timeline.duration; time += 0.31) hash.update(frame(time));
  hash.update(excalidrawSnapshot(scene, timeline.duration - 0.1, components));
  expect(hash.digest('hex').slice(0, 16)).toBe(HASHES[style]);
});
