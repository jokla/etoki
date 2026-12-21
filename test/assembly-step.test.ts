/** Assemblies from STEP files, without drawing them (seam A): their Parts, and the prepared GLB. */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PreparedPart } from '../plugins/3d/src/model.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';
import { stepFile, TROLLEY, type StepAssembly } from './support/step.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-step-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });

/** The Parts of a project, and its prepared GLB. */
async function open(options: AssemblyProject) {
  const root = join(work, String(made++));
  const { project } = await load(assemblyProject(root, options));
  const { parts } = project.scene.models.device as { parts: PreparedPart[] };
  const folder = join(root, '.etoki/prepared');
  const file = readFileSync(join(folder, readdirSync(folder, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith('.glb'))!));
  await MeshoptDecoder.ready;
  const document = await new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(file);
  /** By Part: the colour of each piece, its geometry's identity, and its corners in the Assembly. */
  const drawn = Object.fromEntries(
    document.getRoot().listNodes().map((node) => {
      const pieces = node.getMesh()!.listPrimitives().map((piece) => {
        const position = piece.getAttribute('POSITION')!;
        const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = node.getWorldMatrix() as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
        const points = Array.from({ length: position.getCount() }, (_, at) => {
          const [u, v, w] = position.getElement(at, [0, 0, 0]);
          return [a * u + d * v + g * w + x, b * u + e * v + h * w + y, c * u + f * v + i * w + z];
        });
        return { colour: piece.getMaterial()!.getBaseColorFactor().slice(0, 3).map((n) => Number(n.toFixed(2))), position, triangles: piece.getIndices()!.getCount() / 3, points };
      });
      return [node.getName(), pieces] as const;
    }),
  );
  return { parts, drawn, bytes: file.length };
}

const problems = (options: AssemblyProject) => load(assemblyProject(join(work, String(made++)), options)).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

const step = (shapes: Uint8Array, more: AssemblyProject = {}): AssemblyProject => ({ shapes, file: 'device.step', ...more });

let trolley: Buffer;
beforeAll(async () => void (trolley = await stepFile(TROLLEY)));

describe('a STEP file', () => {
  it('gives its Parts by the names in the file, z up', async () => {
    const { parts } = await open(step(trolley));
    // The second axle has no name of its own, so it goes by its product's.
    expect(parts.map(({ name, label }) => [name, label])).toEqual([
      ['gehause', 'Gehäuse'],
      ['front', 'front'],
      ['axle', 'axle'],
    ]);
    // The deck is 100 × 40 × 20 and the wheels reach 28: up is y, and what was at the back (+y) is at the back (-z).
    const { min, max } = parts[0]!.box;
    [-0.5, -0.14, -0.2].forEach((x, axis) => expect(min[axis]).toBeCloseTo(x, 5));
    [0.5, 0.06, 0.2].forEach((x, axis) => expect(max[axis]).toBeCloseTo(x, 5));
  });

  it('keeps its nesting: patterns name what is inside its assemblies', async () => {
    const model = 'parts:\n  wheels: { from: ["wheel-*"] }\n  front-rod: { from: ["front/rod"] }\n';
    const { parts } = await open(step(trolley, { model }));
    expect(parts.map((p) => p.name)).toEqual(['wheels', 'front-rod', 'gehause', 'axle']);
    // All four wheels, from the front axle's (x = 7 to 17) to the rear one's (52 to 98), of 100.
    expect(parts[0]!.box.min[0]).toBeCloseTo(-0.43, 2);
    expect(parts[0]!.box.max[0]).toBeCloseTo(0.48, 2);
  });

  it('keeps its colours, one piece per Part and colour', async () => {
    const { drawn } = await open(step(trolley));
    const colours = Object.fromEntries(Object.entries(drawn).map(([name, pieces]) => [name, pieces.map((p) => p.colour)]));
    const [red, green, blue] = [[1, 0, 0], [0, 0.21, 0], [0, 0, 1]];
    expect(colours).toEqual({ gehause: [red], front: [green, blue], axle: [green, blue] });
  });

  it('goes by .stp too, in capitals as well', async () => {
    expect((await open({ shapes: trolley, file: 'DEVICE.STP' })).parts).toHaveLength(3);
  });

  it('can say which way is up', async () => {
    const lying = (await open(step(trolley, { model: 'up: y\n' }))).parts[0]!.box;
    expect(lying.max[1] - lying.min[1]).toBeCloseTo(0.4, 5);
    const standing = (await open({ shapes: [{ name: 'post', box: [[0, 0, 0], [1, 1, 4]], colour: [1, 1, 1] }], model: 'up: z\n' })).parts[0]!.box;
    expect(standing.max[1] - standing.min[1]).toBe(1);
  });

  it('that is broken or empty is an error that names it', async () => {
    const wrong = [expect.stringMatching(/device\.step: it cannot be read as a STEP file/)];
    expect(await problems(step(Buffer.from('not a STEP file')))).toEqual(wrong);
    expect(await problems(step(trolley.subarray(0, 0)))).toEqual(wrong);
    expect(await problems({ shapes: trolley, file: 'device.igs' })).toEqual([expect.stringMatching(/file: expected a \.glb, \.step, \.stp or \.ts file/)]);
  });
});

describe('detail', () => {
  const ball = (radius: number): StepAssembly => ({ name: 'Ball', first: { name: 'post', colour: [1, 0, 0], cylinder: { radius, height: radius } }, rest: [{ name: 'beside', of: { name: 'block', colour: [0, 1, 0], box: [radius, radius, radius] }, at: [2 * radius, 0, 0] }] });
  const triangles = async (radius: number, model = '') => (await open(step(await stepFile(ball(radius)), { model }))).drawn['post']![0]!.triangles;

  it('is relative to the size of the Assembly, not to the units of its file', async () => {
    expect(await triangles(5000)).toBe(await triangles(0.5));
  });

  it('trades triangles for size', async () => {
    const [low, normal, medium, high] = [await triangles(10, 'detail: low\n'), await triangles(10), await triangles(10, 'detail: medium\n'), await triangles(10, 'detail: high\n')];
    expect(normal).toBe(medium);
    expect(low).toBeLessThan(medium / 1.5);
    expect(high).toBeGreaterThan(medium * 1.5);
  });

  it('is an error on a GLB, which holds triangles already', async () => {
    expect(await problems({ model: 'detail: low\n' })).toEqual([expect.stringMatching(/detail: only for STEP files/)]);
  });
});

describe('repeated Parts', () => {
  it('share their geometry in the prepared file, each in its own place', async () => {
    const { parts, drawn } = await open(step(trolley));
    // The rear axle is the front one, turned.
    expect(drawn['axle']!.map((p) => p.position)).toEqual(drawn['front']!.map((p) => p.position));
    drawn['axle']!.forEach((piece, i) => expect(piece.position).toBe(drawn['front']![i]!.position));
    for (const { name, box } of parts) {
      const points = drawn[name]!.flatMap((p) => p.points);
      box.min.forEach((low, axis) => expect(Math.min(...points.map((p) => p[axis]!))).toBeCloseTo(low, 4));
      box.max.forEach((high, axis) => expect(Math.max(...points.map((p) => p[axis]!))).toBeCloseTo(high, 4));
    }
  });

  const wedge = (name: string, colour: Vec3, more: Partial<BoxNode> = {}): BoxNode => ({ name, box: [[0, 0, 0], [3, 2, 1]], colour, ...more });

  it('share it from a GLB as well, whatever their colours', async () => {
    const { drawn } = await open({ shapes: [wedge('one', [1, 0, 0]), wedge('two', [0, 0, 1], { translation: [5, 1, 0] })] });
    expect(drawn['two']![0]!.position).toBe(drawn['one']![0]!.position);
    expect([drawn['one']![0]!.colour, drawn['two']![0]!.colour]).toEqual([[1, 0, 0], [0, 0, 1]]);
  });

  it('are only those that are really alike: not resized, mirrored or nearly the same', async () => {
    const corner: BoxNode[] = [wedge('a', [1, 1, 1]), { ...wedge('b', [1, 1, 1]), box: [[0, 0, 1], [1, 1, 3]] }];
    const { drawn } = await open({
      shapes: [
        { name: 'one', children: corner },
        { name: 'resized', translation: [10, 0, 0], scale: [2, 2, 2], children: corner },
        { name: 'mirrored', translation: [-10, 0, 0], scale: [-1, 1, 1], children: corner },
        { name: 'nearly', translation: [0, 10, 0], children: [corner[0]!, { ...corner[1]!, box: [[0, 0, 1], [1.01, 1, 3]] }] },
      ],
    });
    expect(new Set(Object.values(drawn).map(([piece]) => piece!.position)).size).toBe(4);
  });
});

/**
 * The public CAx-IF test assembly as1-oc-214 (https://www.cax-if.org/cax/cax_stepLib.php; also in the npm package
 * occt-import-js, under test/testfiles/cax-if). It carries no licence, so it is not in the repository: to run
 * this, point ETOKI_AS1 at as1-oc-214.stp.
 */
describe.skipIf(process.env.ETOKI_AS1 === undefined)('as1-oc-214', () => {
  const as1 = (model?: string) => open(step(readFileSync(process.env.ETOKI_AS1!), model === undefined ? {} : { model }));

  it('has its names and colours, and shares the bracket it holds twice', async () => {
    const { parts, drawn } = await as1();
    expect(parts.map((p) => p.label)).toEqual(['rod-assembly_1', 'l-bracket-assembly_1', 'plate_1', 'l-bracket-assembly_2']);
    // As its STYLED_ITEMs have it: red nuts, blue bolts, an orange rod (1, 0.5, 0), green brackets and a lime plate (0.8, 1, 0); linear here.
    const colours = Object.fromEntries(Object.entries(drawn).map(([name, pieces]) => [name, pieces.map((p) => p.colour.join(' ')).sort()]));
    expect(colours).toEqual({
      'rod-assembly-1': ['1 0 0', '1 0.21 0'],
      'l-bracket-assembly-1': ['0 0 1', '0 1 0', '1 0 0'],
      'l-bracket-assembly-2': ['0 0 1', '0 1 0', '1 0 0'],
      'plate-1': ['0.6 1 0'],
    });
    drawn['l-bracket-assembly-2']!.forEach((piece, i) => expect(piece.position).toBe(drawn['l-bracket-assembly-1']![i]!.position));
  });

  it('has its nesting: patterns reach the bolts and nuts inside', async () => {
    const { parts } = await as1('parts:\n  bolts: { from: ["bolt*"] }\n  first-nut: { from: ["l-bracket-assembly_1/nut-bolt-assembly_1/nut_3"] }\n');
    expect(parts.map((p) => p.name)).toEqual(['bolts', 'first-nut', 'rod-assembly-1', 'l-bracket-assembly-1', 'plate-1', 'l-bracket-assembly-2']);
  });
});
