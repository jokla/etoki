/** Keeping only the Shell of a Part (seam A, and the prepare step in the pinned software browser): what is left in the prepared GLB, and what `check` says. */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { chromium } from 'playwright';
import { afterAll, describe, expect, it } from 'vitest';
import type { PreparedPart } from '../plugins/3d/src/model.ts';
import type { Piece } from '../plugins/3d/src/prepare/merge.ts';
import { keepShells, shellNotes } from '../plugins/3d/src/prepare/shell.ts';
import { rendererArgs } from '../src/render/renderer.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-shell-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });

const problems = (options: AssemblyProject) => load(assemblyProject(join(work, String(made++)), options)).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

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
  /** By Part, the accessor of each piece's positions: the same object for Parts that share their geometry. */
  const positions = Object.fromEntries(document.getRoot().listNodes().map((node) => [node.getName(), node.getMesh()!.listPrimitives().map((piece) => piece.getAttribute('POSITION'))]));
  return { root, parts, drawn, positions, notes: prepared!.notes, file };
}

const RED: Vec3 = [1, 0, 0];
const GREEN: Vec3 = [0, 1, 0];
const BLUE: Vec3 = [0, 0, 1];
const box = (name: string, min: Vec3, max: Vec3, colour: Vec3, more: Partial<BoxNode> = {}): BoxNode => ({ name, box: [min, max], colour, ...more });

/** Without the one about these projects' Plugin, which they name by its path in this repo. */
const own = (advice: string[]) => advice.filter((a) => !a.startsWith('etoki.yaml: plugins[0]'));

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

  it('is worked out once for Parts that are alike, which go on sharing their geometry', async () => {
    const holder = (name: string, x: number): BoxNode => ({ name, translation: [x, 0, 0], children: [box(`${name} outer`, [-5, -5, -5], [5, 5, 5], RED), box(`${name} inner`, [-2, -2, -2], [2, 2, 2], GREEN)] });
    const { drawn, positions } = await open({ shapes: [holder('First', -10), holder('Second', 10)], model: 'keep: shell\nparts:\n  first: { from: [First] }\n  second: { from: [Second] }\n' });
    expect(drawn).toEqual({ first: [{ colour: '1,0,0', triangles: 12 }], second: [{ colour: '1,0,0', triangles: 12 }] });
    expect(positions['second']![0]).toBe(positions['first']![0]);
  }, 60_000);

  it('says how many triangles each Part keeps, and how many fewer that makes', async () => {
    const shapes = [{ name: 'Case', children: [box('Outer', [-10, -10, -10], [10, 10, 10], RED), box('Inner', [-4, -4, -4], [4, 4, 4], GREEN)] }, box('Stand', [-10, -14, -10], [10, -10, 10], BLUE)];
    const { notes } = await open({ shapes, model: 'parts: { case: { from: [Outer, Inner], keep: shell } }\n' });
    expect(notes).toEqual([{ model: 'models/device.yaml', figure: 'triangles: 24 of 36 kept, 33% fewer; case 12 of 24 (Shell), stand 12' }]);
  }, 60_000);

  it('keeps the face that a neighbour covers, for the neighbour may move', async () => {
    const shapes = [box('Left', [-10, -5, -5], [0, 5, 5], RED), box('Right', [0, -5, -5], [10, 5, 5], BLUE)];
    const { drawn } = await open({ shapes, model: 'parts: { left: { from: [Left], keep: shell } }\n' });
    expect(drawn['left']).toEqual([{ colour: '1,0,0', triangles: 12 }]);
  }, 60_000);
});

describe('a Shell in a Script', () => {
  const shapes = [box('Case', [-10, -10, -10], [10, 10, 10], RED), box('Stand', [-10, -14, -10], [10, -10, 10], BLUE)];
  const model = 'parts: { case: { from: [Case], keep: shell } }\n';
  const said = (say: string) => problems({ shapes, model, beats: [`{ id: beat, say: ${JSON.stringify(say)} }`] });

  it('stays put when the Assembly explodes, and an explode aimed at it is an error', async () => {
    const { parts } = await open({ shapes, model });
    expect(parts.map(({ name, open }) => [name, open])).toEqual([['case', null], ['stand', { offset: [0, -0.1, 0], order: 1 }]]);
    expect(await said('It {case explode} opens.')).toEqual([
      expect.stringContaining('Cue {case explode}: "case" is a Shell (keep: shell), which stays whole and in place; to open it, give it "keep: all" in the Model, or "explode: { axis: x }" to move it as one piece'),
    ]);
  }, 60_000);

  it('moves as one piece when its explode says so', async () => {
    const { parts } = await open({ shapes, model: 'parts: { case: { from: [Case], keep: shell, explode: { axis: y } } }\n' });
    expect(parts.find(({ name }) => name === 'case')!.open).not.toBeNull();
  }, 60_000);

  it('cannot be seen through: xray on it is an error', async () => {
    expect(await said('Look {case xray} inside.')).toEqual([
      expect.stringContaining('Cue {case xray}: "case" is a Shell (keep: shell), whose insides are gone, so there is nothing to see through it; give it "keep: all" in the Model'),
    ]);
  }, 60_000);
});

describe('a named Part inside a Shell', () => {
  const shapes = [box('Case', [-10, -10, -10], [10, 10, 10], RED), box('Core', [-4, -4, -4], [4, 4, 4], GREEN), box('Stand', [-10, -14, -10], [10, -10, 10], BLUE)];
  const model = 'parts:\n  case: { from: [Case], keep: shell }\n  core: { from: [Core] }\n';
  const told = async (...says: string[]) => {
    const script = assemblyProject(join(work, String(made++)), { shapes, model, beats: says.map((say, i) => `{ id: b${i + 1}, say: ${JSON.stringify(say)} }`) });
    return load(script).then(({ project }) => ({ problems: [], advice: own(project.advice) }), (error: { problems?: string[] }) => ({ problems: error.problems ?? [String(error)], advice: [] }));
  };

  it('is kept, and if no Beat shows it, check suggests leaving it out', async () => {
    const { parts, drawn } = await open({ shapes, model });
    expect(drawn['core']).toEqual([{ colour: '0,1,0', triangles: 12 }]);
    expect(parts.find(({ name }) => name === 'core')!.inside).toBe('case');
    expect(await told('A case.')).toEqual({
      problems: [],
      advice: ['scripts/device.yaml: stage "device": "core" is inside the Shell "case" and no Beat shows it; "keep: none" would leave it out'],
    });
  }, 60_000);

  it('may be shown by hiding the Shell or taking the Part out, and then Cues may aim at it', async () => {
    expect(await told('A case {case hide} and its core {core highlight}.')).toEqual({ problems: [], advice: [] });
    expect(await told('A case {core explode} and its core.', 'Its core {core highlight} is green.')).toEqual({ problems: [], advice: [] });
  }, 60_000);

  it('is an error to aim a Cue at while the Shell hides it', async () => {
    const { problems } = await told('A case and {core highlight} its core.');
    expect(problems).toEqual([
      'scripts/device.yaml: beat "b1": "device": {core highlight} is aimed at "core", which is inside the Shell "case", so nobody can see it; give "case" "keep: all" in the Model and open it, or take "core" out first (e.g. {core explode})',
    ]);
  }, 60_000);

  it('names the view written last, of several at the same moment', async () => {
    const small = [shapes[0]!, box('Core', [-1, -1, -1], [1, 1, 1], GREEN), shapes[2]!];
    const views = `${model}views:\n  inner: { from: [0, 0, 1], look: core }\n`;
    expect(await problems({ shapes: small, model: views, beats: ['{ id: b1, say: "{case view 0s} {device view inner 0s} A case and its core." }'] })).toEqual([expect.stringContaining('{device view inner 0s} puts the camera inside the Shell "case"')]);
  }, 60_000);

  it('is an error to view from inside a Shell', async () => {
    // A small core, which a camera sees from close by.
    const small = [shapes[0]!, box('Core', [-1, -1, -1], [1, 1, 1], GREEN), shapes[2]!];
    expect(await problems({ shapes: small, model, beats: ['{ id: b1, say: "A case and {core view} its core." }'] })).toEqual(['scripts/device.yaml: beat "b1": "device": {core view} puts the camera inside the Shell "case"; give "case" "keep: all" in the Model, or show "core" from outside',
    ]);
  }, 60_000);
});

describe('a heavy Part that the Script never opens', () => {
  // A hundred small boxes inside a large one: 1212 triangles.
  const crowd = Array.from({ length: 100 }, (_, i) => box(`Bit ${i}`, [-8 + (i % 10) * 1.6, -8 + Math.floor(i / 10) * 1.6, -1], [-7 + (i % 10) * 1.6, -7 + Math.floor(i / 10) * 1.6, 1], GREEN));
  const shapes = [{ name: 'Body', children: [box('Shell', [-10, -10, -10], [10, 10, 10], RED), ...crowd] }, box('Stand', [-10, -14, -10], [10, -10, 10], BLUE)];
  const advice = (say: string) => load(assemblyProject(join(work, String(made++)), { shapes, beats: [`{ id: b, say: ${JSON.stringify(say)} }`] })).then(({ project }) => own(project.advice));

  it('gets a suggestion to keep only its Shell', async () => {
    expect(await advice('A body.')).toEqual(['scripts/device.yaml: stage "device": "body" has 1212 triangles and is never opened or seen into; "keep: shell" would keep only what can be seen of it']);
  }, 60_000);

  it('gets none once it is opened or seen into', async () => {
    expect(await advice('A body {body xray} inside.')).toEqual([]);
    // Opening the Assembly does not open the Part.
    expect(await advice('A body {device explode} apart.')).toHaveLength(1);
  }, 60_000);
});

/** A box as one piece of a Part: 12 triangles, a vertex per corner. */
function boxPiece([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): Piece {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const indices = faces.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
  return { material: null, attributes: new Map([['POSITION', { size: 3, values: new Float64Array(corners) }], ['NORMAL', { size: 3, values: new Float64Array(24).fill(0) }]]), indices: new Uint32Array(indices) };
}

describe('the triangle figures of an Assembly with many Parts', () => {
  it('name the Shells and the heaviest Parts, and count the others together', () => {
    const screws = Array.from({ length: 30 }, (_, i) => ({ name: `screw-${i + 1}`, pieces: [boxPiece([i, 0, 0], [i + 0.5, 1, 1])] }));
    const heavy = { name: 'housing', pieces: [boxPiece([0, 0, 0], [1, 1, 1]), boxPiece([1, 0, 0], [2, 1, 1])] };
    const before = [...screws, heavy];
    const after = [...screws, { name: 'housing', pieces: [heavy.pieces[0]!] }];
    const report = { name: 'housing', before: 24, after: 12, directions: 16, differs: 0 };
    const [figure] = shellNotes(before, after, [report]).figures;
    // In the Model's order; of the screws, all equally heavy, the first ones.
    const named = [...screws.slice(0, 11).map(({ name }) => `${name} 12`), 'housing 12 of 24 (Shell)'];
    expect(figure).toBe(`triangles: 372 of 384 kept, 3% fewer; ${named.join(', ')}, and 19 more with 228`);
  });
});

describe('a Shell found from too few directions', () => {
  it('is caught from the directions that check it, and named in a warning', async () => {
    const browser = await chromium.launch({ args: rendererArgs('software') });
    try {
      const page = await browser.newPage();
      // From the one direction it is drawn from, (-0.5, 0.87, 0), the small box is right behind the large one.
      const pieces = [boxPiece([-5, -5, -5], [5, 5, 5]), boxPiece([5, -11.4, -1], [7, -9.4, 1])];
      const parts = [{ name: 'gadget', pieces }];
      const few = { size: 128, batch: 1, almostNothing: 1, most: 1, checks: 24 };
      const { parts: kept, reports } = await keepShells(parts, new Set(['gadget']), () => false, async () => page, few);
      expect(reports.map(({ name, before, after, directions }) => [name, before, after, directions])).toEqual([['gadget', 24, 12, 1]]);
      expect(reports[0]!.differs).toBeGreaterThan(0.001);
      const { warnings } = shellNotes(parts, kept, reports);
      expect(warnings).toEqual([expect.stringMatching(/^the Shell of "gadget" differs from the whole Part in \d+\.\d\d% of its pixels, seen from directions not used to find it; look at it closely, or give it "keep: all"$/)]);
    } finally {
      await browser.close();
    }
  }, 60_000);
});

/**
 * The public CAx-IF test assembly as1-oc-214, which is not in the repository (see test/assembly-step.test.ts):
 * point ETOKI_AS1 at as1-oc-214.stp to run this.
 */
describe.skipIf(process.env.ETOKI_AS1 === undefined)('as1-oc-214 with keep: shell', () => {
  it('keeps the brackets it holds twice sharing their geometry, and gives the same file twice', async () => {
    const options = { shapes: readFileSync(process.env.ETOKI_AS1!), file: 'device.step', model: 'keep: shell\nparts:\n  bracket-1: { from: [l-bracket-assembly_1] }\n  bracket-2: { from: [l-bracket-assembly_2] }\n' };
    const first = await open(options);
    expect(first.positions['bracket-2']).toEqual(first.positions['bracket-1']);
    first.positions['bracket-2']!.forEach((position, i) => expect(position).toBe(first.positions['bracket-1']![i]));
    expect(first.notes.filter((note) => 'warning' in note)).toEqual([]);
    expect((await open(options)).file.equals(first.file)).toBe(true);
  }, 120_000);
});
