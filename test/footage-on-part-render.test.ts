/** Footage on a Part in what Etoki writes (seam B): the bundled CLI, drawn in software at 320×180. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { project as toArea, type Camera } from '../plugins/3d/src/camera.ts';
import { boxGlb, turnedBy, type Vec3 } from './support/glb.ts';
import { imagePixelsAt, pixelsAt, type Rgb } from './support/pixels.ts';
import { MONITOR, screenProject } from './support/screen.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-footage-on-part-render-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

function etoki(...args: string[]) {
  const result = spawnSync(process.execPath, ['--no-experimental-strip-types', join(import.meta.dirname, '../dist/etoki.mjs'), ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

interface Face {
  centre: Vec3;
  normal: Vec3;
  right: Vec3;
  size: [number, number];
}
type Seen = PictureLayer & { data: { camera: Camera; screens: Record<string, Face>; parts: Record<string, { pose: number[] }> } };

/** Frame 11 (bits 1101 0000, lowest first) stands until the play; it then freezes on frame 38 (0110 0100). */
const STILL = [1, 1, 0, 1, 0, 0, 0, 0];
const PLAYED = [0, 1, 1, 0, 0, 1, 0, 0];
const MARKS = '{ file: ../assets/clip.mp4, start: 0.367s, marks: { later: 1.267s } }';

/** A bit of the frame number reads white, otherwise black; below them the picture is grey. */
const bitOf = ([r, g, b]: Rgb) => (Math.min(r, g, b) > 180 ? 1 : Math.max(r, g, b) < 60 ? 0 : -1);
const grey = ([r, g, b]: Rgb) => [r, g, b].every((c) => c > 90 && c < 170);

/**
 * Where to look in a picture for the frame number on a Part's face: the middle of each of the eight
 * bits, and four places in the grey half. `turn` is how far the picture is turned on the face, clockwise.
 */
function places({ box, data }: Seen, part: string, turn: 0 | 90): [number, number][] {
  const { normal, right, size } = data.screens[part]!;
  const { centre } = data.screens[part]!;
  // Where the Part has moved to, turned and sized, it takes its face along.
  const m = data.parts[part]!.pose;
  const now = ([x, y, z]: Vec3) => [0, 1, 2].map((i) => m[i]! * x + m[4 + i]! * y + m[8 + i]! * z + m[12 + i]!) as Vec3;
  const up = [normal[1] * right[2] - normal[2] * right[1], normal[2] * right[0] - normal[0] * right[2], normal[0] * right[1] - normal[1] * right[0]];
  // In shares of the picture: along its width from the left, and down from its middle.
  const at = (x: number, y: number): [number, number] => {
    // The picture is 16:9 like the face; turned, it fits the face's height.
    const [u, v] = turn === 0 ? [(x - 0.5) * size[0], -y * size[1]] : [-y * size[1] * (9 / 16), (0.5 - x) * size[1]];
    const point = [0, 1, 2].map((i) => centre[i]! + u * right[i]! + v * up[i]!) as Vec3;
    const { x: px, y: py } = toArea(data.camera, box, now(point))!;
    return [Math.round(px), Math.round(py)];
  };
  const bits = Array.from({ length: 8 }, (_, k) => at((k + 0.5) / 8, -0.25));
  return [...bits, ...[0.2, 0.4, 0.6, 0.8].map((x) => at(x, 0.25))];
}

describe('Footage on a Part, in two Assemblies at once', () => {
  let root: string;
  let script: string;
  /** By Beat and Assembly, the picture layer at the Beat's settled frame. */
  const seen = new Map<string, Seen>();
  beforeAll(async () => {
    root = join(work, 'two');
    script = screenProject(root, {
      model: 'views: { front: { from: [0, 0, 1], look: monitor } }\n',
      stage: ['area: { width: 0.5 }'],
      params: MARKS,
      more: [
        '{ id: other, component: 3d/assembly, model: device, visible: true, area: { x: 0.5, width: 0.5 } }',
        `{ id: twin, component: footage, on: other.monitor, turn: 90, visible: true, params: ${MARKS} }`,
      ],
      beats: [
        '{ id: still, say: "{device view front 0s} {other view front 0s} Look at the screens.", snapshot: true }',
        '{ id: played, say: "{clip play later} {twin play later} They play on, and freeze.", hold: 1s, snapshot: true }',
      ],
    });
    const { status, err } = etoki('snapshot', script, '--out', join(root, 'out'));
    if (process.env.KEEP) spawnSync('cp', ['-r', join(root, 'out'), process.env.KEEP]);
    expect(err).toBe('');
    expect(status).toBe(0);
    const { project } = await loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
    const layers = layerRenderer(project.scene);
    for (const beat of project.scene.timeline.chapters[0]!.beats) {
      for (const layer of layers(settledTime(beat, project.scene.output.fps))) if (layer.kind === 'picture') seen.set(`${beat.id} ${layer.instance}`, layer as Seen);
    }
  }, 240_000);

  const read = async (beat: string, instance: string, turn: 0 | 90) => {
    const colours = await imagePixelsAt(join(root, `out/snapshots/${beat}.png`), places(seen.get(`${beat} ${instance}`)!, 'monitor', turn));
    return { bits: colours.slice(0, 8).map(bitOf), grey: colours.slice(8).every(grey) };
  };

  it('shows the expected frame on the screen, upright and not mirrored', async () => {
    expect(await read('still', 'device', 0)).toEqual({ bits: STILL, grey: true });
    expect(await read('played', 'device', 0)).toEqual({ bits: PLAYED, grey: true });
  });

  it('turns it by quarters, clockwise', async () => {
    expect(await read('still', 'other', 90)).toEqual({ bits: STILL, grey: true });
    expect(await read('played', 'other', 90)).toEqual({ bits: PLAYED, grey: true });
  });

  it('does not also draw it flat on the stage', () => {
    const svg = readFileSync(join(root, 'out/snapshots/still.svg'), 'utf8');
    expect(svg.match(/data-etoki-picture="[^"]+"/g)).toEqual(['data-etoki-picture="device"', 'data-etoki-picture="other"']);
  });
});

it.each([['original', '{ background: "#20486c" }'], ['styled', '{ style: diorama }']])('Footage goes along with a Part that a Movement turns and sizes (%s)', async (name, theme) => {
  const root = join(work, `turned-${name}`);
  const tilt = { name: 'tilt', channels: [{ node: 'Monitor', path: 'rotation' as const, times: [0, 1], values: [[0, 0, 0, 1], turnedBy([0.6, 0, 0.8], 50)] }, { node: 'Monitor', path: 'scale' as const, times: [0, 1], values: [[1, 1, 1], [0.8, 0.8, 0.8]] }] };
  const script = screenProject(root, { theme, size: [640, 360], shapes: boxGlb(MONITOR, [tilt]), model: 'views: { front: { from: [0, 0, 1], look: monitor } }\n', params: MARKS, beats: ['{ id: tilted, say: "{device view front 0s} {device play tilt} Look at the screen.", hold: 1s, snapshot: true }'] });
  expect(etoki('snapshot', script, '--out', join(root, 'out')).err).toBe('');
  const { project } = await loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
  const layer = layerRenderer(project.scene)(settledTime(project.scene.timeline.chapters[0]!.beats[0]!, project.scene.output.fps)).find((l) => l.kind === 'picture') as Seen;
  expect(layer.data.parts['monitor']!.pose[1]).toBeGreaterThan(0.3);
  const colours = await imagePixelsAt(join(root, 'out/snapshots/tilted.png'), places(layer, 'monitor', 0));
  expect(colours.slice(0, 8).map(bitOf)).toEqual(STILL);
}, 60_000);

describe('Footage on a Part that moves, fades, xrays and hides', () => {
  const BEATS = {
    open: '{device view front 0s} {device explode 2s} It comes apart, slowly, piece by piece.',
    round: '{device orbit full 4s} And it turns all the way round, slowly, as you can see.',
    faded: '{stand dim} Now only the stand counts.',
    xrayed: '{device dim} {monitor xray} Now we see through it.',
    hidden: '{monitor hide} And now it is gone.',
  };
  /** What the picture is at moments of the video: its layer, and the colours at `places`. */
  const moments: Record<string, { layer: Seen; colours: Rgb[] }> = {};
  beforeAll(async () => {
    const root = join(work, 'moving');
    const script = screenProject(root, {
      // The stand stays, so the monitor moves.
      model: 'parts:\n  monitor: { from: [Monitor], explode: { axis: z, distance: 0.3 } }\n  stand: { from: [Stand], explode: false }\nviews: { front: { from: [0, 0.3, 1], look: monitor } }\n',
      params: MARKS,
      beats: Object.entries(BEATS).map(([id, say]) => `{ id: ${id}, say: ${JSON.stringify(say)}, hold: 1s }`),
    });
    const { status, err } = etoki('render', script, '--only', 'video', '--no-captions', '--out', join(root, 'out'));
    if (process.env.KEEP) spawnSync('cp', [join(root, 'out/device.mp4'), process.env.KEEP]);
    expect(err).toBe('');
    expect(status).toBe(0);
    const { project } = await loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
    const { fps } = project.scene.output;
    const layers = layerRenderer(project.scene);
    const beats = Object.fromEntries(project.scene.timeline.chapters[0]!.beats.map((b) => [b.id, b]));
    const cue = (beat: string) => beats[beat]!.cues.at(-1)!.time;
    // Each on a frame of the video.
    const wanted: Record<string, number> = {
      exploding: cue('open') + 1,
      open: beats['open']!.end - 0.1,
      orbiting: cue('round') + 0.8,
      ...Object.fromEntries(['faded', 'xrayed', 'hidden'].map((id) => [id, beats[id]!.end - 0.1])),
    };
    const frames = Object.fromEntries(Object.entries(wanted).map(([name, time]) => [name, Math.floor(time * fps)]));
    const seen = Object.fromEntries(Object.entries(frames).map(([name, frame]) => [name, layers(frame / fps).find((l) => l.kind === 'picture') as Seen]));
    const points = Object.entries(seen).flatMap(([name]) => places(seen[name]!, 'monitor', 0).map(([x, y]) => [x, y] as const));
    const video = await pixelsAt(join(root, 'out/device.mp4'), points);
    Object.keys(frames).forEach((name, i) => {
      moments[name] = { layer: seen[name]!, colours: video[frames[name]!]!.slice(12 * i, 12 * i + 12) };
    });
  }, 240_000);

  const reads = (name: string) => ({ bits: moments[name]!.colours.slice(0, 8).map(bitOf), grey: moments[name]!.colours.slice(8).every(grey) });

  it('stays on the Part while it comes apart and once it is open', () => {
    expect(moments['exploding']!.layer.data.parts['monitor']!.pose.slice(12, 15)).not.toEqual([0, 0, 0]);
    expect(reads('exploding'), JSON.stringify(moments['exploding']!.colours)).toEqual({ bits: STILL, grey: true });
    expect(reads('open'), JSON.stringify(moments['open']!.colours)).toEqual({ bits: STILL, grey: true });
  });

  it('stays on the Part while the camera orbits', () => {
    expect(moments['orbiting']!.layer.data.camera).not.toEqual(moments['open']!.layer.data.camera);
    expect(reads('orbiting'), JSON.stringify(moments['orbiting']!.colours)).toEqual({ bits: STILL, grey: true });
  });

  it('fades and xrays with its Part, and goes with it', () => {
    // The red of a white bit: the background behind it has little.
    const white = (name: string) => moments[name]!.colours[0]![0];
    // A faded Part lets what is behind it through; xray leaves a little of it.
    for (const name of ['faded', 'xrayed']) {
      expect(white(name)).toBeLessThan(170);
      expect(white(name)).toBeGreaterThan(white('hidden') + 10);
    }
    expect(white('xrayed')).toBeLessThan(white('faded'));
    expect(reads('hidden').bits).not.toContain(1);
  });
});
