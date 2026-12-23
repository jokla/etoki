/** Small projects that show an Assembly, for the 3D tests. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { boxGlb, type BoxNode } from './glb.ts';

export const plugin3d = join(import.meta.dirname, '../../plugins/3d');

/** Three blocks in a row along x: red, green and blue. 40 × 10 × 10 in the file's units. */
export const BLOCKS: BoxNode[] = [
  { name: 'left', box: [[-20, -5, -5], [-8, 5, 5]], colour: [0.8, 0.02, 0.02] },
  { name: 'middle', box: [[-6, -5, -5], [6, 5, 5]], colour: [0.02, 0.6, 0.02] },
  { name: 'right', box: [[8, -5, -5], [20, 5, 5]], colour: [0.02, 0.05, 0.8] },
];

export interface AssemblyProject {
  /** The GLB's nodes, or the file's bytes; default BLOCKS. */
  shapes?: readonly BoxNode[] | Uint8Array;
  /** What the product's file is called; default device.glb. */
  file?: string;
  /** Where the 3D Plugin is; default the repository's own. */
  plugin?: string;
  /** The project's `theme`; default the background #20486c. */
  theme?: string;
  /** More lines of the Model file. */
  model?: string;
  /** More fields of the stage instance `device`, e.g. "area: { x: 0, width: 0.5 }". It is visible unless they say so. */
  stage?: string[];
  /** The size of the frame; default 320×180. */
  size?: readonly [number, number];
  /** The Beats, as YAML list items; default one with a Snapshot. */
  beats?: string[];
}

/** Write a small project showing the Assembly as `device`. Returns the Script. */
export function assemblyProject(root: string, { shapes = BLOCKS, file = 'device.glb', plugin = plugin3d, theme = '{ background: "#20486c" }', model = '', stage = [], size: [width, height] = [320, 180], beats = ['{ id: look, say: Look at this., snapshot: true }'] }: AssemblyProject = {}): string {
  for (const dir of ['assets', 'models', 'scripts']) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, 'etoki.yaml'), `etoki: 1\nplugins: [${JSON.stringify(plugin)}]\ntheme: ${theme}\noutput: { width: ${width}, height: ${height}, fps: 10 }\n`);
  writeFileSync(join(root, 'assets', file), shapes instanceof Uint8Array ? shapes : boxGlb(shapes));
  writeFileSync(join(root, 'models/device.yaml'), `type: 3d/assembly\nfile: ../assets/${file}\n${model}`);
  const script = join(root, 'scripts/device.yaml');
  writeFileSync(
    script,
    `etoki: 1\ntitle: A device\nmodels:\n  device: ../models/device.yaml\nstage:\n  - id: device\n    component: 3d/assembly\n    model: device\n${stage.some((line) => line.startsWith('visible')) ? '' : '    visible: true\n'}${stage.map((line) => `    ${line}\n`).join('')}chapters:\n  - id: only\n    beats:\n${beats.map((beat) => `      - ${beat}\n`).join('')}`,
  );
  return script;
}
