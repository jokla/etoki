/** Keeping only the Shell of a Part (seam A, and the prepare step in the pinned software browser): what is left in the prepared GLB, and what `check` says. */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterAll, describe, expect, it } from 'vitest';
import type { PreparedPart } from '../plugins/3d/src/model.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-shell-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });

/** The Parts of a project, what was said while preparing it, and by Part the colours of its triangles in the prepared GLB. */
async function open(options: AssemblyProject) {
  const root = join(work, String(made++));
  const { project, prepared } = await load(assemblyProject(root, options));
  const { parts } = project.scene.models.device as { parts: PreparedPart[] };
  const folder = join(root, '.etoki/prepared');
  const file = readFileSync(join(folder, readdirSync(folder, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith('.glb'))!));
  await MeshoptDecoder.ready;
  const document = await new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(file);
  const drawn = Object.fromEntries(
    document.getRoot().listNodes().map((node) => {
      const pieces = node.getMesh()!.listPrimitives().map((piece) => ({ colour: piece.getMaterial()!.getBaseColorFactor().slice(0, 3).map((n) => Number(n.toFixed(2))).join(','), triangles: piece.getIndices()!.getCount() / 3 }));
      return [node.getName(), pieces] as const;
    }),
  );
  return { root, parts, drawn, notes: prepared!.notes, file };
}

const RED: Vec3 = [1, 0, 0];
const GREEN: Vec3 = [0, 1, 0];
const BLUE: Vec3 = [0, 0, 1];
const box = (name: string, min: Vec3, max: Vec3, colour: Vec3, more: Partial<BoxNode> = {}): BoxNode => ({ name, box: [min, max], colour, ...more });

describe('keep: shell', () => {
  it('keeps only the outer one of a closed box holding another box', async () => {
    const shapes = [{ name: 'Case', children: [box('Outer', [-10, -10, -10], [10, 10, 10], RED), box('Inner', [-4, -4, -4], [4, 4, 4], GREEN)] }];
    const { drawn } = await open({ shapes, model: 'parts: { case: { from: [Outer, Inner], keep: shell } }\n' });
    expect(drawn['case']).toEqual([{ colour: '1,0,0', triangles: 12 }]);
  }, 60_000);

  it('for the whole Assembly makes one Part of all that no Part claims, and keeps its Shell as a whole', async () => {
    const shapes = [
      box('Body', [-10, -10, -10], [10, 8, 10], RED),
      box('Lid', [-10, 8, -10], [10, 10, 10], BLUE),
      box('Board', [-8, -2, -8], [8, -1, 8], GREEN),
      { name: 'Chips', children: [box('Chip 1', [-6, -1, -6], [-2, 0, -2], GREEN), box('Chip 2', [2, -1, 2], [6, 0, 6], GREEN)] },
    ];
    const { parts, drawn } = await open({ shapes, model: 'keep: shell\nparts: { lid: { from: [Lid] } }\n' });
    expect(parts.map(({ name, label }) => [name, label])).toEqual([['lid', 'lid'], ['rest', 'rest']]);
    expect(drawn).toEqual({ lid: [{ colour: '0,0,1', triangles: 12 }], rest: [{ colour: '1,0,0', triangles: 12 }] });
  }, 60_000);

  it('keeps what is behind a see-through window', async () => {
    const walls = [
      box('Floor', [-10, -10, -10], [10, -9, 10], RED),
      box('Roof', [-10, 9, -10], [10, 10, 10], RED),
      box('Left', [-10, -9, -10], [-9, 9, 10], RED),
      box('Right', [9, -9, -10], [10, 9, 10], RED),
      box('Back', [-9, -9, -10], [9, 9, -9], RED),
    ];
    const window = box('Window', [-9, -9, 9], [9, 9, 10], BLUE, { opacity: 0.3 });
    const inner = box('Inner', [-4, -4, -4], [4, 4, 4], GREEN);
    const model = 'parts: { case: { from: [Floor, Roof, Left, Right, Back, Window, Inner], keep: shell } }\n';
    const colours = (pieces: { colour: string }[]) => pieces.map(({ colour }) => colour);
    expect(colours((await open({ shapes: [...walls, window, inner], model })).drawn['case']!)).toEqual(['1,0,0', '0,0,1', '0,1,0']);
    const closed = { ...window, opacity: 1 };
    expect(colours((await open({ shapes: [...walls, closed, inner], model })).drawn['case']!)).toEqual(['1,0,0', '0,0,1']);
  }, 60_000);

  it('keeps the face that a neighbour covers, for the neighbour may move', async () => {
    const shapes = [box('Left', [-10, -5, -5], [0, 5, 5], RED), box('Right', [0, -5, -5], [10, 5, 5], BLUE)];
    const { drawn } = await open({ shapes, model: 'parts: { left: { from: [Left], keep: shell } }\n' });
    expect(drawn['left']).toEqual([{ colour: '1,0,0', triangles: 12 }]);
  }, 60_000);
});
