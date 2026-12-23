/** One-off projects for tests at the frame function: written to a folder, then loaded. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DOMParser } from 'linkedom';
import { frameRenderer } from '../../src/frame/frame.ts';
import { loadProject, type Project } from '../../src/project/load.ts';
import { ProjectError } from '../../src/project/problems.ts';

/** Write a project: `files` by their path in it, with `etoki.yaml` holding `settings`. Returns its Script. */
export function writeProject(root: string, { script, settings = '', files = {} }: { script: string; settings?: string; files?: Record<string, string | Uint8Array> }): string {
  const all: Record<string, string | Uint8Array> = { 'etoki.yaml': `etoki: 1\n${settings}\n`, 'scripts/test.yaml': script, ...files };
  for (const [file, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return join(root, 'scripts/test.yaml');
}

/** The problems found on loading a Script; none if it loads. */
export function problemsOf(script: string): string[] {
  try {
    loadProject(script);
    return [];
  } catch (error) {
    if (error instanceof ProjectError) return error.problems;
    throw error;
  }
}

export function frames(project: Project) {
  const frame = frameRenderer(project.scene, project.components);
  return (time: number) => new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document;
}

export type Rect = [x: number, y: number, width: number, height: number];
export const attr = (doc: Document, id: string, name: string) => doc.querySelector(`[data-etoki-id="${id}"]`)?.getAttribute(`data-etoki-${name}`) ?? null;
export const boxOf = (doc: Document, id: string) => attr(doc, id, 'box')!.split(' ').map(Number) as Rect;
export const overlap = (a: Rect, b: Rect) => a[0] < b[0] + b[2] - 0.5 && b[0] < a[0] + a[2] - 0.5 && a[1] < b[1] + b[3] - 0.5 && b[1] < a[1] + a[3] - 0.5;
