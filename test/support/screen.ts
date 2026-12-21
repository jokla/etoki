/** A monitor on a stand with Footage on its screen: the project the tests of Footage on a Part share. */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assemblyProject, type AssemblyProject } from './assembly.ts';
import type { BoxNode } from './glb.ts';

/** A frame number in its top half, grey below (test/fixtures/footage/assets/README.md). */
export const CLIP = join(import.meta.dirname, '../fixtures/footage/assets/frame-numbers-top.mp4');
/** The frame number over the whole picture, with sound: 500 Hz in its first second, 1000 Hz in its second. */
export const TONES = join(import.meta.dirname, '../fixtures/footage/assets/frame-tones.mp4');

/** A panel 16 × 9 × 1 whose front is at z = 1, on a stand behind it. Its front and back are the same size. */
export const MONITOR: BoxNode[] = [
  { name: 'Monitor', box: [[-8, -1, 0], [8, 8, 1]], colour: [0.05, 0.05, 0.05] },
  { name: 'Stand', box: [[-2, -6, -3], [2, -1, -1]], colour: [0.5, 0.5, 0.5] },
];

export interface ScreenProject extends AssemblyProject {
  /** The Footage instance's lines after its id, e.g. "on: device.monitor". */
  footage?: string[];
  /** The video copied to assets/clip.mp4; default CLIP. */
  clip?: string;
  /** The Footage instance's params; default just the clip. */
  params?: string;
  /** More stage instances, as YAML list items. */
  more?: string[];
}

/** An Assembly `device` and Footage `clip` showing CLIP on it, in a 320×180 project. Returns the Script. */
export function screenProject(root: string, { footage = ['on: device.monitor', 'visible: true'], params = '{ file: ../assets/clip.mp4 }', more = [], clip: video = CLIP, shapes = MONITOR, ...rest }: ScreenProject = {}): string {
  const script = assemblyProject(root, { shapes, ...rest });
  copyFileSync(video, join(root, 'assets/clip.mp4'));
  const clip = ['  - id: clip', '    component: footage', ...footage.map((line) => `    ${line}`), `    params: ${params}`];
  writeFileSync(script, readFileSync(script, 'utf8').replace('chapters:', [...clip, ...more.map((line) => `  - ${line}`), 'chapters:'].join('\n')));
  return script;
}
