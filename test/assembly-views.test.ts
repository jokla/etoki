/** The camera without a browser (seam A): views, orbit, and what fades to give a clear line of sight. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Box } from '../src/display/list.ts';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { project as toArea } from '../plugins/3d/src/camera.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-views-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (options: AssemblyProject) => loadVoicedProject(assemblyProject(join(work, String(made++)), options), { openEngine: async () => expect.fail('opened a voice engine') });
const problems = (options: AssemblyProject) => load(options).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

interface Camera {
  position: Vec3;
  target: Vec3;
  fov: number;
}
interface State {
  camera: Camera;
  parts: Record<string, { pose: number[]; clear: number }>;
}
type Corners = { min: Vec3; max: Vec3 };

/** Red, green and blue block in a row along x, from -0.5 to 0.5, each 0.3 wide or a little less, 0.25 high and deep. */
const VIEWS = 'views:\n  front: { from: [0, 0, 1] }\n  back: { from: [0, 0, -1] }\n  side: { from: [1, 0, 0] }\n  top: { from: [0, 1, 0] }\n';

/** A Script of one Beat: what its picture shows at any time, and when each Cue fires. */
async function told(say: string, { model = VIEWS, ...options }: AssemblyProject = {}) {
  const { project } = await load({ model, ...options, beats: [`{ id: beat, say: ${JSON.stringify(say)}, hold: 12s }`] });
  const layers = layerRenderer(project.scene);
  const picture = (time: number) => layers(time).find((l): l is PictureLayer => l.kind === 'picture')! as { box: Box; data: State };
  const { parts } = project.scene.models['device'] as { parts: ({ name: string } & { box: Corners })[] };
  const state = (time: number) => picture(time).data;
  /** Where a Part is at a time. */
  const boxAt = (name: string, time: number): Corners => {
    const { box } = parts.find((p) => p.name === name)!;
    const position = state(time).parts[name]!.pose.slice(12, 15) as Vec3;
    return { min: add(box.min, position), max: add(box.max, position) };
  };
  return { cues: project.scene.timeline.chapters[0]!.beats[0]!.cues.map((cue) => cue.time), picture, state, camera: (time: number) => state(time).camera, names: parts.map((p) => p.name), boxAt };
}

const add = (a: Vec3, b: Vec3) => a.map((x, i) => x + b[i]!) as Vec3;
const sub = (a: Vec3, b: Vec3) => a.map((x, i) => x - b[i]!) as Vec3;
const length = (a: Vec3) => Math.hypot(...a);
/** From what the camera looks at to the camera, length 1. */
const direction = ({ position, target }: Camera) => sub(position, target).map((x, _, d) => x / Math.hypot(...d)) as Vec3;
const near = (a: Vec3, b: Vec3, digits = 2) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, digits));
const corners = ({ min, max }: Corners) => [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z): Vec3 => [x, y, z])));

/** Where a point lands in a picture, -1..1 from left to right and bottom to top, worked out as any camera would. */
function lands(point: Vec3, { position, target, fov }: Camera, aspect: number): [number, number] {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const scale = (a: Vec3, by: number) => a.map((x) => x * by) as Vec3;
  const unit = (a: Vec3) => scale(a, 1 / length(a));
  const forward = unit(sub(target, position));
  const right = unit([-forward[2], 0, forward[0]]);
  const up = unit(sub([0, 1, 0], scale(forward, forward[1])));
  const ray = sub(point, position);
  const half = Math.tan((fov * Math.PI) / 360) * dot(ray, forward);
  return [dot(ray, right) / half / aspect, dot(ray, up) / half];
}
/** How much of the picture's width or height, whichever is more, a box takes up; over 1 it does not fit. */
const share = (box: Corners, { box: area, data }: { box: Box; data: State }) =>
  Math.max(...corners(box).flatMap((c) => lands(c, data.camera, area.width / area.height).map(Math.abs)));

/** No step from one moment to the next is a jump. */
function expectSmooth(camera: (time: number) => Camera, from: number, to: number) {
  const step = 0.005;
  let last = camera(from);
  for (let time = from + step; time <= to; time += step) {
    const now = camera(time);
    expect(length(sub(now.position, last.position)), `the camera at ${time}`).toBeLessThan(0.12);
    expect(length(sub(now.target, last.target)), `what it looks at, at ${time}`).toBeLessThan(0.03);
    last = now;
  }
}

describe('a view', () => {
  it('moves the camera to where the Model says, from the Cue on, and stays there', async () => {
    const { cues, camera } = await told('Now {device view side} look at it.');
    const start = cues[0]!;
    expect(camera(start)).toEqual(camera(0));
    near(direction(camera(start + 1)), [1, 0, 0]);
    expect(camera(start + 5)).toEqual(camera(start + 1));
    expectSmooth(camera, start - 0.1, start + 1.1);
  });

  it('takes as long as its Cue says', async () => {
    const { cues, camera } = await told('Now {device view side 3s} look at it.');
    expect(direction(camera(cues[0]! + 1.5))[0]).toBeLessThan(0.99);
    near(direction(camera(cues[0]! + 3)), [1, 0, 0]);
  });

  it('without a name goes back to where the camera began', async () => {
    const { cues, camera } = await told('Now {device view side} look at it and then {device view} at all.');
    near(camera(cues[1]! + 1).position, camera(0).position, 9);
  });

  it('can be from straight above, with the front at the bottom', async () => {
    const { cues, picture, boxAt } = await told('Now {device view top} look at it.');
    const { box, data } = picture(cues[0]! + 1);
    near(direction(data.camera), [0, 1, 0]);
    const [left, right] = ['left', 'right'].map((name) => lands(boxAt(name, 0).max, data.camera, box.width / box.height));
    expect(left![0]).toBeLessThan(right![0]);
    const [x, , z] = [0, 1, 2].map((i) => boxAt('middle', 0).max[i]!) as Vec3;
    expect(lands([x, 0, z], data.camera, 1)[1]).toBeLessThan(lands([x, 0, -z], data.camera, 1)[1]);
  });

  it('goes on from wherever the camera is when another interrupts it', async () => {
    const { cues, camera } = await told('Now {device view back 3s} look {left view} at {device orbit left} this.');
    expect(cues[2]! - cues[0]!).toBeLessThan(3);
    expectSmooth(camera, 0, cues[2]! + 3);
  });
});

describe('Cues at the same moment', () => {
  it('leave the camera with the one written last', async () => {
    const { cues, camera } = await told('{left view 0s} {device view side 0s} Look at it.');
    expect(cues[0]).toBe(cues[1]);
    near(direction(camera(cues[1]! + 1)), [1, 0, 0]);
    near(camera(cues[1]! + 1).target, [0, 0, 0]);
    const part = await told('{device view side 0s} {left view 0s} Look at it.');
    near(part.camera(part.cues[1]! + 1).target, [-0.35, 0, 0]);
  });
});

describe('a viewed Part', () => {
  const areas: Record<string, string[]> = { 'the whole stage': [], 'a narrow area': ['area: { x: 0.7, y: 0, width: 0.2, height: 1 }'], 'a small, wide area': ['area: { x: 0, y: 0.8, width: 1, height: 0.2 }'] };
  it.each(Object.entries(areas))('fills a good share of %s', async (_, stage) => {
    const { cues, picture, boxAt } = await told('Now {left view} look at it.', { stage });
    const time = cues[0]! + 1;
    expect(share(boxAt('left', time), picture(time))).toBeGreaterThan(0.5);
    expect(share(boxAt('left', time), picture(time))).toBeLessThan(0.75);
  });

  it('is seen from the side the camera was on, or was on its way to', async () => {
    const { cues, camera } = await told('Now {device view side} look and {left view} here.');
    near(direction(camera(cues[1]! + 1)), [1, 0, 0]);
    const hurried = await told('Now {device view side 9s} {left view} here.');
    near(direction(hurried.camera(hurried.cues[1]! + 1)), [1, 0, 0]);
  });

  it('can have a view of its own in the Model', async () => {
    const { cues, picture, boxAt } = await told('Now {device view detail} look at it.', { model: `${VIEWS}  detail: { from: [0, 0.2, 1], look: right }\n` });
    const time = cues[0]! + 1;
    near(direction(picture(time).data.camera), [0, 0.196, 0.981]);
    expect(share(boxAt('right', time), picture(time))).toBeGreaterThan(0.5);
    expect(share(boxAt('right', time), picture(time))).toBeLessThan(0.75);
  });

  it('can show several Parts together, closer than the whole, clear of what is in front of them', async () => {
    const shapes: BoxNode[] = [
      { name: 'lid', box: [[-8, -4, 4], [8, 4, 5]], colour: [1, 0, 0] },
      { name: 'left', box: [[-8, -3, -1], [-3, 3, 1]], colour: [0, 1, 0] },
      { name: 'right', box: [[3, -3, -1], [8, 3, 1]], colour: [0, 0, 1] },
      { name: 'far', box: [[40, -3, -1], [48, 3, 1]], colour: [1, 1, 1] },
    ];
    const { cues, picture, state, boxAt } = await told('Now {device view pair} look at them.', { shapes, model: 'views:\n  pair: { from: [0, 0, 1], look: [left, right] }\n' });
    const time = cues[0]! + 1;
    const [left, right] = [boxAt('left', time), boxAt('right', time)];
    const both = share({ min: left.min, max: right.max }, picture(time));
    expect(both).toBeGreaterThan(0.7);
    expect(both).toBeLessThan(0.95);
    const { lid, ...others } = Object.fromEntries(Object.entries(state(time).parts).map(([name, part]) => [name, part.clear]));
    expect(lid).toBeLessThan(0.2);
    expect(others).toEqual({ left: 1, right: 1, far: 1 });
  });
});

describe('orbit', () => {
  it('goes a quarter of the way round to the right, or as far and to the side it is told', async () => {
    for (const [words, expected] of [['', [1, 0, 0]], [' left', [-1, 0, 0]], [' half', [0, 0, -1]], [' left full', [0, 0, 1]]] as [string, Vec3][]) {
      const { cues, camera } = await told(`Now {device view front 0s} {device orbit${words} 2s} look.`);
      near(direction(camera(cues[1]! + 2)), expected);
      expectSmooth(camera, cues[1]!, cues[1]! + 2);
    }
  });

  it('turns at an easy speed unless told how long to take', async () => {
    const { cues, camera } = await told('Now {device view front 0s} {device orbit full} look.');
    near(direction(camera(cues[1]! + 4)), [0, 0, -1]);
    expect(camera(cues[1]! + 7)).not.toEqual(camera(cues[1]! + 8));
    expect(camera(cues[1]! + 9)).toEqual(camera(cues[1]! + 8));
  });

  it('keeps what it goes around in the picture all the way', async () => {
    const plate: BoxNode[] = [{ name: 'plate', box: [[-10, -1, -10], [10, 1, 10]], colour: [1, 1, 1] }];
    for (const stage of [[], ['area: { x: 0.7, y: 0, width: 0.2, height: 1 }']]) {
      const { cues, picture, boxAt } = await told('Now {device view front 0s} {device orbit full} look.', { shapes: plate, stage });
      for (let time = cues[1]!; time < cues[1]! + 8; time += 0.1) expect(share(boxAt('plate', time), picture(time)), `at ${time}`).toBeLessThan(1);
    }
  });

  it('goes around the Part in view', async () => {
    const { cues, camera, picture, boxAt } = await told('Now {left view 0s} {device orbit} look.');
    expect(camera(cues[1]! + 2).target).toEqual(camera(cues[1]!).target);
    expect(share(boxAt('left', 0), picture(cues[1]! + 2))).toBeGreaterThan(0.5);
  });
});

describe('the way of the camera', () => {
  it.each(['{device view back 2s}', '{device orbit 2s}', '{device orbit left 2s}', '{knob view 2s}'])('never leads through the product: %s', async (cue) => {
    // Close to the button on the front, then to the other side of a deep product.
    const shapes: BoxNode[] = [
      { name: 'body', box: [[-10, -10, -10], [10, 10, 10]], colour: [1, 1, 1] },
      { name: 'button', box: [[-1, -1, 10], [1, 1, 11]], colour: [1, 0, 0] },
      { name: 'knob', box: [[10, -1, -9], [11, 1, -7]], colour: [0, 0, 1] },
    ];
    const model = 'views:\n  close: { from: [0, 0, 1], look: button }\n  back: { from: [0.1, 0, -1], look: knob }\n';
    const { cues, camera, boxAt } = await told(`Now {device view close 0s} ${cue} look.`, { shapes, model });
    const { min, max } = boxAt('body', 0);
    for (let time = cues[1]!; time < cues[1]! + 2; time += 0.02) {
      const { position } = camera(time);
      expect(position.every((x, i) => x > min[i]! && x < max[i]!), `inside at ${time}`).toBe(false);
    }
  });
});

describe('the line of sight', () => {
  /** From the front: a lid, a board behind it, and a base behind that; a foot is out of the way below. */
  const shapes: BoxNode[] = [
    { name: 'lid', box: [[-10, -5, 4], [10, 5, 6]], colour: [1, 0, 0] },
    { name: 'board', box: [[-5, -3, -1], [5, 3, 1]], colour: [0, 1, 0] },
    { name: 'base', box: [[-10, -5, -6], [10, 5, -4]], colour: [0, 0, 1] },
    { name: 'foot', box: [[-10, -9, -6], [10, -8, 6]], colour: [1, 1, 1] },
  ];
  const clear = (state: State) => Object.fromEntries(Object.entries(state.parts).map(([name, part]) => [name, part.clear]));

  it('to a viewed Part is cleared of what is in front of it, and closes afterwards', async () => {
    const { cues, state } = await told('Now {device view front} and {board view} look at it for a good while and then {device view front} again.', { shapes });
    expect(clear(state(cues[1]!))).toEqual({ lid: 1, board: 1, base: 1, foot: 1 });
    const { lid, ...others } = clear(state(cues[1]! + 0.3));
    expect(lid).toBeGreaterThan(0.3);
    expect(lid).toBeLessThan(0.8);
    expect(others).toEqual({ board: 1, base: 1, foot: 1 });
    expect(clear(state(cues[1]! + 1)).lid).toBeLessThan(0.2);
    expect(clear(state(cues[2]! + 1))).toEqual({ lid: 1, board: 1, base: 1, foot: 1 });
  });

  it('opens before the camera gets there, and closes only once it has gone', async () => {
    const { cues, state } = await told('Now {device view front 0s} and {board view 2s} look at it for a good long while and then {device view front 2s} again.', { shapes });
    const lid = (after: number, cue: number) => clear(state(cues[cue]! + after))['lid']!;
    expect(lid(1.3, 1)).toBeLessThan(0.13);
    expect(lid(0.6, 2)).toBeLessThan(0.13);
    // Step by step, never by a jolt.
    for (const cue of [1, 2]) for (let t = 0; t < 2; t += 0.05) expect(Math.abs(lid(t + 0.05, cue) - lid(t, cue)), `${t} after Cue ${cue}`).toBeLessThan(0.07);
  });

  it('is whole or cleared at once by a view that takes no time, also with another move at the same moment', async () => {
    const { cues, state } = await told('{device view front 0s} {device explode 2s} It opens for a good while and {board view 0s} there.', { shapes });
    for (const after of [0, 0.5, 1, 2.5]) for (const part of Object.values(state(cues[0]! + after).parts)) expect(part.clear, `${after}`).toBe(1);
    for (const part of Object.values(state(cues[2]!).parts)) expect(part.clear).toBeGreaterThanOrEqual(0);
  });

  it('never lets the camera go through a Part that is still there', async () => {
    // On the way from the front to the back of the far block, past the near one.
    const near: BoxNode[] = [{ name: 'gate', box: [[-6, -6, 8], [6, 6, 9]], colour: [1, 0, 0] }, { name: 'block', box: [[-1, -1, -30], [1, 1, -28]], colour: [0, 1, 0] }];
    const { cues, state, boxAt } = await told('Now {device view front 0s} and {block view 2s} there.', { shapes: near });
    let closest = Infinity;
    for (let t = 0; t <= 2; t += 0.02) {
      const { camera, parts } = state(cues[1]! + t);
      const { min, max } = boxAt('gate', cues[1]! + t);
      const distance = Math.hypot(...camera.position.map((x, i) => Math.max(min[i]! - x, 0, x - max[i]!)));
      const share = distance / length(sub(camera.target, camera.position));
      closest = Math.min(closest, share);
      if (share < 0.12) expect(parts['gate']!.clear, `at ${t}`).toBe(0);
    }
    expect(closest).toBeLessThan(0.12);
  });

  /** A bar with a knob on its side, `length` deep and 10 wide and high, seen from its end. */
  const bar = (length: number): BoxNode[] => [
    { name: 'bar', box: [[-5, -5, -length], [5, 5, 0]], colour: [1, 1, 1] },
    { name: 'knob', box: [[5, -1, -20], [6, 1, -18]], colour: [1, 0, 0] },
  ];
  /** How clear a Part is from one Cue to a while later, failing if it ever jumps. */
  const smoothly = ({ state }: { state: (time: number) => State }, name: string, from: number, to: number) => {
    const all: number[] = [];
    for (let time = from - 0.01; time <= to; time += 0.01) all.push(state(time).parts[name]!.clear);
    all.slice(1).forEach((now, i) => expect(Math.abs(now - all[i]!), `${name} at ${(from + i * 0.01).toFixed(2)}`).toBeLessThan(0.15));
    return all;
  };

  it('keeps a long product whole that is seen from its end', async () => {
    for (const length of [100, 160, 320]) {
      const { cues, state } = await told('Now {device view front} look at it.', { shapes: bar(length) });
      for (const time of [0, cues[0]! + 0.5, cues[0]! + 1, cues[0]! + 5]) expect(clear(state(time)).bar, `${length} long, at ${time}`).toBe(1);
    }
  });

  it('closes and opens without a jump around what the camera leaves and what it goes to, also when cut short', async () => {
    const there = await told('Now {device view front 0s} and {knob view 2s} look at it for a good long while {device view front 2s} there.', { shapes: bar(320) });
    expect(smoothly(there, 'bar', there.cues[1]!, there.cues[1]! + 2.1).at(-1)).toBeLessThan(0.5);
    expect(smoothly(there, 'bar', there.cues[2]!, there.cues[2]! + 2.1).at(-1)).toBe(1);
    const hurried = await told('Now {device view front 0s} and {knob view 2s} look {device view front 2s} again {knob view 2s} there.', { shapes: bar(320) });
    expect(hurried.cues[3]! - hurried.cues[1]!).toBeLessThan(2);
    smoothly(hurried, 'bar', hurried.cues[1]!, hurried.cues[3]! + 2.1);
  });

  it('never lets the camera go through a Part on the way back to all of them', async () => {
    const shapes: BoxNode[] = [{ name: 'gate', box: [[-6, -6, 8], [6, 6, 9]], colour: [1, 0, 0] }, { name: 'block', box: [[-1, -1, -30], [1, 1, -28]], colour: [0, 1, 0] }];
    const { cues, state, boxAt } = await told('Now {device view front 0s} {block view 0s} and {device view front 2s} there.', { shapes });
    let closest = Infinity;
    for (let t = 0; t <= 2; t += 0.02) {
      const { camera, parts } = state(cues[2]! + t);
      const { min, max } = boxAt('gate', 0);
      const share = length(camera.position.map((x, i) => Math.max(min[i]! - x, 0, x - max[i]!)) as Vec3) / length(sub(camera.target, camera.position));
      closest = Math.min(closest, share);
      if (share < 0.12) expect(parts['gate']!.clear, `at ${t}`).toBe(0);
    }
    expect(closest).toBeLessThan(0.12);
    expect(state(cues[2]! + 2).parts['gate']!.clear).toBe(1);
  });

  it('is not blocked by a hidden Part, until that appears', async () => {
    // The strip alone hides too little of the board to matter; with the lid it is among what is in the way.
    const strip: BoxNode = { name: 'strip', box: [[-5, -0.5, 8], [5, 0.5, 9]], colour: [1, 1, 0] };
    const { cues, state } = await told('{lid hide 0s} {device view front 0s} Now {board view} look at it for a good while and {lid appear} there it is for a good while and {lid hide} gone.', { shapes: [...shapes, strip] });
    for (const time of [cues[2]! + 0.3, cues[2]! + 1, cues[3]!]) expect(clear(state(time)), `at ${time}`).toEqual({ lid: 1, board: 1, base: 1, foot: 1, strip: 1 });
    const shown = clear(state(cues[3]! + 1));
    expect(shown.lid).toBeLessThan(0.2);
    expect(shown.strip).toBeLessThan(0.2);
    expect(clear(state(cues[4]! + 1))).toEqual({ lid: 1, board: 1, base: 1, foot: 1, strip: 1 });
    smoothly({ state }, 'strip', cues[3]!, cues[3]! + 1);
  });

  it('is another from another side', async () => {
    const { cues, state } = await told('Now {device view back} and {board view} look at it for a good while and then {device orbit half} there.', { shapes });
    expect(clear(state(cues[1]! + 1))).toMatchObject({ lid: 1, board: 1, foot: 1 });
    expect(clear(state(cues[1]! + 1)).base).toBeLessThan(0.2);
    expect(clear(state(cues[2]! + 4))).toMatchObject({ base: 1, board: 1, foot: 1 });
    expect(clear(state(cues[2]! + 4)).lid).toBeLessThan(0.2);
  });

  it('goes through a Part that is around the viewed one, but a Part does not fade for what is in it', async () => {
    const nested: BoxNode[] = [{ name: 'case', box: [[-10, -5, -5], [10, 5, 5]], colour: [1, 1, 1] }, { name: 'motor', box: [[2, -2, -2], [6, 2, 2]], colour: [1, 0, 0] }];
    const { cues, state } = await told('Now {motor view} look at it for a good while and then {case view} there.', { shapes: nested });
    expect(clear(state(cues[0]! + 1)).case).toBeLessThan(0.2);
    expect(clear(state(cues[1]! + 1))).toEqual({ case: 1, motor: 1 });
  });

  it('leaves light alone: a Part that glows is not in the way', async () => {
    const lit = `parts:\n  lid: { from: [lid], material: glow }\n${VIEWS}`;
    const { cues, state } = await told('Now {device view front} and {board view} look at it.', { shapes, model: lit });
    expect(clear(state(cues[1]! + 1)).lid).toBe(1);
  });

  it('leaves alone a Part that xray lets one see through already', async () => {
    const { cues, state } = await told('Now {lid xray} {device view front} and {board view} look at it.', { shapes });
    expect(clear(state(cues[2]! + 1)).lid).toBe(1);
  });
});

describe('an Assembly that comes apart', () => {
  it('stays in the picture all the way, as large as fits', async () => {
    for (const stage of [[], ['area: { x: 0.7, y: 0, width: 0.2, height: 1 }']]) {
      const { cues, picture, names, boxAt, camera } = await told('Now {device explode} look at it for a good while and {device assemble} there.', { stage });
      const fills = (time: number) => Math.max(...names.map((name) => share(boxAt(name, time), picture(time))));
      for (let time = 0; time < cues[1]! + 3; time += 0.05) {
        expect(fills(time)).toBeGreaterThan(0.8);
        expect(fills(time)).toBeLessThan(0.95);
      }
      expect(length(sub(camera(cues[1]!).position, camera(cues[1]!).target))).toBeGreaterThan(1.1 * length(sub(camera(0).position, camera(0).target)));
      expect(camera(cues[1]! + 3)).toEqual(camera(0));
    }
  });

  it('has its Parts viewed where they are at that time', async () => {
    const { cues, state, camera, boxAt } = await told('Now {left view} look at it for a while and {device explode} there.');
    expect(state(cues[1]! + 3).parts['left']!.pose[12]).toBeLessThan(-0.05);
    for (const time of [cues[0]! + 1, cues[1]!, cues[1]! + 0.3, cues[1]! + 0.6, cues[1]! + 3]) {
      const { min, max } = boxAt('left', time);
      near(camera(time).target, min.map((low, i) => (low + max[i]!) / 2) as Vec3, 9);
    }
    const both = await told('Now {device explode} {left view} look at it and {device assemble} {device orbit left} there.');
    expectSmooth(both.camera, 0, both.cues[3]! + 3);
  });

  it('has a clear line of sight to a Part once nothing stands in front of it any more', async () => {
    const shapes: BoxNode[] = [
      { name: 'lid', box: [[-10, 9, -5], [10, 11, 5]], colour: [1, 0, 0] },
      { name: 'board', box: [[-10, -11, -5], [10, 8, 5]], colour: [0, 1, 0] },
      { name: 'screw', box: [[-1, 10, -1], [1, 11, 1]], colour: [0, 0, 1] },
    ];
    const { cues, state } = await told('Now {screw view} look at it for a good while and {device explode} there.', { shapes, model: '' });
    expect(state(cues[1]!).parts['lid']!.clear).toBeLessThan(0.2);
    expect(state(cues[1]! + 0.01).parts['lid']!.clear).toBeLessThan(0.2);
    expect(state(cues[1]! + 3).parts['lid']!.clear).toBe(1);
  });
});

describe('a point of the Assembly', () => {
  it('can be found in the picture without drawing it', async () => {
    const { picture, boxAt } = await told('Look.', { stage: ['area: { x: 0.5, y: 0.25, width: 0.5, height: 0.5 }'] });
    const { box, data } = picture(0);
    for (const corner of corners(boxAt('left', 0))) {
      const [x, y] = lands(corner, data.camera, box.width / box.height);
      const found = toArea(data.camera, box, corner)!;
      expect(found.x).toBeCloseTo(box.x + ((x + 1) / 2) * box.width, 6);
      expect(found.y).toBeCloseTo(box.y + ((1 - y) / 2) * box.height, 6);
    }
    const { position, target } = data.camera;
    expect(toArea(data.camera, box, target)!.depth).toBeCloseTo(length(sub(target, position)), 6);
    expect(toArea(data.camera, box, add(position, sub(position, target)))).toBeUndefined();
  });
});

describe('problems with views', () => {
  const cue = (cue: string, model = VIEWS) => problems({ model, beats: [`{ id: beat, say: ${JSON.stringify(`${cue} Look.`)} }`] });

  it('are named, with the closest view', async () => {
    expect(await cue('{device view frnt}')).toEqual(['scripts/device.yaml: beat "beat": Cue {device view}: unknown view "frnt"; did you mean "front"?']);
    expect(await cue('{device view underneath}')).toEqual([expect.stringMatching(/unknown view "underneath" \(views: front, back, side, top\)$/)]);
    expect(await cue('{device view front}', '')).toEqual([expect.stringMatching(/unknown view "front"; the Model has no "views" yet/)]);
    expect(await cue('{device view left}')).toEqual([expect.stringMatching(/"left" is a Part, not a view; write \{left view\}/)]);
    expect(await cue('{device view front slowly}')).toEqual([expect.stringMatching(/"slowly" is one word too many/)]);
  });

  it('include words that a Part\'s view and orbit do not take', async () => {
    expect(await cue('{left view front}')).toEqual([expect.stringMatching(/"front" is one word too many/)]);
    expect(await cue('{device orbit 90}')).toEqual([expect.stringMatching(/"90" is not something orbit takes; .*left or right.*quarter, half or full/)]);
    expect(await cue('{device orbit half full}')).toEqual([expect.stringMatching(/"full" is not something orbit takes/)]);
    expect(await cue('{device orbit half left 3s}')).toEqual([]);
  });

  it('are found in the Model: a Part that is not there, and no direction', async () => {
    expect(await problems({ model: 'views:\n  a: { from: [0, 0, 1], look: lefd }\n  b: { from: [0, 0, 1], look: engine }\n' })).toEqual([
      'models/device.yaml: views.a.look: no Part "lefd"; did you mean "left"?',
      'models/device.yaml: views.b.look: no Part "engine" (Parts: left, middle, right)',
    ]);
    expect(await problems({ model: 'views: { a: { from: [0, 0, 0] } }\n' })).toEqual([expect.stringMatching(/^models\/device\.yaml: views\.a\.from: .*direction/)]);
    expect(await problems({ model: 'views: { Front: { from: [0, 0, 1] } }\n' })).toEqual([expect.stringMatching(/^models\/device\.yaml: views\.Front: /)]);
  });
});

describe('a camera without perspective', () => {
  /** Two equal blocks, the left one far in front of the right one. From the front, 1 unit wide and 0.4 high in all. */
  const PAIR: BoxNode[] = [
    { name: 'near', box: [[-10, -4, 6], [-2, 4, 8]], colour: [0.8, 0.02, 0.02] },
    { name: 'far', box: [[2, -4, -8], [10, 4, -6]], colour: [0.02, 0.05, 0.8] },
  ];
  const flat = { shapes: PAIR, model: `perspective: false\n${VIEWS}` };

  /** The width and height in the picture of the face of a box towards a camera in front. */
  const frontSize = (box: Corners, { box: area, data }: { box: Box; data: State }) => {
    const [a, b] = [toArea(data.camera, area, box.min as Vec3)!, toArea(data.camera, area, [box.max[0], box.max[1], box.min[2]])!];
    return [b.x - a.x, a.y - b.y] as const;
  };

  it('shows equal Parts at different depths at the same size', async () => {
    const { picture, boxAt } = await told('{device view front 0s} Look.', flat);
    const [near_, far] = ['near', 'far'].map((name) => frontSize(boxAt(name, 1), picture(1)));
    // To a thousandth of their size, less than a pixel at 1080p; with perspective they differ by a fifth.
    expect(near_![0] / far![0]).toBeCloseTo(1, 2.7);
    expect(near_![1] / far![1]).toBeCloseTo(1, 2.7);
    // The whole takes up the share of the picture that it does with perspective.
    expect((near_![0] * 2.5) / picture(1).box.width).toBeCloseTo(0.86, 2);
  });
});

describe('a camera without perspective, moving', () => {
  const flat = { model: `perspective: false\n${VIEWS}` };

  /** No corner of a Part jumps in the picture from one moment to the next, in shares of its half height. */
  function expectSteady({ picture, boxAt, names }: Awaited<ReturnType<typeof told>>, from: number, to: number) {
    const at = (time: number) => {
      const { box, data } = picture(time);
      return names.flatMap((name) => corners(boxAt(name, time)).map((c) => lands(c, data.camera, box.width / box.height)));
    };
    let last = at(from);
    for (let time = from + 0.005; time <= to; time += 0.005) {
      const now = at(time);
      now.forEach(([x, y], i) => expect(Math.hypot(x - last[i]![0], y - last[i]![1]), `at ${time}`).toBeLessThan(0.05));
      last = now;
    }
  }

  it('turns the product round without standing back from it, and fades nothing for being near', async () => {
    const shown = await told('Now {device view side 0s} look, and {device orbit half 2s} round.', flat);
    const { cues, picture, state, boxAt, names } = shown;
    const start = cues[1]!;
    for (let time = start; time <= start + 2; time += 0.25) {
      for (const name of names) expect(state(time).parts[name]!.clear, `${name} at ${time}`).toBe(1);
      // What is shown keeps its size: the height of a block in the picture, which it has from every side.
      const { box, data } = picture(time);
      const { min, max } = boxAt('middle', time);
      const [x, z] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
      const pixels = toArea(data.camera, box, [x, min[1], z])!.y - toArea(data.camera, box, [x, max[1], z])!.y;
      const { box: then, data: before } = picture(start);
      const tall = toArea(before.camera, then, [x, min[1], z])!.y - toArea(before.camera, then, [x, max[1], z])!.y;
      expect(pixels / tall, `at ${time}`).toBeGreaterThan(0.5);
    }
    expectSteady(shown, start - 0.1, start + 2.1);
  });

  it('goes up to a Part, fades what is before it, and labels it where it is drawn', async () => {
    const shown = await told('Now {device view side 0s} look at {left view} this {left label} one.', flat);
    const { cues, picture, state, boxAt, names } = shown;
    const after = cues.at(-1)! + 2;
    expect(state(after).parts['right']!.clear).toBeLessThan(0.2);
    expect(state(after).parts['left']!.clear).toBe(1);
    // Seen from the side, the block is as high as it is deep, and takes up the share a viewed Part does.
    expect(share(boxAt('left', after), picture(after))).toBeCloseTo(0.6, 2);
    expectSteady(shown, cues[1]! - 0.1, after);
    expect(names).toContain('left');
  });
});
