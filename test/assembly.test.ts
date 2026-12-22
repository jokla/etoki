/** Assemblies without a browser (seam A): what a Model becomes, and its state at a time as plain data. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, BLOCKS, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-state-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;
const project = (options?: AssemblyProject) => assemblyProject(join(work, String(made++)), options);

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
const problemsOf = (script: string) => load(script).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);
async function open(options?: AssemblyProject) {
  const { project: loaded } = await load(project(options));
  const model = loaded.scene.models.device as { file: string; parts: { name: string; box: { min: Vec3; max: Vec3 } }[] };
  const picture = (time: number) => layerRenderer(loaded.scene)(time).find((l): l is PictureLayer => l.kind === 'picture')!;
  return { model, picture };
}

/** Where a point lands in a picture, -1..1 from left to right and bottom to top, worked out as any camera would. */
function project3d(point: Vec3, { camera, aspect }: { camera: { position: Vec3; target: Vec3; fov: number }; aspect: number }): [number, number] {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const scale = (a: Vec3, by: number): Vec3 => [a[0] * by, a[1] * by, a[2] * by];
  const unit = (a: Vec3) => scale(a, 1 / Math.sqrt(dot(a, a)));
  const forward = unit(sub(camera.target, camera.position));
  const right = unit([-forward[2], 0, forward[0]]);
  const up = unit(sub([0, 1, 0], scale(forward, forward[1])));
  const ray = sub(point, camera.position);
  const half = Math.tan((camera.fov * Math.PI) / 360) * dot(ray, forward);
  return [dot(ray, right) / half / aspect, dot(ray, up) / half];
}

describe('the Parts of a GLB', () => {
  it('are its outermost names, where they are in the file, whatever its units', async () => {
    const { model } = await open();
    expect(model.parts.map((p) => p.name)).toEqual(['left', 'middle', 'right']);
    // The blocks are 40 long, so 1 is 40 of the file's units.
    expect(model.parts[0]!.box).toEqual({ min: [-0.5, -0.125, -0.125], max: [-0.2, 0.125, 0.125] });

    const metres = await open({ shapes: [{ scale: [0.001, 0.001, 0.001], translation: [7, 0, -3], children: BLOCKS }] });
    metres.model.parts.forEach(({ box }, i) => {
      for (const side of ['min', 'max'] as const) box[side].forEach((x, axis) => expect(x).toBeCloseTo(model.parts[i]!.box[side][axis]!, 4));
    });
    expect(metres.model.parts.map((p) => p.name)).toEqual(['left', 'middle', 'right']);
  });

  it('take in every shape under them, and those of the same name', async () => {
    const box: BoxNode = { box: [[0, 0, 0], [1, 1, 1]], colour: [1, 1, 1] };
    const { model } = await open({ shapes: [{ name: 'Lid', children: [{ ...box, name: 'knob' }, { ...box, translation: [1, 0, 0] }] }, { ...box, name: 'screw', translation: [2, 0, 0] }, { ...box, name: 'screw', translation: [3, 0, 0] }, { ...box, translation: [2, 1, 0] }] });
    expect(model.parts.map((p) => p.name)).toEqual(['lid', 'screw', 'shape-4']);
    expect(model.parts.map(({ box }) => box.max[0] - box.min[0])).toEqual([0.5, 0.5, 0.25]);
  });
});

describe('the camera', () => {
  const areas: Record<string, string[]> = { 'the whole stage': [], 'a narrow area': ['area: { x: 0.7, y: 0, width: 0.2, height: 1 }'], 'a small, wide area': ['area: { x: 0, y: 0.8, width: 1, height: 0.2 }'] };
  it.each(Object.entries(areas))('shows all of the Assembly, as large as fits, in %s', async (_, stage) => {
    const { model, picture } = await open({ stage });
    const { data, box } = picture(0) as PictureLayer & { data: any };
    const corners = model.parts.flatMap(({ box: { min, max } }) => [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z): Vec3 => [x, y, z]))));
    const furthest = Math.max(...corners.flatMap((c) => project3d(c, { camera: data.camera, aspect: box.width / box.height }).map(Math.abs)));
    expect(furthest).toBeGreaterThan(0.8);
    expect(furthest).toBeLessThan(0.95);
  });
});

describe('problems with an Assembly file', () => {
  it('say what is wrong and what to do', async () => {
    const shapeless = project({ shapes: [{ name: 'empty' }] });
    expect(await problemsOf(shapeless)).toEqual([expect.stringMatching(/^models\/device\.yaml: \.\.\/assets\/device\.glb: there is nothing in it to show; it has no triangles/)]);
    expect(await problemsOf(project({ shapes: Buffer.from('not a GLB at all') }))).toEqual([expect.stringMatching(/^models\/device\.yaml: \.\.\/assets\/device\.glb: it cannot be read as a GLB file \(.*\); export it again/)]);
    const other = project();
    writeFileSync(join(other, '../../models/device.yaml'), 'type: 3d/assembly\nfile: ../assets/device.obj\n');
    expect(await problemsOf(other)).toContainEqual(expect.stringMatching(/^models\/device\.yaml: file: expected a \.glb, \.step, \.stp or \.ts file/));
  });
});
