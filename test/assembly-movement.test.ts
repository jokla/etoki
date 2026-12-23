/** Movements: motion that an Assembly's file carries, played by a Cue, without a browser (seam A). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { animationEnds, layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import { boxGlb, turnedBy, type Animation, type BoxNode, type Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-movement-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (options: AssemblyProject) => loadVoicedProject(assemblyProject(join(work, String(made++)), options), { openEngine: async () => expect.fail('opened a voice engine') });
const problems = (options: AssemblyProject) => load(options).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

const WHITE: Vec3 = [1, 1, 1];
const Z: Vec3 = [0, 0, 1];

/**
 * A case, 20 long and 2 high, with a lid of the same size on it that hangs on its upper left edge. Together they are
 * 20 × 4 × 10, so in Assembly units the hinge is at (-0.5, 0) and the lid's upper right edge at (0.5, 0.1).
 */
const CASE: BoxNode[] = [
  { name: 'case', box: [[-10, 0, -5], [10, 2, 5]], colour: WHITE },
  { name: 'lid', translation: [-10, 2, 0], box: [[0, 0, -5], [20, 2, 5]], colour: WHITE },
];
/** The lid goes up a quarter turn in two seconds. */
const OPEN: Animation = { name: 'open', channels: [{ node: 'lid', path: 'rotation', times: [0, 2], values: [[0, 0, 0, 1], turnedBy(Z, 90)] }] };

const say = (text: string) => [`{ id: beat, say: ${JSON.stringify(text)}, hold: 9s }`];

/** A Script of one Beat: where a point of a Part, as the closed Assembly has it, is at a time, and when the Cues fire. */
async function told(shapes: readonly BoxNode[], animations: readonly Animation[], text: string, model = '') {
  const { project } = await load({ shapes: boxGlb(shapes, animations), model, beats: say(text) });
  const layers = layerRenderer(project.scene);
  const beat = project.scene.timeline.chapters[0]!.beats[0]!;
  const at = (time: number, part: string, [x, y, z]: Vec3): Vec3 => {
    const { parts } = layers(time).find((l): l is PictureLayer => l.kind === 'picture')!.data as { parts: Record<string, { pose: number[] }> };
    const m = parts[part]!.pose;
    // Column by column.
    return [0, 1, 2].map((i) => m[i]! * x + m[4 + i]! * y + m[8 + i]! * z + m[12 + i]!) as Vec3;
  };
  return { at, cues: beat.cues.map((cue) => cue.time), ends: animationEnds(project.scene).get(beat.id)! };
}

const near = (point: Vec3, digits = 4) => point.map((x) => expect.closeTo(x, digits));
/** The lid's upper right edge, closed. */
const EDGE: Vec3 = [0.5, 0.1, 0.25];

describe('a Movement', () => {
  it('turns a Part as the file does, at its own pace, and leaves it at its end', async () => {
    const { at, cues: [start], ends } = await told(CASE, [OPEN], 'Now {device play open} look at this.');
    expect(at(start! - 0.1, 'lid', EDGE)).toEqual(EDGE);
    expect(at(start!, 'lid', EDGE)).toEqual(EDGE);
    // An eighth of a turn around the hinge: (1, 0.1) from it becomes (0.9, 1.1) / √2.
    expect(at(start! + 1, 'lid', EDGE)).toEqual(near([-0.5 + 0.9 * Math.SQRT1_2, 1.1 * Math.SQRT1_2, 0.25]));
    for (const time of [2, 5]) expect(at(start! + time, 'lid', EDGE)).toEqual(near([-0.6, 1, 0.25]));
    expect(at(start! + 1, 'case', EDGE)).toEqual(EDGE);
    expect(ends - start!).toBeCloseTo(2, 6);
  });

  it('plays backwards, and in the time that the Cue gives', async () => {
    const words = 'look at this for quite some time, until all of it is open, and has been seen well enough,';
    const { at, cues: [open, close], ends } = await told(CASE, [OPEN], `Now {device play open 1s} ${words} and then {device play open back 4s} look.`);
    const eighth = near([-0.5 + 0.9 * Math.SQRT1_2, 1.1 * Math.SQRT1_2, 0.25]);
    expect(at(open! + 0.5, 'lid', EDGE)).toEqual(eighth);
    for (const time of [open! + 1, close!]) expect(at(time, 'lid', EDGE)).toEqual(near([-0.6, 1, 0.25]));
    expect(at(close! + 2, 'lid', EDGE)).toEqual(eighth);
    // Exactly, so that the picture is the same as before.
    expect(at(close! + 4, 'lid', EDGE)).toEqual(EDGE);
    expect(ends - close!).toBeCloseTo(4, 6);
    // The words after the name can come either way round.
    expect((await told(CASE, [OPEN], `Now {device play open 1s} ${words} and then {device play open 4s back} look.`)).at(close! + 2, 'lid', EDGE)).toEqual(eighth);
  });

  it('is there at once when it is given no time', async () => {
    const { at, cues: [start] } = await told(CASE, [OPEN], '{device play open 0s} Look at this.');
    expect(at(start!, 'lid', EDGE)).toEqual(near([-0.6, 1, 0.25]));
  });

  it('moves a Part, sizes it, and does so to all the shapes in it, whatever the units and the place of the file', async () => {
    // A cart 40 long, far from the origin, whose wheel (a rim and a tyre) goes 10 to the right and shrinks to half around its hub.
    const cart: BoxNode[] = [
      { name: 'body', box: [[100, 50, 0], [140, 60, 10]], colour: WHITE },
      { name: 'wheel', translation: [110, 45, 5], children: [{ name: 'rim', box: [[-2, -2, -1], [2, 2, 1]], colour: WHITE }, { name: 'tyre', translation: [0, 0, 2], box: [[-5, -5, -1], [5, 5, 1]], colour: [0, 0, 0] }] },
    ];
    const { at, cues: [start] } = await told(cart, [{ name: 'roll', channels: [{ node: 'wheel', path: 'translation', times: [0, 1], values: [[110, 45, 5], [120, 45, 5]] }, { node: 'wheel', path: 'scale', times: [0, 1], values: [[1, 1, 1], [0.5, 0.5, 0.5]] }] }], '{device play roll} Look at this.');
    // In Assembly units a length of 40 is 1 and the middle, (120, 50, 5), is the origin.
    expect(at(start! + 1, 'wheel', [-0.25, -0.125, 0])).toEqual(near([0, -0.125, 0]));
    expect(at(start! + 1, 'wheel', [-0.125, 0, 0.05])).toEqual(near([0.0625, -0.0625, 0.025]));
    expect(at(start! + 0.5, 'wheel', [-0.125, 0, 0.05])).toEqual(near([-0.125 + 0.75 * 0.125, -0.125 + 0.75 * 0.125, 0.0375]));
  });

  it('turns the right way in a file whose z is up', async () => {
    const lying = CASE.map(({ translation: [x, y, z] = [0, 0, 0], box, ...node }): BoxNode => ({ ...node, translation: [x, -z, y], box: [[box![0][0], -box![1][2], box![0][1]], [box![1][0], -box![0][2], box![1][1]]] }));
    const { at, cues: [start] } = await told(lying, [{ name: 'open', channels: [{ node: 'lid', path: 'rotation', times: [0, 2], values: [[0, 0, 0, 1], turnedBy([0, -1, 0], 90)] }] }], '{device play open} Look at this.', 'up: z\n');
    expect(at(start! + 2, 'lid', EDGE)).toEqual(near([-0.6, 1, 0.25]));
  });

  it('sizes a Part along its own axes, however it stands in the file', async () => {
    // A bar along the diagonal of the x and y axes that gets twice as long, from its middle.
    const bar: BoxNode[] = [{ name: 'base', box: [[-10, -10, -1], [10, 10, 0]], colour: WHITE }, { name: 'bar', rotation: turnedBy(Z, 45), box: [[-2, -1, 0], [2, 1, 1]], colour: WHITE }];
    const { at, cues: [start] } = await told(bar, [{ name: 'stretch', channels: [{ node: 'bar', path: 'scale', times: [0, 1], values: [[1, 1, 1], [2, 1, 1]] }] }], '{device play stretch} Look at this.');
    expect(at(start! + 1, 'bar', [0.1, 0.1, 0])).toEqual(near([0.2, 0.2, 0]));
    expect(at(start! + 1, 'bar', [-0.1, 0.1, 0])).toEqual(near([-0.1, 0.1, 0]));
  });

  it('follows nodes that move inside others, and more than a full turn, all the way', async () => {
    // A wheel hangs from an arm of 8 and turns the other way, so that its spokes never turn; the arm goes round twice.
    const ride: BoxNode[] = [{ name: 'post', box: [[-10, -10, -1], [10, 10, 0]], colour: WHITE }, { name: 'arm', children: [{ name: 'car', translation: [8, 0, 0], box: [[-1, -1, 0], [1, 1, 1]], colour: WHITE }] }];
    const times = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const turns = (degrees: number) => times.map((i) => turnedBy(Z, i * degrees));
    const { at, cues: [start] } = await told(ride, [{ name: 'round', channels: [{ node: 'arm', path: 'rotation', times, values: turns(90) }, { node: 'car', path: 'rotation', times, values: turns(-90) }] }], '{device play round} Look at this.', 'parts: { car: { from: [car] } }\n');
    for (let t = 0; t <= 8; t += 0.13) {
      const [cos, sin] = [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)];
      expect(at(start! + t, 'car', [0.45, 0.05, 0])).toEqual(near([0.4 * cos + 0.05, 0.4 * sin + 0.05, 0], 3.5));
    }
  });

  it('keeps steps and curves, and begins where the animation does', async () => {
    const slide = (interpolation: 'STEP' | 'CUBICSPLINE', values: number[][]): Animation => ({ name: 'open', channels: [{ node: 'lid', path: 'translation', times: [0.5, 1.5], values, interpolation }] });
    const [from, to, still] = [[-10, 2, 0], [-10, 12, 0], [0, 0, 0]];
    const step = await told(CASE, [slide('STEP', [from, to])], '{device play open} Look at this.');
    expect(step.at(step.cues[0]! + 0.98, 'lid', EDGE)).toEqual(near(EDGE));
    expect(step.at(step.cues[0]! + 1, 'lid', EDGE)).toEqual(near([0.5, 0.6, 0.25]));
    const curve = await told(CASE, [slide('CUBICSPLINE', [still, from, still, still, to, still])], '{device play open} Look at this.');
    // Slow at both ends: 3p² - 2p³.
    for (const [time, share] of [[0.25, 0.15625], [0.5, 0.5], [0.9, 0.972]] as const) expect(curve.at(curve.cues[0]! + time, 'lid', EDGE)).toEqual(near([0.5, 0.1 + 0.5 * share, 0.25]));
  });

  it('is called by an id, as Parts are, and only what it moves is kept', async () => {
    const { project } = await load({ shapes: boxGlb(CASE, [{ ...OPEN, name: 'Open Lid' }, { channels: OPEN.channels }]), beats: say('{device play open-lid} Look.') });
    const { movements } = project.scene.models['device'] as { movements: Record<string, { length: number; parts: object }> };
    expect(Object.keys(movements)).toEqual(['open-lid', 'movement']);
    expect(movements['open-lid']).toMatchObject({ length: 2, parts: { lid: { times: [0, 2] } } });
    expect(Object.keys(movements['open-lid']!.parts)).toEqual(['lid']);
  });

  it('can have any number of key times, as recorded motion does', async () => {
    // Forty minutes at 60 a second: more than a function takes as arguments. The lid shakes, so that none of the first ones can be left out.
    const times = Array.from({ length: 150_000 }, (_, i) => i / 60);
    const recorded: Animation = { name: 'recorded', channels: [{ node: 'lid', path: 'rotation', times, values: times.map((_, i) => turnedBy(Z, i > 6000 ? 0 : 5 * Math.abs((i % 4) - 2) % 10)) }] };
    const { at, cues: [start] } = await told(CASE, [OPEN, recorded], 'Now {device play open} look at this.');
    expect(at(start! + 2, 'lid', EDGE)).toEqual(near([-0.6, 1, 0.25]));
    const { at: then, cues: [begin] } = await told(CASE, [recorded], 'Now {device play recorded} look at this.');
    const [x, y] = [Math.cos(Math.PI / 36), Math.sin(Math.PI / 36)];
    // An odd key time, at which it is 5 degrees up.
    expect(then(begin! + 4001 / 60, 'lid', EDGE)).toEqual(near([-0.5 + x - 0.1 * y, y + 0.1 * x, 0.25]));
  });

  it('is not in what is prepared from a file that has none', async () => {
    const { project } = await load({ shapes: CASE });
    expect(project.scene.models['device']).not.toHaveProperty('movements');
  });
});

describe('a Cue to play', () => {
  const wrong = (text: string, animations: readonly Animation[] = [OPEN], shapes: readonly BoxNode[] = CASE, model = '') => problems({ shapes: boxGlb(shapes, animations), model, beats: say(text) });
  const close: Animation = { name: 'wiggle', channels: OPEN.channels };

  it('names a Movement of the file', async () => {
    expect(await wrong('{device play opem} Look.', [OPEN, close])).toEqual([expect.stringMatching(/there is no Movement "opem"; did you mean "open"\? \(Movements: open, wiggle\)/)]);
    expect(await wrong('{device play} Look.')).toEqual([expect.stringMatching(/say which Movement to play, e\.g\. "play open"/)]);
    expect(await wrong('{device play back} Look.')).toEqual([expect.stringMatching(/the name of the Movement comes first, e\.g\. "play open back"/)]);
    expect(await wrong('{device play open} Look.', [])).toEqual([expect.stringMatching(/its file has no Movements.*GLB/)]);
  });

  it('takes only "back" and how long it lasts', async () => {
    expect(await wrong('{device play open slowly} Look.')).toEqual([expect.stringMatching(/"slowly" is not something play takes.*"play open back 2s"/)]);
    expect(await wrong('{device play open 1s 2s} Look.')).toEqual([expect.stringMatching(/"2s" is not something play takes/)]);
  });

  it('is for the whole Assembly', async () => {
    expect(await wrong('{lid play open} Look.')).toEqual([expect.stringMatching(/does not support "play"/)]);
  });

  const LATER = 'look at this for quite some time, until all of it has been seen well enough,';
  it('starts where the file puts the Parts, or goes back from its end', async () => {
    expect(await wrong(`{device play open 1s} ${LATER} {device play open back 1s} ${LATER} {device play wiggle 1s} look.`, [OPEN, close])).toEqual([]);
    expect(await wrong(`{device play open 1s} ${LATER} {device play wiggle 1s} look.`, [OPEN, close])).toEqual([expect.stringMatching(/beat "beat": .*\{device play wiggle 1s\} starts where the file puts the Parts, but they are at the end of "open"; play that back first: \{device play open back\}/)]);
    expect(await wrong('{device play open back} Look.')).toEqual([expect.stringMatching(/plays "open" backwards, from its end, but the Parts are at its start; play it forwards first: \{device play open\}/)]);
    expect(await wrong(`{device play open 1s} ${LATER} {device play wiggle back} look.`, [OPEN, close])).toEqual([expect.stringMatching(/the Parts are at the end of "open"; play that back instead/)]);
    expect(await wrong('{device play open 9s} Look at {device play open back} this.')).toEqual([expect.stringMatching(/comes while \{device play open 9s\} still moves the Parts, for [\d.]+s more; put it on a later word/)]);
  });

  it('does not go together with explode and assemble', async () => {
    expect(await wrong(`{device explode} ${LATER} {device assemble} ${LATER} {device play open} look.`)).toEqual([]);
    expect(await wrong(`{device play open 1s} ${LATER} {lid explode} look.`)).toEqual([expect.stringMatching(/\{lid explode\} moves Parts that are at the end of the Movement "open"; play it back first: \{device play open back\}/)]);
    expect(await wrong('{device play open 9s} Look at {device assemble} this.')).toEqual([expect.stringMatching(/\{device assemble\} comes while \{device play open 9s\} still moves the Parts/)]);
    expect(await wrong(`{device explode} ${LATER} {device play open} look.`)).toEqual([expect.stringMatching(/\{device play open\} starts where the file puts the Parts, but the Assembly is open; bring them back first: \{device assemble\}/)]);
    expect(await wrong(`{device explode} ${LATER} {device assemble 9s} look {device play open} here.`)).toEqual([expect.stringMatching(/comes while the Assembly is still being put together, for up to [\d.]+s more/)]);
  });
});

describe('an animation that is no Movement of whole Parts', () => {
  const wrong = async (animation: Animation, shapes: readonly BoxNode[] = CASE, model = '') => {
    const glb = boxGlb(shapes, [animation]);
    // Whoever does not play it can show the file as before.
    expect(await problems({ shapes: glb, model })).toEqual([]);
    return problems({ shapes: glb, model, beats: say(`{device play ${animation.name}} Look.`) });
  };

  it('moves the shapes of one Part differently', async () => {
    const found = await wrong(OPEN, CASE, 'parts: { box: { from: [case, lid] } }\n');
    expect(found).toEqual([expect.stringMatching(/the Movement "open" cannot be played: the shapes "(lid|case)" and "(lid|case)" of the Part "box" move differently; make them Parts of their own/)]);
  });

  it('does not start where the file puts the Parts', async () => {
    const late: Animation = { name: 'open', channels: [{ ...OPEN.channels[0]!, values: [turnedBy(Z, 10), turnedBy(Z, 90)] }] };
    expect(await wrong(late)).toEqual([expect.stringMatching(/the Part "lid" would jump as it starts.*first frame/)]);
  });

  it('bends a Part, or gives it another shape', async () => {
    const boned = [CASE[0]!, { ...CASE[1]!, bone: 'bone' }, { name: 'bone' }];
    expect(await wrong({ name: 'bend', channels: [{ ...OPEN.channels[0]!, node: 'bone' }] }, boned)).toEqual([expect.stringMatching(/it bends the Part "lid" with bones \(a skinned mesh\)/)]);
    expect(await wrong({ name: 'melt', channels: [{ node: 'lid', path: 'weights', times: [0, 1], values: [[0], [1]] }] }, [CASE[0]!, { ...CASE[1]!, morph: true }])).toEqual([expect.stringMatching(/it changes the shape of the Part "lid" \(a morph target\)/)]);
  });

  it('moves nothing, skews a Part, or grows it from nothing', async () => {
    expect(await wrong({ name: 'rest', channels: [{ ...OPEN.channels[0]!, values: [[0, 0, 0, 1], [0, 0, 0, 1]] }] })).toEqual([expect.stringMatching(/it moves none of the Parts/)]);
    const model = 'parts: { lid: { from: [lid] } }\n';
    expect(await wrong(OPEN, [CASE[0]!, { name: 'group', scale: [1, 3, 1], children: [CASE[1]!] }], model)).toEqual([expect.stringMatching(/it skews the Part "lid".*apply the scale/)]);
    expect(await wrong({ name: 'grow', channels: [{ node: 'lid', path: 'scale', times: [0, 1], values: [[0, 0, 0], [1, 1, 1]] }] }, [CASE[0]!, { ...CASE[1]!, scale: [0, 0, 0] }], model)).toEqual([expect.stringMatching(/has the size 0 where the file puts it/)]);
  });
});
