/** What else follows a Part that a Movement turns and sizes, without a browser (seam A): the camera, what fades, labels, Shells and the Part sheet. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Box } from '../src/display/list.ts';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { project as toArea, type Camera } from '../plugins/3d/src/camera.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import { boxGlb, turnedBy, type Animation, type BoxNode, type Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-movement-everywhere-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (options: AssemblyProject) => loadVoicedProject(assemblyProject(join(work, String(made++)), options), { openEngine: async () => expect.fail('opened a voice engine') });
const problems = (options: AssemblyProject) => load(options).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

const WHITE: Vec3 = [1, 1, 1];
const Z: Vec3 = [0, 0, 1];
type State = { camera: Camera; around?: Corners; parts: Record<string, { pose: number[]; clear: number }> };
type Corners = { min: Vec3; max: Vec3 };

/** An animation of one node that turns it evenly around an axis, by this many degrees in this many seconds. */
const spin = (node: string, degrees: number, seconds: number, axis: Vec3 = Z): Animation => {
  const count = Math.ceil(Math.abs(degrees) / 90);
  const times = Array.from({ length: count + 1 }, (_, i) => (i * seconds) / count);
  return { name: 'spin', channels: [{ node, path: 'rotation', times, values: times.map((_, i) => turnedBy(axis, (i * degrees) / count)) }] };
};

/** A Script of one Beat: what its picture shows at any time, and when each Cue fires. */
async function told(shapes: readonly BoxNode[], animations: readonly Animation[], text: string, model = '') {
  const { project } = await load({ shapes: boxGlb(shapes, animations), model, beats: [`{ id: beat, say: ${JSON.stringify(text)}, hold: 20s }`] });
  const layers = layerRenderer(project.scene);
  const picture = (time: number) => layers(time).find((l): l is PictureLayer => l.kind === 'picture')! as { box: Box; data: State };
  const { parts } = project.scene.models['device'] as { parts: { name: string; box: Corners }[] };
  /** The corners of a Part's box, where the Part is at a time. */
  const cornersAt = (name: string, time: number): Vec3[] => {
    const { min, max } = parts.find((part) => part.name === name)!.box;
    const m = picture(time).data.parts[name]!.pose;
    return [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z) => [0, 1, 2].map((i) => m[i]! * x + m[4 + i]! * y + m[8 + i]! * z + m[12 + i]!) as Vec3)));
  };
  /** How far out in the picture these Parts are, 1 at its edge. */
  const reach = (time: number, names = parts.map(({ name }) => name)) => {
    const { box, data } = picture(time);
    const seen = names.flatMap((name) => cornersAt(name, time)).map((corner) => toArea(data.camera, box, corner)!);
    return Math.max(...seen.map(({ x, y }) => Math.max(Math.abs(x - box.x - box.width / 2) / (box.width / 2), Math.abs(y - box.y - box.height / 2) / (box.height / 2))));
  };
  const beat = project.scene.timeline.chapters[0]!.beats[0]!;
  /** Where the leader line of each label starts, by the label's words. */
  const labels = (time: number): Record<string, [number, number]> =>
    Object.fromEntries([...(layers(time).at(-1) as { svg: string }).svg.matchAll(/<g data-etoki-role="part-label"[^>]*>.*?<polyline points="([\d.-]+),([\d.-]+) .*?<text[^>]*>(.*?)<\/text>/g)].map(([, x, y, text]) => [text!, [Number(x), Number(y)]]));
  return { layers, labels, picture, cornersAt, reach, state: (time: number) => picture(time).data, cues: beat.cues.map((cue) => cue.time) };
}

const FPS = 60;
const during = (from: number, to: number) => Array.from({ length: Math.round((to - from) * FPS) + 1 }, (_, i) => from + i / FPS);
/** How far the camera stands for what it shows: its distance, or without perspective how much it takes in. */
const sizeOf = ({ position, target, fov }: Camera) => Math.hypot(...position.map((x, i) => x - target[i]!)) * Math.tan((fov * Math.PI) / 360);
/** What a viewer notices of a camera, in shares of the picture: where it looks, from which side, and how large things are. */
const seenBy = (camera: Camera): number[] => {
  const away = camera.position.map((x, i) => x - camera.target[i]!);
  const size = sizeOf(camera);
  return [...camera.target.map((x) => x / size), ...away.map((x) => x / Math.hypot(...away)), Math.log(size)];
};
/** The camera has no jolt: its pace never changes all at once, as it does where it stops dead or turns back. Looked at many times a frame, for there a pace that only changes fast hardly changes at all. */
function expectCalm(camera: (time: number) => Camera, from: number, to: number) {
  const views = Array.from({ length: Math.round((to - from) * 480) + 1 }, (_, i) => seenBy(camera(from + i / 480)));
  const paces = views.slice(1).map((view, i) => view.map((x, k) => x - views[i]![k]!));
  const most = Math.max(...paces.map((pace) => Math.hypot(...pace)));
  expect(most * 8, 'what it moves in a frame at most').toBeLessThan(0.15);
  paces.slice(1).forEach((pace, i) => expect(Math.hypot(...pace.map((x, k) => x - paces[i]![k]!)), `the change of its pace after ${(i + 1) / 480} s`).toBeLessThan(Math.max(1e-4, most / 10)));
}

/** A cart, 40 wide, with a wheel (a ball) that sticks out in front of it and below. */
const CART: BoxNode[] = [
  { name: 'body', box: [[-20, 0, -5], [20, 8, 5]], colour: WHITE },
  { name: 'wheel', translation: [14, 0, 6], ball: true, box: [[-6, -6, -1], [6, 6, 1]], colour: WHITE },
];
/** A post with a blade on it, 30 long and flat, that sweeps far above the post and below it when it goes round. */
const FAN: BoxNode[] = [
  { name: 'post', box: [[-3, -4, -3], [3, 4, 0]], colour: WHITE },
  { name: 'blade', box: [[-15, -1, 0], [15, 1, 1]], colour: WHITE },
];
const FLAT = 'views: { front: { from: [0, 0, 1] }, side: { from: [1, 0.2, 0.4] } }\n';

describe('the camera while a Movement plays', () => {
  it('stands still while a round Part spins in place', async () => {
    const { state, cues: [start] } = await told(CART, [spin('wheel', 1080, 3)], 'Now {device play spin} look at this.');
    const [first, ...more] = during(start!, start! + 3).map((time) => seenBy(state(time).camera));
    for (const view of more) expect(Math.hypot(...view.map((x, i) => x - first![i]!))).toBeLessThan(0.02);
    expect(state(start! + 3).camera).toEqual(state(start!).camera);
  });

  it.each([['with perspective', ''], ['without', 'perspective: false\n']])('stands back once from a Part that reaches further as it spins, however often, %s', async (_, perspective) => {
    const { state, reach, cues: [, start] } = await told(FAN, [spin('blade', 1440, 4)], '{device view front 0s} Now {device play spin} look at this.', FLAT + perspective);
    const times = during(start! - 0.2, start! + 4.2);
    for (const time of times) expect(reach(time), `at ${time - start!}`).toBeLessThan(1);
    const cameras = times.map((time) => state(time).camera);
    expectCalm((time) => state(time).camera, start! - 0.2, start! + 4.2);
    // Not further than it takes: at its highest, the blade nearly fills what it may of the picture.
    expect(Math.max(...during(start! + 1, start! + 3).map((time) => reach(time)))).toBeGreaterThan(0.75);
    // Out and in again, once: not with every turn.
    const sizes = cameras.map(sizeOf);
    const ways = sizes.slice(1).map((size, i) => Math.sign(Math.round((size - sizes[i]!) * 1e7))).filter((way) => way !== 0);
    expect(ways.filter((way, i) => way !== ways[i - 1])).toEqual([1, -1]);
    expect(sizes.at(-1)).toBeCloseTo(sizes[0]!, 6);
  });

  /** A chest with a lid as wide as it, which opens by a third of a turn on its hinge at the back, far up. */
  const CHEST: BoxNode[] = [
    { name: 'chest', box: [[-10, 0, -10], [10, 10, 10]], colour: WHITE },
    { name: 'lid', translation: [0, 10, -10], box: [[-10, 0, 0], [10, 2, 20]], colour: WHITE },
  ];
  it('goes evenly from what its start takes up to what its end does, and back', async () => {
    const { state, reach, cues: [start, back] } = await told(CHEST, [{ ...spin('lid', -110, 2, [1, 0, 0]), name: 'open' }], 'Now {device play open} look at this for quite some time, until all of it has been seen well enough, {device play open back} again.');
    expect(state(start! - 0.1).camera).toEqual(state(start!).camera);
    for (const [from, to] of [[start!, start! + 2], [back!, back! + 2]] as const) {
      expectCalm((time) => state(time).camera, from - 0.1, to + 0.1);
      for (const time of during(from, to)) expect(reach(time)).toBeLessThan(1);
    }
    // Framed as it is at rest: as large as the picture lets it be.
    expect(reach(start! + 3)).toBeCloseTo(0.86, 1);
    // Upwards all the way, never down again.
    const heights = during(start!, start! + 2).map((time) => state(time).camera.target[1]);
    heights.slice(1).forEach((height, i) => expect(height).toBeGreaterThanOrEqual(heights[i]!));
    expect(state(back! + 2).camera).toEqual(state(start!).camera);
  });

  it.each([['with perspective', ''], ['without', 'perspective: false\n']])('comes back in as soon as the Movement lets it, not only at its end, %s', async (_, perspective) => {
    // Out and back within the first third; what comes after is small.
    const late: Animation = { name: 'pull', channels: pull([0, 0.6, 1.2, 2]).channels.concat({ node: 'core', path: 'rotation', times: [0, 6], values: [[0, 0, 0, 1], turnedBy(Z, 10)] }) };
    const { state, reach, cues: [, start] } = await told(PULLED, [late], '{device view front 0s} Now {device play pull} look at this.', `${FLAT}${perspective}`);
    for (const time of during(start!, start! + 6)) expect(reach(time)).toBeLessThan(1);
    expectCalm((time) => state(time).camera, start! - 0.1, start! + 6.1);
    // Two thirds through, it is more than half way back.
    const sizes = during(start!, start! + 6).map((time) => sizeOf(state(time).camera));
    expect(sizes[4 * FPS]).toBeLessThan((Math.max(...sizes) + sizes.at(-1)!) / 2);
  });

  it.each([['with perspective', ''], ['without', 'perspective: false\n']])('has no jolt either where a view or an orbit begins or ends meanwhile, %s', async (_, perspective) => {
    const { state, reach, cues: [, start, , orbit] } = await told(FAN, [spin('blade', 720, 8)], '{device view front 0s} Now {device play spin} look at {device view side} this for some {device orbit left half 3s} time.', FLAT + perspective);
    expectCalm((time) => state(time).camera, start! - 0.1, Math.max(start! + 8, orbit! + 3) + 0.2);
    for (const time of during(start!, start! + 9)) expect(reach(time), `at ${time - start!}`).toBeLessThan(1);
  });

  /** A case as long as the picture is wide, with a lid on it that opens by more than a quarter turn. */
  const CASE: BoxNode[] = [
    { name: 'case', box: [[-10, 0, -5], [10, 2, 5]], colour: WHITE },
    { name: 'lid', translation: [-10, 2, 0], box: [[0, 0, -5], [20, 2, 5]], colour: WHITE },
  ];
  it.each([
    ['a view', '{device view side 3s} look'],
    ['an orbit', '{device orbit half} look'],
    ['a view that cut short another', '{device orbit half} look {device view side 3s} well'],
    ['the way to a Part', '{lid view 3s} look'],
    ['the way back from a Part', '{lid view 0s} look {device view 3s} well'],
  ].flatMap(([name, says]) => ['', 'perspective: false\n'].map((model) => [name!, model === '' ? 'with perspective' : 'without', says!, model] as const)))('stays in the picture, without a jolt, where it begins during %s, %s', async (_, __, says, model) => {
    const { state, reach, cues } = await told(CASE, [{ ...spin('lid', 100, 0.8), name: 'open' }], `{device view front 0s} Now ${says} {device play open} at this.`, FLAT + model);
    const start = cues.at(-1)!;
    for (const time of during(start, start + 5)) expect(reach(time, says.startsWith('{lid view 3s') ? ['lid'] : undefined), `at ${time - start}`).toBeLessThan(1);
    expectCalm((time) => state(time).camera, start - 0.1, start + 5);
  });

  /** A core, with a pin that goes far up and a drawer that comes far out to the front, and both back in. */
  const PULLED: BoxNode[] = [
    { name: 'core', box: [[-10, -10, -10], [10, 10, 10]], colour: WHITE },
    { name: 'pin', box: [[-2, -8, -2], [2, 8, 2]], colour: WHITE },
    { name: 'drawer', box: [[-2, -2, -8], [2, 2, 8]], colour: WHITE },
  ];
  const pull = (times: number[]): Animation => ({ name: 'pull', channels: [['pin', [0, 30, 0]] as const, ['drawer', [0, 0, 30]] as const].map(([node, out]) => ({ node, path: 'translation', times, values: times.map((_, i) => (i === 0 || i === times.length - 1 ? [0, 0, 0] : [...out])) })) });

  /** The blade goes up by its own length and back down, at these times. */
  const up = (times: number[], interpolation: 'LINEAR' | 'STEP' = 'LINEAR'): Animation => ({ name: 'pop', channels: [{ node: 'blade', path: 'translation', times, values: times.map((_, i) => (i === 0 || i === times.length - 1 ? [0, 0, 0] : [0, 30, 0])), interpolation }] });
  it.each([
    ['in a tenth of a second of a long Movement', up([0, 0.1, 29, 30]), 30],
    ['in no time in the middle, and back in none at the end', up([0, 4, 8], 'STEP'), 8],
    ['and back within a tenth of a second', up([0, 0.05, 0.1, 6]), 6],
  ].flatMap(([name, animation, length]) => ['', 'perspective: false\n'].map((model) => [name, model === '' ? 'with perspective' : 'without', animation, length, model] as [string, string, Animation, number, string])))('does not back off from a Part that goes out %s, %s', async (_, __, animation, length, model) => {
    const { state, reach, cues: [, start] } = await told(FAN, [animation], '{device view front 0s} Now {device play pop} look at this.', FLAT + model);
    // The blade gets 31 above what the camera looks at, whose longest side, 30, is 1, and that is to be 0.86 of half the picture: 1.2, and a sixth more to get there calmly.
    const most = Math.max(...during(start!, start! + length).map((time) => sizeOf(state(time).camera)));
    expect(most).toBeLessThan((31 / 30 / 0.86) * 1.2);
    // It may be outside while the camera catches up, but no longer than that takes.
    expect(during(start!, start! + length).filter((time) => reach(time) >= 1).length / FPS).toBeLessThan(0.25);
    expectCalm((time) => state(time).camera, start! - 0.1, start! + length + 0.1);
  });

  it.each([['with perspective', ''], ['without', 'perspective: false\n']])('from a corner, stands back for the Parts, not for the empty space between them, %s', async (_, perspective) => {
    const { reach, cues: [, start] } = await told(PULLED, [pull([0, 1.5, 2.5, 4])], '{device view corner 0s} Now {device play pull} look at this.', `views: { corner: { from: [1, 1, 1] } }\n${perspective}`);
    const reached = during(start!, start! + 4).map((time) => reach(time));
    expect(Math.max(...reached)).toBeLessThan(1);
    // At its furthest, all of it takes up about as much of the picture as when it stands still.
    expect(Math.max(...reached.slice(1.5 * FPS, 2.5 * FPS))).toBeGreaterThan(0.8);
  });

  it('follows one Part in view alike', async () => {
    const { state, reach, cues: [, start] } = await told(FAN, [spin('blade', 1080, 4)], '{blade view 0s} Now {device play spin} look at this.', FLAT);
    expectCalm((time) => state(time).camera, start! - 0.1, start! + 4.1);
    for (const time of during(start!, start! + 4)) expect(reach(time, ['blade'])).toBeLessThan(1);
  });
});

/** A small core, a plate in front of it that turns out of the way in its own plane, and an arm above both that comes down to a slant beside the core. */
const COVERED: BoxNode[] = [
  { name: 'core', box: [[-2, -2, -2], [2, 2, 2]], colour: WHITE },
  { name: 'plate', translation: [-6, 6, 6], box: [[0, -12, 0], [12, 0, 1]], colour: WHITE },
  { name: 'arm', translation: [-15, 8, 8], box: [[0, 0, 0], [30, 1, 1]], colour: WHITE },
];
const UNCOVER: Animation = { name: 'uncover', channels: [...spin('plate', 90, 2).channels, ...spin('arm', -45, 2).channels] };

/** How often a number turns back, but for the tiniest steps. */
const turnsBack = (values: readonly number[]) => values.slice(1).map((value, i) => Math.sign(Math.round((value - values[i]!) * 1e5))).filter((way) => way !== 0).filter((way, i, ways) => i > 0 && way !== ways[i - 1]).length;

describe('beside a Part that spins', () => {
  it('the floor and the light keep room for all of it, and go down and up only once', async () => {
    const { state, cornersAt, cues: [, start] } = await told(FAN, [spin('blade', 1440, 4)], '{device view front 0s} Now {device play spin} look at this.', FLAT);
    const times = during(start!, start! + 3.99);
    for (const time of times) {
      const { min, max } = state(time).around!;
      for (const corner of cornersAt('blade', time)) corner.forEach((x, i) => {
        expect(x).toBeGreaterThan(min[i]! - 1e-5);
        expect(x).toBeLessThan(max[i]! + 1e-5);
      });
    }
    expect(turnsBack(times.map((time) => state(time).around!.min[1]))).toBeLessThanOrEqual(3);
    expect(state(start! + 4)).not.toHaveProperty('around');
  });

  it('labels make room for it once', async () => {
    const { layers, cues: [, , start] } = await told([FAN[0]!, { ...FAN[1]!, translation: [0, 0, -5] }], [spin('blade', 1440, 4)], '{device view front 0s} {post label 0s} Now {device play spin} look at this.', FLAT);
    const boxes = during(start! - 0.1, start! + 4.1).map((time) => /data-etoki-role="part-label".*?<rect x="([\d.-]+)" y="([\d.-]+)"/.exec((layers(time).at(-1) as { svg: string }).svg)!.slice(1).map(Number) as [number, number]);
    // That of the post, which does not move and is not covered.
    for (const axis of [0, 1] as const) boxes.slice(1).forEach((box, i) => expect(Math.abs(box[axis] - boxes[i]![axis]), `frame ${i}`).toBeLessThan(8));
    expect(turnsBack(boxes.map(([, y]) => y))).toBeLessThanOrEqual(3);
  });
});

describe('what stands in front of a Part', () => {
  it('is judged by where a Movement has put it, not by the box around it', async () => {
    const { state, cues: [, , start] } = await told(COVERED, [UNCOVER], '{device view front 0s} {core view 0s} Now {device play uncover} look at this.', FLAT);
    const clear = (time: number) => Object.fromEntries(Object.entries(state(time).parts).map(([name, part]) => [name, part.clear]));
    expect(clear(start!)).toEqual({ core: 1, plate: expect.closeTo(0.12, 5), arm: 1 });
    expect(clear(start! + 2.1)).toEqual({ core: 1, plate: 1, arm: 1 });
  });

  it('hides a Part from its label only where it really is, and a label points at the moved Part', async () => {
    const { labels, picture, cornersAt, cues: [, , start] } = await told(COVERED, [UNCOVER], '{device view front 0s} {device label 0s} Now {device play uncover} look at this.', FLAT);
    expect(Object.keys(labels(start!)).sort()).toEqual(['arm', 'plate']);
    const after = labels(start! + 2.1);
    expect(Object.keys(after).sort()).toEqual(['arm', 'core', 'plate']);
    for (const name of ['arm', 'core', 'plate']) {
      const corners = cornersAt(name, start! + 2.1);
      const middle = [0, 1, 2].map((i) => corners.reduce((sum, corner) => sum + corner[i]!, 0) / 8) as Vec3;
      const { box, data } = picture(start! + 2.1);
      const { x, y } = toArea(data.camera, box, middle)!;
      expect(Math.hypot(after[name]![0] - x, after[name]![1] - y), name).toBeLessThan(1);
    }
  });
});

describe('a Shell that a Movement turns', () => {
  /** A long case with a chip in it; it turns up around its left end and leaves the chip behind, in the corner of the box around it. */
  const CASED: BoxNode[] = [
    { name: 'chip', box: [[2, -1, -1], [4, 1, 1]], colour: WHITE },
    { name: 'case', translation: [-15, 0, 0], box: [[0, -2, -2], [30, 2, 2]], colour: WHITE },
  ];
  const wrong = (say: string) => problems({ shapes: boxGlb(CASED, [{ ...spin('case', 45, 1), name: 'open' }]), model: 'parts: { case: { from: [case], keep: shell } }\n', beats: ['{ id: open, say: "{device play open} Look at this.", hold: 1s }', `{ id: beat, say: "${say}", hold: 1s }`] });

  it('hides what is inside it only until it has moved away', async () => {
    expect(await wrong('Look at the {chip highlight} chip.')).toEqual([]);
    expect(await wrong('Look at the {device play open back} {chip highlight} chip.')).toEqual([expect.stringMatching(/"chip", which is inside the Shell "case"/)]);
  });
});
