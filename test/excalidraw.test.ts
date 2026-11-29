/** Excalidraw Snapshots: the .excalidraw export of a settled frame, built from the display list. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { excalidrawSnapshot } from '../src/frame/excalidraw.ts';
import { snapshotPoints } from '../src/frame/snapshots.ts';
import { loadProject, type Project } from '../src/project/load.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-excalidraw-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

function project(script: string): Project {
  const root = join(work, `p${counter++}`);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'etoki.yaml'), 'etoki: 1\n');
  writeFileSync(join(root, 'scripts/test.yaml'), script);
  return loadProject(join(root, 'scripts/test.yaml'));
}

// "display" appears only in the second Beat, so the first Snapshot must not contain it.
const SCRIPT = `etoki: 1
title: Pipeline
stage:
  - id: flowchart
    component: graph
    params:
      nodes:
        - { id: camera, label: Camera }
        - { id: router, label: Router }
        - { id: display, label: Display }
      connections:
        - { from: camera, to: router }
        - { from: router, to: display }
timing:
  wordsPerMinute: 150
  hold: 0.5s
chapters:
  - id: one
    beats:
      - id: first
        say: A {camera appear} camera feeds the {router appear} router {camera-router appear}.
        snapshot: early
      - id: second
        say: Then the {display appear} display {router-display appear} joins.
        snapshot: late
`;

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  groupIds: string[];
  boundElements: { id: string; type: string }[] | null;
  containerId?: string | null;
  text?: string;
  points?: number[][];
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
}

function exported(p: Project, name: string) {
  const point = snapshotPoints(p.scene).find((s) => s.name === name)!;
  const json = excalidrawSnapshot(p.scene, point.time, p.components);
  const file = JSON.parse(json) as { type: string; version: number; elements: El[]; appState: Record<string, unknown> };
  return { json, file, byId: (id: string) => file.elements.find((e) => e.id === id) };
}

describe('Excalidraw Snapshot', () => {
  const p = project(SCRIPT);

  it('is a valid Excalidraw file whose elements carry the readable Etoki ids', () => {
    const { file, byId } = exported(p, 'late');
    expect(file.type).toBe('excalidraw');
    expect(file.version).toBe(2);
    expect(file.appState.viewBackgroundColor).toBe(p.scene.theme.background);
    expect(byId('flowchart.camera')?.type).toBe('rectangle');
    expect(byId('flowchart.router')?.type).toBe('rectangle');
    expect(byId('flowchart.camera-router')?.type).toBe('arrow');
    const ids = file.elements.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('binds each label to its container and groups what belongs together', () => {
    const { file, byId } = exported(p, 'late');
    const camera = byId('flowchart.camera')!;
    const label = file.elements.find((e) => e.type === 'text' && e.containerId === 'flowchart.camera')!;
    expect(label.text).toBe('Camera');
    expect(camera.boundElements).toContainEqual({ id: label.id, type: 'text' });
    expect(camera.groupIds.length).toBeGreaterThan(0);
    expect(label.groupIds).toEqual(camera.groupIds);
  });

  it('binds arrows to the shapes they connect, both ways', () => {
    const { byId } = exported(p, 'late');
    const arrow = byId('flowchart.router-display')!;
    expect(arrow.startBinding?.elementId).toBe('flowchart.router');
    expect(arrow.endBinding?.elementId).toBe('flowchart.display');
    expect(byId('flowchart.router')!.boundElements).toContainEqual({ id: 'flowchart.router-display', type: 'arrow' });
    expect(byId('flowchart.display')!.boundElements).toContainEqual({ id: 'flowchart.router-display', type: 'arrow' });
    // Arrow points are relative to its first point, which sits at x, y.
    expect(arrow.points![0]).toEqual([0, 0]);
  });

  it('leaves out elements hidden at the settled frame', () => {
    const { file, byId } = exported(p, 'early');
    expect(byId('flowchart.camera')).toBeDefined();
    expect(byId('flowchart.camera-router')).toBeDefined();
    expect(byId('flowchart.display')).toBeUndefined();
    expect(byId('flowchart.router-display')).toBeUndefined();
    expect(file.elements.some((e) => e.text === 'Display')).toBe(false);
    expect(file.elements.some((e) => e.containerId === 'flowchart.display')).toBe(false);
  });

  it('is deterministic', () => {
    expect(exported(p, 'late').json).toBe(exported(project(SCRIPT), 'late').json);
  });
});
