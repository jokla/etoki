/** Footage on a Part without a browser (seam A): where the picture goes in the frame's layers, which face takes it, and what check says. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { FootageFrame } from '../src/components/footage.ts';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { soundRuns } from '../src/frame/sound.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import type { BoxNode } from './support/glb.ts';
import { MONITOR, screenProject, TONES, type ScreenProject } from './support/screen.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-footage-on-part-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

const load = (options: ScreenProject = {}) => loadVoicedProject(screenProject(join(work, String(made++)), options), { openEngine: async () => expect.fail('opened a voice engine') });
const problems = (options: ScreenProject) => load(options).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

/** The frame's picture layers at each time. */
async function layersOf(options: ScreenProject = {}) {
  const { project } = await load(options);
  const layers = layerRenderer(project.scene);
  const beats = project.scene.timeline.chapters.flatMap((c) => c.beats);
  return { beats, at: (time: number) => layers(time).filter((l): l is PictureLayer => l.kind === 'picture') };
}

describe('Footage on a Part', () => {
  it('is not a layer of its own, but a surface of the Assembly layer, with the Part and its turn', async () => {
    const { beats, at } = await layersOf({ footage: ['on: device.monitor', 'turn: 90', 'visible: true'] });
    const layers = at(beats[0]!.end - 0.05);
    expect(layers.map((l) => l.instance)).toEqual(['device']);
    expect(layers[0]!.surfaces).toEqual([{ element: 'monitor', instance: 'clip', component: 'footage', turn: 90, opacity: 1, data: { file: '../assets/clip.mp4', time: 0, playing: false, fit: 'contain', sound: false } }]);
  });

  it('plays on its Cues as it does in an area, and leaves the Part bare while it is hidden', async () => {
    const { beats, at } = await layersOf({
      footage: ['on: device.monitor'],
      beats: ['{ id: off, say: Nothing yet., snapshot: true }', '{ id: on, say: "{clip appear} It plays {clip play}.", hold: 2s }', '{ id: gone, say: "{clip hide} Gone." }'],
    });
    const surface = (time: number) => at(time)[0]!.surfaces?.[0];
    expect(surface(beats[0]!.end - 0.05)).toBeUndefined();
    const playing = surface(beats[1]!.end - 1)!;
    expect(playing.opacity).toBe(1);
    expect((playing.data as FootageFrame).playing).toBe(true);
    expect((playing.data as FootageFrame).time).toBeGreaterThan(0.2);
    expect(surface(beats[2]!.end - 0.05)).toBeUndefined();
  });

  it('goes on the largest flat face of the Part, given as a rectangle upright on it', async () => {
    const { beats, at } = await layersOf();
    const { screens } = at(beats[0]!.end - 0.05)[0]!.data as { screens: Record<string, Face> };
    // The panel is 16 × 9 × 1 and the Assembly 16 long, so 1 × 0.5625; its front is at z = 1, in front of the middle (z = -1).
    expect(Object.keys(screens)).toEqual(['monitor']);
    const face = screens['monitor']!;
    expect(face.normal).toEqual([0, 0, 1]);
    expect(face.right).toEqual([1, 0, 0]);
    expect(face.size[0]).toBeCloseTo(1, 5);
    expect(face.size[1]).toBeCloseTo(9 / 16, 5);
    expect(face.centre[2]).toBeCloseTo(2 / 16, 5);
  });
});

describe('the sound of Footage on a Part', () => {
  it('is heard while it plays, as in an area', async () => {
    const { project } = await load({ clip: TONES, params: '{ file: ../assets/clip.mp4, sound: true }', beats: ['{ id: on, say: "It {clip play} plays.", hold: 2s }'] });
    const runs = soundRuns(project.scene);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ file: '../assets/clip.mp4', from: 0 });
    expect(runs[0]!.duration).toBeCloseTo(2, 1);
  });
});

describe('the face a picture goes on', () => {
  const faceOf = async (shapes: BoxNode[], part: string) => {
    const { project } = await load({ shapes, footage: [] });
    return ((project.scene.models['device'] as { parts: { name: string; face: Face | null }[] }).parts.find((p) => p.name === part)!).face;
  };
  /** A row of keys, each a cube written face by face, as CAD writes them. */
  const keys = (order: number[]): BoxNode => ({ name: 'Keys', children: order.map((i) => ({ name: `Key ${i}`, box: [[i, 0, 0], [i + 1, 1, 1]], colour: [1, 1, 1], faces: true })) });

  it('of faces equally large, is the one that faces out of the Assembly', async () => {
    const right = await faceOf([{ name: 'Body', box: [[-5, -1, -1], [3, 1, 1]], colour: [1, 1, 1] }, { name: 'Knob', box: [[4, -0.5, -0.5], [5, 0.5, 0.5]], colour: [1, 1, 1], faces: true }], 'knob');
    expect(right?.normal).toEqual([1, 0, 0]);
  });

  it('is the same, whatever order the file has the pieces of a Part in', async () => {
    const shapes = (order: number[]): BoxNode[] => [{ name: 'Base', box: [[0, -4, 0], [8, -2, 4]], colour: [1, 1, 1] }, keys(order)];
    const first = await faceOf(shapes([0, 1, 2, 3, 4, 5, 6, 7]), 'keys');
    // The keys' tops lie in one plane, which is larger than any face of a key.
    expect(first?.size.map((x) => Math.round(x * 8))).toEqual([8, 1]);
    expect(await faceOf(shapes([5, 2, 7, 0, 3, 6, 1, 4]), 'keys')).toEqual(first);
  });

  it('is none on a ball', async () => {
    expect(await faceOf([{ name: 'Ball', box: [[0, 0, 0], [4, 4, 4]], colour: [1, 1, 1], ball: true }, ...MONITOR], 'ball')).toBeNull();
  });
});

describe('check', () => {
  it('names the closest Part to one that is not there', async () => {
    expect(await problems({ footage: ['on: device.moniter'] })).toEqual(['scripts/device.yaml: stage[1] ("clip"): on: "device.moniter": there is no Part "moniter"; did you mean "monitor"?']);
  });

  it('refuses a Part without a flat face, naming those with one', async () => {
    expect(await problems({ shapes: [{ name: 'Ball', box: [[0, 0, 0], [4, 4, 4]], colour: [1, 1, 1], ball: true }, ...MONITOR], footage: ['on: device.ball'] })).toEqual([
      'scripts/device.yaml: stage[1] ("clip"): on: "device.ball": the Part "ball" has no flat face to draw on (its largest is less than a sixteenth of its surface); name a Part with one, such as a screen (Parts with one: monitor, stand)',
    ]);
  });

  it('names the closest instance, and refuses one that offers no surface', async () => {
    expect(await problems({ footage: ['on: devise.monitor'] })).toEqual(['scripts/device.yaml: stage[1] ("clip"): on: "devise.monitor": there is no instance "devise" to draw on; did you mean "device"?']);
    expect(await problems({ footage: ['on: note.text'], more: ['{ id: note, component: callout, params: { text: Hi } }'] })).toEqual([
      'scripts/device.yaml: stage[1] ("clip"): on: "note.text": "note" (callout) offers no surface to draw on; give "clip" an "area" instead',
    ]);
  });

  it('wants either a surface or an area, and turns only on a surface, by quarters', async () => {
    const [both, ...rest] = await problems({ footage: ['on: device.monitor', 'area: { x: 0.5, width: 0.5 }'] });
    expect(both).toContain('an instance drawn "on" another one has no area of its own');
    expect(rest).toEqual([]);
    expect((await problems({ footage: ['turn: 90'] }))[0]).toContain('only turns a picture drawn "on" another instance');
    expect((await problems({ footage: ['on: device.monitor', 'turn: 45'] }))[0]).toContain('turn in steps of 90: 0, 90, 180 or 270');
  });
});

interface Face {
  centre: [number, number, number];
  normal: [number, number, number];
  right: [number, number, number];
  size: [number, number];
}
