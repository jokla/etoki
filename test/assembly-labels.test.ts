/** Labels of Parts without a browser (seam A): SVG over the picture that the frame function draws, following the Parts. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Box } from '../src/display/list.ts';
import { layerRenderer, overPictureRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode, Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-labels-test-'));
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
  parts: Record<string, { pose: number[]; clear: number; look: { opacity: number; xray: number } }>;
}
type Corners = { min: Vec3; max: Vec3 };

/** A label as the SVG shows it: its words, the box they are in, and its leader line, which starts on the Part. */
interface Label {
  text: string;
  box: Box;
  line: [number, number][];
  opacity: number;
}

/** The labels in an SVG layer, in the order drawn. */
function labelsIn(svg: string): Label[] {
  return [...svg.matchAll(/<g data-etoki-role="part-label"([^>]*)>(.*?)<\/g>/g)].map(([, attrs, body]) => {
    const number = (source: string, name: string) => Number(new RegExp(` ${name}="([^"]+)"`).exec(source)?.[1] ?? NaN);
    const rect = /<rect[^>]*>/.exec(body!)![0];
    const opacity = /opacity="([^"]+)"/.exec(attrs!);
    return {
      text: /<text[^>]*>(.*?)<\/text>/.exec(body!)![1]!,
      box: { x: number(rect, 'x'), y: number(rect, 'y'), width: number(rect, 'width'), height: number(rect, 'height') },
      line: /<polyline points="([^"]+)"/.exec(body!)![1]!.split(' ').map((p) => p.split(',').map(Number) as [number, number]),
      opacity: opacity === null ? 1 : Number(opacity[1]),
    };
  });
}

/** A Script of one Beat: its labels and its picture at any time, and when each Cue fires. */
async function told(say: string, { hold = '12s', ...options }: AssemblyProject & { hold?: string } = {}) {
  const { project } = await load({ ...options, beats: [`{ id: beat, say: ${JSON.stringify(say)}, hold: ${hold} }`] });
  const layers = layerRenderer(project.scene);
  const picture = (time: number) => layers(time).find((l): l is PictureLayer => l.kind === 'picture') as (PictureLayer & { data: State }) | undefined;
  const labels = (time: number) => labelsIn((layers(time).at(-1) as { svg: string }).svg);
  const { parts } = project.scene.models['device'] as { parts: { name: string; label: string; box: Corners }[] };
  const boxAt = (name: string, time: number): Corners => {
    const { box } = parts.find((p) => p.name === name)!;
    const position = picture(time)!.data.parts[name]!.pose.slice(12, 15) as Vec3;
    return { min: add(box.min, position), max: add(box.max, position) };
  };
  const beat = project.scene.timeline.chapters[0]!.beats[0]!;
  const over = overPictureRenderer(project.scene);
  /** The labels drawn over a picture that shows something other than the Script's, as when it is turned by hand. */
  const labelsOver = (time: number, shown: State) => labelsIn(over(time, 'device', shown).join(''));
  return { cues: beat.cues.map((cue) => cue.time), end: beat.end, labels, labelsOver, picture, parts, boxAt };
}

const add = (a: Vec3, b: Vec3) => a.map((x, i) => x + b[i]!) as Vec3;
const sub = (a: Vec3, b: Vec3) => a.map((x, i) => x - b[i]!) as Vec3;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3) => a.map((x) => x / Math.hypot(...a)) as Vec3;

/** The ray from the camera through a point of the picture in `area`, worked out as any camera would. */
function rayThrough([x, y]: [number, number], { position, target, fov }: Camera, area: Box): Vec3 {
  const forward = unit(sub(target, position));
  const right = unit([-forward[2], 0, forward[0]]);
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]] as Vec3;
  const half = Math.tan((fov * Math.PI) / 360);
  const u = ((x - area.x - area.width / 2) / (area.height / 2)) * half;
  const v = (-(y - area.y - area.height / 2) / (area.height / 2)) * half;
  return add(forward, add(right.map((c) => c * u) as Vec3, up.map((c) => c * v) as Vec3));
}

/** How far along a ray it enters a box, or undefined if it misses it. */
function hits(start: Vec3, ray: Vec3, { min, max }: Corners): number | undefined {
  let [enter, leave] = [-Infinity, Infinity];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [(min[i]! - start[i]!) / ray[i]!, (max[i]! - start[i]!) / ray[i]!];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave && leave > 0 ? enter : undefined;
}

/** The Part seen first at a point of the picture: `own`, or one that is neither hidden, faded nor seen through. */
function seenAt(point: [number, number], own: string, state: State, area: Box, boxAt: (name: string) => Corners): string | undefined {
  const ray = rayThrough(point, state.camera, area);
  let best: [string, number] | undefined;
  for (const [name, { look, clear }] of Object.entries(state.parts)) {
    if (name !== own && look.opacity * clear * (1 - look.xray) <= 0.5) continue;
    const at = hits(state.camera.position, ray, boxAt(name));
    if (at !== undefined && (best === undefined || at < best[1])) best = [name, at];
  }
  return best?.[0];
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Box, area: Box) => a.x >= area.x - 1e-6 && a.y >= area.y - 1e-6 && a.x + a.width <= area.x + area.width + 1e-6 && a.y + a.height <= area.y + area.height + 1e-6;

/** Every label's line ends on its own Part at these times. */
function expectOnTheirParts(script: Awaited<ReturnType<typeof told>>, times: readonly number[]) {
  for (const time of times) {
    const { box, data } = script.picture(time)!;
    for (const label of script.labels(time)) {
      const part = script.parts.find((p) => p.label === label.text)!;
      expect(seenAt(label.line[0]!, part.name, data, box, (name) => script.boxAt(name, time)), `the line of "${label.text}" at ${time.toFixed(2)}`).toBe(part.name);
    }
  }
}

/** No two labels overlap, and all are inside the picture. */
function expectApart(labels: readonly Label[], area: Box) {
  labels.forEach((a, i) => {
    expect(inside(a.box, area), `"${a.text}" inside the picture`).toBe(true);
    for (const b of labels.slice(i + 1)) expect(overlaps(a.box, b.box), `"${a.text}" and "${b.text}"`).toBe(false);
  });
}

/** Moments from `from` to `to`. */
const moments = (from: number, to: number, count: number) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);

/** A grid of boxes, `across` by `high`, each its own Part with a name of its own. */
function grid(across: number, high: number): BoxNode[] {
  return Array.from({ length: across * high }, (_, i) => {
    const [x, y] = [(i % across) * 12, Math.floor(i / across) * 12];
    return { name: `block-${i + 1}`, box: [[x, y, 0], [x + 10, y + 10, 10]], colour: [0.3, 0.4, 0.6] };
  });
}

describe('labels of Parts', () => {
  it('shows a label for every Part on {device label}, and none before', async () => {
    const { cues, labels } = await told('Here {device label} are its parts.');
    expect(labels(cues[0]! - 0.01)).toEqual([]);
    expect(labels(cues[0]! + 2).map((l) => l.text).sort()).toEqual(['left', 'middle', 'right']);
  });

  it('shows and hides the label of one Part, fading as other actions do', async () => {
    const { cues, labels } = await told('Here {middle label} is one label, which stays for a while, {middle label off 1s} and then no more.');
    const after = labels(cues[1]! - 0.01);
    expect(after.map((l) => l.text)).toEqual(['middle']);
    expect(after[0]!.opacity).toBe(1);
    const fading = labels(cues[1]! + 0.5);
    expect(fading[0]!.opacity).toBeGreaterThan(0);
    expect(fading[0]!.opacity).toBeLessThan(1);
    expect(labels(cues[1]! + 1.1)).toEqual([]);
  });

  it('a Cue on the whole Assembly hides what a Cue on a Part showed, and a later one on a Part shows it again', async () => {
    const { cues, end, labels } = await told('One {left label 0.1s} and then all {device label 0.1s} and then none {device label off 0.1s} and one again {right label 0.1s} there.');
    const at = (i: number) => labels((cues[i + 1] ?? end) - 0.01).map((l) => l.text).sort();
    expect([at(0), at(1), at(2), at(3)]).toEqual([['left'], ['left', 'middle', 'right'], [], ['right']]);
  });

  it('of Cues at the same moment, carries out the one written last', async () => {
    const shown = await told('{left label off} {device label} These are its parts.');
    expect(shown.cues[0]).toBe(shown.cues[1]);
    expect(shown.labels(shown.end).map((l) => l.text).sort()).toEqual(['left', 'middle', 'right']);
    const hidden = await told('{device label} {left label off} These are its parts.');
    expect(hidden.labels(hidden.end).map((l) => l.text).sort()).toEqual(['middle', 'right']);
  });

  it('draws no label, and does not fail, when the only labelled Part cannot be seen', async () => {
    // Found on a robot arm: a label still fading out while the camera went up to another Part stopped the render.
    // Seen along the row from the right, the left block is wholly behind the others.
    const { cues, end, labels } = await told('Here {left label} and then {device view end} along the row.', { model: 'views:\n  end: { from: [1, 0, 0] }\n' });
    for (const time of moments(cues[1]!, end, 40)) expect(() => labels(time)).not.toThrow();
    expect(labels(end)).toEqual([]);
  });

  it('labels no Part that is hidden', async () => {
    const { cues, labels } = await told('Here {device label} and {middle hide} gone.');
    expect(labels(cues[1]! + 1).map((l) => l.text).sort()).toEqual(['left', 'right']);
  });

  it("ends each label's line on its own Part, while the Assembly opens and the camera moves", async () => {
    const script = await told('Here {device label} it {device explode 2s} opens, {device view side} turns {middle view} and {device orbit half 3s} goes round.', {
      model: 'views:\n  side: { from: [1, 0.3, 0.4] }\n',
    });
    const { cues, end } = script;
    expect(script.labels(cues[1]! + 1).length).toBe(3);
    expectOnTheirParts(script, moments(cues[0]! + 0.5, end, 60));
  });

  it('points at the part of a Part that is seen when another stands in front of it', async () => {
    // Seen from the right and a little in front, the middle block is half behind the right one.
    const script = await told('Here {device label} from {device view side} the side.', { model: 'views:\n  side: { from: [1, 0.1, 0.35] }\n' });
    const time = script.end;
    expect(script.labels(time).map((l) => l.text).sort()).toEqual(['left', 'middle', 'right']);
    expectOnTheirParts(script, [time]);
  });

  it('points at the Part itself, not at the empty space beside a thin one that leans or bends', async () => {
    // Thin rods that lean, made of small steps, as a cable or a strut is: roughly where their surface is, there is mostly nothing.
    const rod = (from: Vec3, to: Vec3): [Vec3, Vec3][] => Array.from({ length: 60 }, (_, i) => from.map((x, axis) => x + ((to[axis]! - x) * i) / 59) as Vec3).map((at) => [sub(at, [0.3, 0.3, 0.3]), add(at, [0.3, 0.3, 0.3])]);
    const roof = [...rod([0, 0, 0], [20, 20, 6]), ...rod([20, 20, 6], [40, 0, 0])];
    const strut = [...rod([50, 0, -8], [60, 30, 8]), ...rod([60, 30, 8], [60, 0, 8])];
    const part = (name: string, boxes: [Vec3, Vec3][]): BoxNode => ({ name, children: boxes.map((box, i) => ({ name: `${name} step ${i}`, box, colour: [1, 1, 1] })) });
    const script = await told('Here {device label 0s} it {device orbit full 6s} goes round.', { shapes: [part('roof', roof), part('strut', strut), { name: 'block', box: [[8, 0, 12], [16, 14, 16]], colour: [0, 1, 0] }] });
    // In Assembly units: all of it together goes from -0.3 to 60.3, -0.3 to 30.3 and -8.3 to 16.
    const placed = (at: Vec3) => sub(at, [30, 15, 3.85]).map((x) => x / 60.6) as Vec3;
    for (const time of moments(script.cues[0]! + 0.01, script.end, 60)) {
      const { box: area, data } = script.picture(time)!;
      const labels = script.labels(time);
      expect(labels.length, `at ${time}`).toBeGreaterThanOrEqual(2);
      for (const { text, line } of labels) {
        const boxes = { roof, strut }[text];
        if (boxes === undefined) continue;
        const ray = rayThrough(line[0]!, data.camera, area);
        expect(boxes.some(([min, max]) => hits(data.camera.position, ray, { min: placed(min), max: placed(max) }) !== undefined), `the line of "${text}" at ${time.toFixed(2)}`).toBe(true);
      }
    }
  });

  it('labels a Part that is interleaved with another, as lenses with their rims', async () => {
    // Small fins side by side, those of one between those of the other: roughly, each is where the other is.
    const fin = (x: number, out: number): [Vec3, Vec3] => [[x, -out, -out], [x + 0.9, 6 + out, 6 + out]];
    const [inner, outer] = [[0, 2, 4].map((x) => fin(x, 0)), [-1, 1, 3, 5].map((x) => fin(x, 0.5))];
    const part = (name: string, boxes: [Vec3, Vec3][]): BoxNode => ({ name, children: boxes.map((box, i) => ({ name: `${name} ${i}`, box, colour: [1, 1, 1] })) });
    const script = await told('Here {device view near 0s} is {inner label} one.', { shapes: [part('inner', inner), part('outer', outer), { name: 'base', box: [[-100, -3, 0], [100, -1, 6]], colour: [0, 1, 0] }], model: 'views:\n  near: { from: [0, 0, 1], look: [inner, outer] }\n' });
    const [label] = script.labels(script.end);
    expect(label?.text).toBe('inner');
    const { box: area, data } = script.picture(script.end)!;
    const placed = (at: Vec3) => sub(at, [0, 1.75, 3]).map((x) => x / 200) as Vec3;
    expect(inner.some(([min, max]) => hits(data.camera.position, rayThrough(label!.line[0]!, data.camera, area), { min: placed(min), max: placed(max) }) !== undefined)).toBe(true);
  });

  it('does not let labels overlap in the settled frame, or leave the picture', async () => {
    const script = await told('Here {device label} and {device explode} open.');
    const { box } = script.picture(script.end)!;
    expect(script.labels(script.end).length).toBe(3);
    expectApart(script.labels(script.end), box);
  });

  it('keeps many labels apart and on their Parts', async () => {
    const script = await told('Here {device label} are all {device explode} of them.', { shapes: grid(4, 4) });
    const { box } = script.picture(script.end)!;
    const labels = script.labels(script.end);
    expect(labels.length).toBe(16);
    expectApart(labels, box);
    expectOnTheirParts(script, [script.end]);
  });

  it('keeps labels apart in a narrow picture, too', async () => {
    const script = await told('Here {device label} are all of them.', { shapes: grid(3, 3), stage: ['area: { x: 0, y: 0, width: 0.35, height: 1 }'] });
    const { box } = script.picture(script.end)!;
    expect(script.labels(script.end).length).toBe(9);
    expectApart(script.labels(script.end), box);
  });

  it('labels only Parts in front of the camera, and only inside the picture', async () => {
    // Up close to the near block, looking from the side the far one is on: that one is behind the camera.
    const shapes: BoxNode[] = [
      { name: 'near', box: [[-20, -5, -5], [-8, 5, 5]], colour: [0.8, 0.02, 0.02] },
      { name: 'far', box: [[200, -5, -5], [212, 5, 5]], colour: [0.02, 0.6, 0.02] },
    ];
    const script = await told('Here {device label} up {device view close} close.', { shapes, model: 'views:\n  close: { from: [1, 0, 0], look: near }\n' });
    const { box, data } = script.picture(script.end)!;
    const behind = sub(script.boxAt('far', script.end).min, data.camera.position);
    expect(dot(behind, sub(data.camera.target, data.camera.position))).toBeLessThan(0);
    expect(script.labels(script.end).map((l) => l.text)).toEqual(['near']);
    expectOnTheirParts(script, [script.end]);
    // From the front, close to the near block, the far one is out of the picture to the right.
    const aside = await told('Here {device label} up {near view} close.', { shapes, model: 'views:\n  front: { from: [0, 0, 1] }\n' });
    expect(aside.labels(aside.end).map((l) => l.text)).toEqual(['near']);
    for (const label of aside.labels(aside.cues[1]! + 0.5)) expect(inside(label.box, box)).toBe(true);
  });

  it('lays labels out for a camera turned by hand, each pointing at its Part, and leaves out what cannot be seen from there', async () => {
    const script = await told('Here {device label} are its parts.');
    const { box: area, data } = script.picture(script.end)!;
    const turned = (position: Vec3): State => ({ ...data, camera: { ...data.camera, position } });
    const state = turned([-1.2, 0.9, -1.6]);
    const labels = script.labelsOver(script.end, state);
    expect(labels.map((l) => l.text).sort()).toEqual(['left', 'middle', 'right']);
    expect(labels).not.toEqual(script.labels(script.end));
    for (const label of labels) expect(seenAt(label.line[0]!, label.text, state, area, (name) => script.boxAt(name, script.end)), label.text).toBe(label.text);
    expectApart(labels, area);
    // From straight along the row, the right block hides the others.
    expect(script.labelsOver(script.end, turned([2.5, 0, 0])).map((l) => l.text)).toEqual(['right']);
  });

  it('checks the words of a label Cue', async () => {
    expect(await problems({ beats: ['{ id: beat, say: "Here {middle label big} it is." }'] })).toEqual([
      expect.stringContaining('"big" is not something label takes; write {middle label}, or {middle label off}'),
    ]);
    expect(await problems({ beats: ['{ id: beat, say: "Here {device label off 1s} it is." }'] })).toEqual([]);
  });
});
