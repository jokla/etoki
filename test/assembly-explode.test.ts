/** How an Assembly comes apart and goes back together, without a browser (seam A). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { animationEnds, layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { boxAt, openBox } from '../plugins/3d/src/explode.ts';
import type { PreparedAssembly } from '../plugins/3d/src/model.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-explode-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (options: AssemblyProject) => loadVoicedProject(assemblyProject(join(work, String(made++)), options), { openEngine: async () => expect.fail('opened a voice engine') });
const problems = (options: AssemblyProject) => load(options).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

interface Box {
  min: Vec3;
  max: Vec3;
}

/** An Assembly told in one Beat: where its Parts are at any time, and when its Cues fire. */
async function told(shapes: readonly BoxNode[], say: string, parts: Record<string, string> = {}) {
  // Every Part is one node of the file; `parts` gives the `explode` of some.
  const model = Object.entries(parts).map(([name, explode]) => `  ${name}: { from: [${name}], explode: ${explode} }\n`).join('');
  const { project } = await load({ shapes, model: model && `parts:\n${model}`, beats: [`{ id: beat, say: ${JSON.stringify(say)}, hold: 9s }`] });
  const layers = layerRenderer(project.scene);
  const closed = Object.fromEntries((project.scene.models['device'] as { parts: (Box & { name: string; box: Box })[] }).parts.map(({ name, box }) => [name, box]));
  const positions = (time: number) => {
    const state = layers(time).find((l): l is PictureLayer => l.kind === 'picture')!.data as { parts: Record<string, { pose: number[] }> };
    return Object.fromEntries(Object.entries(state.parts).map(([name, { pose }]) => [name, pose.slice(12, 15) as Vec3]));
  };
  /** Where each Part is at a time. */
  const boxes = (time: number): Record<string, Box> =>
    Object.fromEntries(Object.entries(positions(time)).map(([name, by]) => [name, { min: closed[name]!.min.map((x, i) => x + by[i]!) as Vec3, max: closed[name]!.max.map((x, i) => x + by[i]!) as Vec3 }]));
  return { cues: project.scene.timeline.chapters[0]!.beats[0]!.cues.map((cue) => cue.time), positions, boxes };
}

/** Long after the last Cue. */
const SETTLED = 9;
/** The Assembly once all of it is open. */
const opened = async (shapes: readonly BoxNode[], parts?: Record<string, string>) => {
  const { positions, boxes } = await told(shapes, '{device explode} Look at this.', parts);
  return { positions: positions(SETTLED), boxes: boxes(SETTLED) };
};

/** The Parts from one end of an axis to the other, failing if any two share a stretch of it. */
function stacked(boxes: Record<string, Box>, axis: 0 | 1 | 2 = 0): string[] {
  const row = Object.entries(boxes).sort(([, a], [, b]) => a.min[axis] - b.min[axis]);
  for (const [i, [name, box]] of row.entries()) if (i > 0) expect(box.min[axis], `${row[i - 1]![0]} and ${name}`).toBeGreaterThan(row[i - 1]![1].max[axis]);
  return row.map(([name]) => name);
}

/** A box from `from` to `to` along x, as tall and deep as `half` says on each side of the axis. */
const slab = (name: string, from: number, to: number, half = 1): BoxNode => ({ name, box: [[from, -half, -half], [to, half, half]], colour: [1, 1, 1] });

/** Five blocks that touch, 10 long. */
const ROW = [slab('a', 0, 2), slab('b', 2, 3), slab('c', 3, 7), slab('d', 7, 8), slab('e', 8, 10)];

/** When each Part starts and stops moving between two times, to a hundredth of a second. */
async function turns(say: string, parts?: Record<string, string>, shapes = ROW) {
  const { cues, positions } = await told(shapes, say, parts);
  const spans = cues.map((from, cue) => {
    const moving: Record<string, [number, number]> = {};
    for (let i = 0; i < 400 && from + (i + 1) / 100 < (cues[cue + 1] ?? Infinity); i++) {
      const [a, b] = [positions(from + i / 100), positions(from + (i + 1) / 100)];
      for (const name of Object.keys(a)) if (a[name]!.some((x, axis) => x !== b[name]![axis])) moving[name] = [moving[name]?.[0] ?? i / 100, (i + 1) / 100];
    }
    return moving;
  });
  return { cues, positions, spans };
}

describe('explode and assemble at the same moment', () => {
  it('leave the Parts as the one written last says', async () => {
    const closed = await told(ROW, '{a explode} {device assemble} Look at this.');
    expect(closed.cues[0]).toBe(closed.cues[1]);
    for (const time of [1, SETTLED]) expect(closed.positions(time)['a']).toEqual([0, 0, 0]);
    const open = await told(ROW, '{device assemble} {a explode} Look at this.');
    expect(open.positions(SETTLED)['a']![0]).toBeLessThan(0);
  });
});

describe('an open Assembly', () => {
  it('has its Parts apart along its longest side, in the order they were stacked, around the one in the middle', async () => {
    const { positions, boxes } = await opened(ROW);
    expect(stacked(boxes)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(positions['c']).toEqual([0, 0, 0]);
    // Nothing moves off the axis.
    for (const [, y, z] of Object.values(positions)) expect([y, z]).toEqual([0, 0]);

    const upright = ROW.map(({ box, ...node }): BoxNode => ({ ...node, box: box!.map(([x, y, z]) => [y, x, z]) as [Vec3, Vec3] }));
    expect(stacked((await opened(upright)).boxes, 1)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('has Parts that sit inside one another apart too, the outermost staying', async () => {
    const shapes = [slab('case', 0, 10, 3), slab('drive', 4, 7, 2), slab('axle', 1, 9, 0.5), slab('gear', 5, 6, 1), slab('core', 4.5, 5.5, 0.2)];
    const { positions, boxes } = await opened(shapes);
    expect(stacked(boxes)).toHaveLength(5);
    expect(positions['case']).toEqual([0, 0, 0]);
    // What has the same middle as the case goes to both sides, not all to one.
    const [axle, core] = [positions['axle']![0], positions['core']![0]];
    expect(axle * core).toBeLessThan(0);
  });

  it('has Parts side by side at the same depth apart too', async () => {
    const foot = (name: string, y: number, z: number): BoxNode => ({ name, box: [[8, y, z], [9, y + 1, z + 1]], colour: [1, 1, 1] });
    const { boxes } = await opened([slab('body', 0, 8, 2), foot('a', -2, -2), foot('b', 1, -2), foot('c', -2, 1), foot('d', 1, 1)]);
    expect(stacked(boxes)[0]).toBe('body');
  });

  it('has very flat Parts apart, those without any thickness included', async () => {
    const { boxes } = await opened([slab('body', 0, 10), slab('foil', 10, 10.001), slab('print', 10.001, 10.001), slab('film', 5, 5), slab('glass', 10.001, 10.01)]);
    const order = stacked(boxes);
    expect(order.filter((name) => name !== 'film')).toEqual(['body', 'foil', 'print', 'glass']);
    // Apart enough to see between them.
    for (const [a, b] of [['foil', 'print'], ['print', 'glass']] as const) expect(boxes[b]!.min[0] - boxes[a]!.max[0]).toBeGreaterThan(0.05);
  });

  it('parts in the middle when no Part is there', async () => {
    const { positions } = await opened([slab('left', 0, 5), slab('right', 5, 10)]);
    expect(positions['right']![0]).toBeGreaterThan(0);
    expect(positions['left']![0]).toBeCloseTo(-positions['right']![0], 6);
  });

  it('moves every Part outwards, the outer ones further, even where there was room already', async () => {
    const { positions, boxes } = await opened([slab('a', 0, 1), slab('b', 12, 13), slab('c', 14, 26), slab('d', 30, 31), slab('e', 39, 40)]);
    stacked(boxes);
    const x = (name: string) => positions[name]![0];
    expect(x('a')).toBeLessThan(x('b'));
    expect(x('b')).toBeLessThan(0);
    expect(x('d')).toBeGreaterThan(0);
    expect(x('e')).toBeGreaterThan(x('d'));
  });

  it('stays within a few times its size, however many Parts it has', async () => {
    const { boxes } = await opened(Array.from({ length: 60 }, (_, i) => slab(`p${i}`, i, i + 1)));
    expect(stacked(boxes)).toEqual(Array.from({ length: 60 }, (_, i) => `p${i}`));
    expect(boxes['p59']!.max[0] - boxes['p0']!.min[0]).toBeLessThan(2.1);
  });
});

describe('explode and assemble', () => {
  it('move the outermost Parts first, and bring them back last', async () => {
    const { spans: [open] } = await turns('{device explode 2s} Look at this.');
    expect(Object.keys(open!).sort()).toEqual(['a', 'b', 'd', 'e']);
    for (const [outer, inner] of [['a', 'b'], ['e', 'd']] as const) {
      expect(open![outer]![0]).toBeLessThan(open![inner]![0]);
      expect(open![outer]![1]).toBeLessThan(open![inner]![1]);
    }
    // Both ends together, and all within the time the Cue gives.
    expect(open!['a']).toEqual(open!['e']);
    expect([open!['a']![0], open!['b']![1]]).toEqual([0, 2]);

    const words = 'Look at this for quite some time, until all of it is open and has been seen well enough by all of us.';
    const { cues, positions, spans: [, close] } = await turns(`{device explode 2s} ${words} {device assemble 2s} Look.`);
    expect(positions(cues[1]!)).toEqual(positions(cues[0]! + 2));
    for (const [outer, inner] of [['a', 'b'], ['e', 'd']] as const) {
      expect(close![inner]![0]).toBeLessThan(close![outer]![0]);
      expect(close![inner]![1]).toBeLessThan(close![outer]![1]);
    }
    expect([close!['b']![0], close!['a']![1]]).toEqual([0, 2]);
  });

  it('put every Part exactly back in its place', async () => {
    const closed = { a: [0, 0, 0], b: [0, 0, 0], c: [0, 0, 0], d: [0, 0, 0], e: [0, 0, 0] };
    const { cues, positions } = await told(ROW, 'Now {device explode} look {a assemble} at {device assemble 2s} this.');
    expect(positions(cues[0]!)).toEqual(closed);
    expect(positions(cues[2]! + 2)).toEqual(closed);
    expect(positions(cues[1]! - 0.01)).not.toEqual(closed);
  });

  it('move one Part alone, at once and for as long as the Cue says', async () => {
    const { spans, cues, positions } = await turns('Now {b explode 1s} look at this for quite some time and then {b assemble} look.');
    expect(spans[0]).toEqual({ b: [0, 1] });
    expect(positions(cues[0]! + 1)['b']).toEqual((await opened(ROW)).positions['b']);
    expect(positions(SETTLED)['b']).toEqual([0, 0, 0]);
  });

  it('turn round without a jump when the next Cue comes early, and what had not left yet stays', async () => {
    const { cues, positions } = await told(ROW, 'Now {device explode 8s} look at {device assemble 2s} this.');
    const back = cues[1]!;
    expect(positions(back)['a']![0]).toBeLessThan(0);
    for (let t = back - 0.1; t < back + 2.1; t += 0.01) {
      const [a, b] = [positions(t), positions(t + 0.01)];
      expect(b['b']).toEqual([0, 0, 0]);
      expect(Math.abs(b['a']![0] - a['a']![0])).toBeLessThan(0.02);
    }
    expect(positions(back + 2)['a']).toEqual([0, 0, 0]);
  });

  it('take longer the more there is to move, and tell the Presentation when it is over', async () => {
    const { project } = await load({ shapes: ROW, beats: ['{ id: all, say: "{device explode} Look." }', '{ id: one, say: "{b assemble} Look." }', '{ id: said, say: "{device assemble 3s} Look." }'] });
    const lengths = project.scene.timeline.chapters[0]!.beats.map((beat) => animationEnds(project.scene).get(beat.id)! - beat.cues[0]!.time);
    expect(lengths[2]).toBeCloseTo(3, 6);
    expect(lengths[0]).toBeGreaterThan(lengths[1]!);
    expect(lengths[1]).toBeGreaterThan(0.4);
  });

  it('are the same whichever order the moments are asked in', async () => {
    const { cues, positions } = await told(ROW, 'Do {device explode} this {a assemble} and {device assemble} that {c highlight} now.');
    const times = [0, ...cues.map((t) => t + 0.2), 5];
    const forwards = times.map(positions);
    expect([...times].reverse().map(positions).reverse()).toEqual(forwards);
  });
});

describe('a correction in the Model', () => {
  const others = <T>(all: Record<string, T>, ...names: string[]) => Object.fromEntries(Object.entries(all).filter(([name]) => !names.includes(name)));

  it('of the distance changes how far that Part goes, in sizes of the Assembly, and nothing else', async () => {
    const [plain, further] = [await opened(ROW), await opened(ROW, { a: '{ distance: 1.5 }', d: '{ distance: 0.25 }' })];
    expect(further.positions['a']).toEqual([-1.5, 0, 0]);
    expect(further.positions['d']).toEqual([0.25, 0, 0]);
    expect(others(further.positions, 'a', 'd')).toEqual(others(plain.positions, 'a', 'd'));
  });

  it('of the order changes when that Part moves, and nothing else', async () => {
    const say = '{device explode 2s} Look at this.';
    const [plain, swapped] = [await turns(say), await turns(say, { e: '{ order: 2 }', d: '{ order: 1 }' })];
    expect(swapped.positions(SETTLED)).toEqual(plain.positions(SETTLED));
    expect(swapped.spans[0]).toEqual({ ...plain.spans[0], e: plain.spans[0]!['d'], d: plain.spans[0]!['e'] });
    // Also when no Part is left that has the last turn.
    const first = await turns(say, { b: '{ order: 1 }', d: '{ order: 1 }' });
    expect(others(first.spans[0]!, 'b', 'd')).toEqual(others(plain.spans[0]!, 'b', 'd'));
  });

  it('of the order can put a Part after all others, however high the number', async () => {
    const { spans: [last] } = await turns('{device explode 2s} Look at this.', { a: '{ order: 99 }' });
    for (const name of ['b', 'd', 'e']) expect(last!['a']![0]).toBeGreaterThan(last![name]![0]);
    expect(last!['a']![1]).toBe(2);
    expect(last!['e']![1]).toBeGreaterThan(0.5);
  });

  it('of the order of every Part that moves gives all the turns there are, and they fill the time', async () => {
    const parts = { a: '{ order: 1 }', b: '{ order: 1 }', d: '{ order: 5 }', e: '{ order: 5 }', c: 'false' };
    const { spans: [open] } = await turns('{device explode 3s} Look at this.', parts);
    expect(open).toEqual({ a: [0, 2], b: [0, 2], d: [1, 3], e: [1, 3] });
  });

  it('of the axis sends that Part another way, clear of all others, and nothing else', async () => {
    const plain = await opened(ROW);
    const up = await opened(ROW, { d: '{ axis: y }' });
    expect(up.positions['d']![0]).toBe(0);
    expect(up.boxes['d']!.min[1]).toBeGreaterThan(up.boxes['c']!.max[1]);
    expect(others(up.positions, 'd')).toEqual(others(plain.positions, 'd'));

    const towards = await opened(ROW, { d: '{ axis: -z }', c: '{ axis: -z }' });
    expect(towards.positions['d']!.slice(0, 2)).toEqual([0, 0]);
    expect(stacked(others(towards.boxes, 'a', 'b'), 2).at(-1)).toBe('e');
    expect(others(towards.positions, 'c', 'd')).toEqual(others(plain.positions, 'c', 'd'));

    const across = await opened(ROW, { d: '{ axis: -x }' });
    expect(stacked(across.boxes)).toEqual(['d', 'a', 'b', 'c', 'e']);
    expect(others(across.positions, 'd')).toEqual(others(plain.positions, 'd'));
    // The way it goes already.
    expect((await opened(ROW, { d: '{ axis: x }', e: '{ axis: +x }' })).positions).toEqual(plain.positions);
  });

  it('of the axis of every Part opens the whole Assembly that way, outermost first', async () => {
    const layer = (name: string, y: number): BoxNode => ({ name, box: [[0, y, 0], [10, y + 0.5, 6]], colour: [1, 1, 1] });
    const layers = [layer('base', 0), layer('board', 0.5), layer('panel', 1), layer('film', 1.5), layer('glass', 2)];
    const explode = Object.fromEntries(layers.map(({ name }) => [name!, '{ axis: y }']));
    const { spans: [open], boxes } = await turns('{device explode 2s} Look at this.', explode, layers).then(async (all) => ({ ...all, boxes: (await opened(layers, explode)).boxes }));
    expect(stacked(boxes, 1)).toEqual(['base', 'board', 'panel', 'film', 'glass']);
    expect(open!['glass']![0]).toBe(0);
    expect(open!['film']![0]).toBeGreaterThan(0);
    expect(open!['panel']).toBeUndefined();
  });

  it('false keeps a Part in place, and the others where they go anyway', async () => {
    const [plain, kept] = [await opened(ROW), await opened(ROW, { b: 'false' })];
    expect(kept.positions).toEqual({ ...plain.positions, b: [0, 0, 0] });
  });

  it('false makes others go around that Part where they would end up in it', async () => {
    const end = await opened(ROW, { e: 'false' });
    expect(end.positions['e']).toEqual([0, 0, 0]);
    expect(stacked(end.boxes)).toEqual(['a', 'b', 'c', 'e', 'd']);

    // The case would have been the one to stay, but the drive in it does.
    const inside = await opened([slab('case', 0, 10, 3), slab('drive', 4, 7, 2), slab('gear', 5, 6, 1)], { drive: 'false' });
    expect(inside.positions['drive']).toEqual([0, 0, 0]);
    expect(stacked(inside.boxes)).toHaveLength(3);
  });

  it('must make sense', async () => {
    const wrong = async (explode: string) => (await problems({ model: `parts: { left: { from: [left], explode: ${explode} } }\n` })).join('\n');
    expect(await wrong('{ axis: up }')).toMatch(/parts\.left\.explode\.axis: .*x, y or z/);
    expect(await wrong('{ distance: -1 }')).toMatch(/parts\.left\.explode\.distance: .*axis: -x/);
    expect(await wrong('{ order: 0 }')).toMatch(/parts\.left\.explode\.order: .*1/);
    expect(await wrong('{ dist: 1 }')).toMatch(/parts\.left\.explode: .*dist/);
    expect(await wrong('true')).toMatch(/parts\.left\.explode: .*false/);
  });
});

describe('a Cue to explode', () => {
  const wrong = (cue: string, explode?: string) => problems({ model: explode && `parts: { left: { from: [left], explode: ${explode} } }\n`, beats: [`{ id: beat, say: ${JSON.stringify(`${cue} Look.`)} }`] });

  it('takes only how long it lasts', async () => {
    expect(await wrong('{device explode 1.5s}')).toEqual([]);
    expect(await wrong('{device explode slowly}')).toEqual([expect.stringMatching(/Cue \{device explode\}: "slowly" is not something explode takes.*"explode 2s"/)]);
    expect(await wrong('{left assemble 1s 2s}')).toEqual([expect.stringMatching(/Cue \{left assemble\}: "2s" is not something assemble takes/)]);
  });

  it('is an error on a Part that does not move, and says what to change', async () => {
    expect(await wrong('{left explode}', 'false')).toEqual([expect.stringMatching(/Cue \{left explode\}: "left" is kept in place by "explode: false" in the Model/)]);
    expect(await wrong('{middle explode}')).toEqual([expect.stringMatching(/Cue \{middle explode\}: "middle" is the Part in the middle.*explode: \{ axis: y \}/)]);
    expect(await wrong('{device explode}', 'false')).toEqual([]);
  });
});

describe('the box an Assembly takes up', () => {
  it('is known when closed, when open and at any time, for the camera to keep all of it in the picture', async () => {
    const { project } = await load({ shapes: ROW, model: 'parts: { d: { from: [d], explode: { axis: y, distance: 2 } } }\n' });
    const assembly = project.scene.models['device'] as PreparedAssembly;
    // Closed it is 1 long and 0.2 high; d goes up by 2, and a and e go out by two gaps.
    expect(boxAt({ model: assembly, cues: () => [], time: 0 })).toEqual({ min: [-0.5, expect.closeTo(-0.1, 4), expect.closeTo(-0.1, 4)], max: [0.5, expect.closeTo(0.1, 4), expect.closeTo(0.1, 4)] });
    const open = openBox(assembly);
    expect(open.max[1]).toBeCloseTo(2.1, 4);
    expect(open.max[0]).toBeGreaterThan(0.6);
    expect(open.min[0]).toBeCloseTo(-open.max[0], 4);

    const cues = [{ key: 'device', action: 'explode', args: ['2s'], time: 1, order: 0 }];
    const at = (time: number) => boxAt({ model: assembly, cues: (part) => (part === undefined ? cues : []), time });
    const height = (time: number) => at(time).max[1];
    expect(height(1)).toBeCloseTo(0.1, 4);
    expect(height(2)).toBeGreaterThan(height(1));
    expect(height(2)).toBeLessThan(height(3));
    expect(at(3)).toEqual(open);
  });
});
