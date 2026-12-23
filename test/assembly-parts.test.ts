/** Parts and their states without a browser (seam A): which shapes a Part takes, and what Cues make of it. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsVariants, KHRXMP } from '@gltf-transform/extensions';
import { afterAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import { boxGlb, type BoxNode, type Vec3 } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-parts-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;
const newRoot = () => join(work, String(made++));

const load = (script: string) => loadVoicedProject(script, { openEngine: async () => expect.fail('opened a voice engine') });
const problems = (options: AssemblyProject) => load(assemblyProject(newRoot(), options)).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

interface Part {
  name: string;
  label: string;
  box: { min: Vec3; max: Vec3 };
}
const partsOf = async (options: AssemblyProject) => ((await load(assemblyProject(newRoot(), options))).project.scene.models['device'] as { parts: Part[] }).parts;

/** A unit cube that starts at `x`; `x` tells it apart in the prepared data. */
const cube = (name: string, x: number, colour: Vec3 = [1, 1, 1]): BoxNode => ({ name, box: [[x, 0, 0], [x + 1, 1, 1]], colour });

/** Ten cubes in a row, from 0 to 10: a product as a CAD file may hold it. */
const PRODUCT: BoxNode[] = [
  cube('Cabinet left', 0),
  cube('Cabinet right', 1),
  { name: 'Frame', children: [cube('Rail', 2), { name: 'Drive', children: [cube('Motor', 3), cube('Gear 1', 4), cube('Gear 2', 5)] }] },
  { name: 'Screws', children: [cube('M3', 6), cube('M4', 7)] },
  cube('Crate', 8),
  cube('Body_0437', 9),
];

/** Each Part with the cubes it spans, e.g. "drive 3-6". */
const spans = (parts: Part[], length = 10) => parts.map(({ name, box }) => `${name} ${[box.min[0], box.max[0]].map((x) => Math.round((x + 0.5) * length)).join('-')}`);

describe('the parts of a Model', () => {
  it('take the shapes their patterns name, at any depth, with all that is under them; the rest stays grouped as in the file', async () => {
    const parts = await partsOf({ shapes: PRODUCT, model: 'parts:\n  drive: { from: [Motor, "Gear*"], label: Drive unit }\n  cabinet: { from: ["Cabinet*"] }\n  screws: { from: ["Screws/*"] }\n' });
    expect(spans(parts)).toEqual(['drive 3-6', 'cabinet 0-2', 'screws 6-8', 'frame 2-3', 'crate 8-9', 'body-0437 9-10']);
    expect(parts.map((p) => p.label)).toEqual(['Drive unit', 'cabinet', 'screws', 'Frame', 'Crate', 'Body_0437']);
  });

  it('get ids that Cues can name from any name in the file, each its own', async () => {
    const names = ['Lid', 'lid', '042', 'Gehäuse (Alu)', '基板', 'motor'];
    const parts = await partsOf({ shapes: [...names.map((name, i) => cube(name, i)), { name: 'Inner', children: [cube('axle', 6)] }], model: 'parts: { motor: { from: [axle] } }\n' });
    expect(parts.map((p) => p.name)).toEqual(['motor', 'lid', 'lid-2', 'part-042', 'gehause-alu', 'part', 'motor-2']);
  });

  it('may each be named by several patterns, but a shape belongs to one Part only', async () => {
    const same = await partsOf({ shapes: PRODUCT, model: 'parts: { drive: { from: ["Drive/*", "Gear*"] } }\n' });
    expect(spans(same)[0]).toBe('drive 3-6');

    expect(await problems({ shapes: PRODUCT, model: 'parts:\n  drive: { from: [Drive] }\n  gears: { from: ["Gear*"] }\n  inside: { from: [Motor] }\n' })).toEqual([
      'models/device.yaml: parts.gears.from: "Frame/Drive/Gear 1" and 1 more belong to the Part "drive" already; a shape can be in one Part only, so narrow the patterns of one of them',
      'models/device.yaml: parts.inside.from: "Frame/Drive/Motor" belongs to the Part "drive" already; a shape can be in one Part only, so narrow the patterns of one of them',
    ]);
  });

  it('must each find something: a pattern that matches nothing is an error with the closest name', async () => {
    const [typo, unknown, partly, ...others] = await problems({ shapes: PRODUCT, model: 'parts:\n  drive: { from: [Moter, "Gear 1"] }\n  wheels: { from: ["Wheel*"] }\n  screws: { from: [m3, Mot] }\n' });
    expect(typo).toBe('models/device.yaml: parts.drive.from: "Moter" matches nothing in ../assets/device.glb; did you mean "Motor"?');
    expect(unknown).toBe('models/device.yaml: parts.wheels.from: "Wheel*" matches nothing in ../assets/device.glb (it holds: Cabinet left, Cabinet right, Frame, Frame/Rail, Frame/Drive, Frame/Drive/Motor, Frame/Drive/Gear 1, Frame/Drive/Gear 2, and 5 more)');
    expect(partly).toContain('"m3" matches nothing in ../assets/device.glb; did you mean "M3"?');
    expect(others).toHaveLength(1);
  });

  it('take only what is at the top of the file with a pattern that begins with "/"', async () => {
    // As in a robot arm whose every servo holds a "Screw:1", next to the screws at the top.
    const shapes = [{ name: 'Servo:1', children: [cube('Screw:1', 0), cube('Body', 1)] }, { name: 'Servo:2', children: [cube('Screw:1', 2), cube('Body', 3)] }, cube('Screw:1', 4), cube('Screw:2', 5)];
    const parts = await partsOf({ shapes, model: 'parts:\n  servo: { from: ["/Servo:1"] }\n  screws: { from: ["/Screw*"] }\n' });
    expect(spans(parts, 6)).toEqual(['servo 0-2', 'screws 4-6', 'servo-2 2-4']);
    expect(await problems({ shapes, model: 'parts:\n  servo: { from: ["/Servo:1"] }\n  screws: { from: ["Screw*"] }\n' })).toEqual([expect.stringContaining('"Servo:1/Screw:1" belongs to the Part "servo" already')]);
  });

  it('take names as they are, whatever characters they have', async () => {
    const shapes = [cube('Bolt M3/8 (x2)', 0), cube('Bolt M3/8 .x2.', 1)];
    expect(spans(await partsOf({ shapes, model: 'parts: { bolt: { from: ["Bolt M3/8 (x2)"] } }\n' }), 2)).toEqual(['bolt 0-1', 'bolt-m3-8-x2 1-2']);
  });

  it('need an id that a Cue can name, and patterns', async () => {
    expect(await problems({ model: 'parts:\n  Gear Box: { from: [left] }\n' })).toEqual([expect.stringMatching(/^models\/device\.yaml: parts\.Gear Box: Cues name a Part by this/)]);
    expect(await problems({ model: 'parts: { empty: { from: [] } }\n' })).toEqual([expect.stringMatching(/^models\/device\.yaml: parts\.empty\.from: name at least one shape/)]);
  });
});

describe('keep', () => {
  const crate = 'parts: { packaging: { from: ["Crate*"], keep: none } }\n';

  it('none leaves a Part out: it is no Part, and the others are sized without it', async () => {
    const shapes = [cube('Body', 0), cube('Lid', 1), { ...cube('Crate', 2), box: [[-20, -20, -20], [20, 20, 20]] } satisfies BoxNode];
    expect(spans(await partsOf({ shapes, model: crate }), 2)).toEqual(['body 0-1', 'lid 1-2']);
  });

  it('none leaves nothing of a Part in the prepared files, nor any name from the file', async () => {
    const root = newRoot();
    const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
    const document = await io.readBinary(boxGlb([{ ...cube('Body', 0), material: 'Paint plain' }, { ...cube('Crate secret', 2), material: 'Paint secret' }]));
    document.createExtension(KHRMaterialsVariants).createVariant('Crate in secret red');
    const notes = document.createExtension(KHRXMP).createPacket().setContext({ dc: 'http://purl.org/dc/elements/1.1/' }).setProperty('dc:title', 'secret');
    document.getRoot().setExtension('KHR_xmp_json_ld', notes).setExtras({ note: 'secret' });
    const glb = await io.writeBinary(document);
    for (const name of ['Paint secret', 'Crate in secret red', 'dc:title']) expect(Buffer.from(glb).includes(name)).toBe(true);
    await load(assemblyProject(root, { shapes: glb, model: crate }));
    const folder = join(root, '.etoki/prepared');
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.\w+$/.test(f)).map((f) => readFileSync(join(folder, f), 'latin1'));
    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const file of files) expect(file).not.toMatch(/secret|crate|packaging|paint|dc:/i);
  });

  it('for the whole Assembly goes for every Part that does not say otherwise, and for what nobody claims', async () => {
    const model = 'keep: none\nparts:\n  drive: { from: [Drive], keep: all }\n  screws: { from: [Screws] }\n';
    expect((await partsOf({ shapes: PRODUCT, model })).map((p) => p.name)).toEqual(['drive']);
    expect(await problems({ shapes: PRODUCT, model: 'keep: none\n' })).toEqual([expect.stringMatching(/^models\/device\.yaml: every Part is left out \(keep: none\)/)]);
  });

});

interface Look {
  opacity: number;
  highlight: number;
  xray: number;
  /** Red, green and blue, times how far they cover the file's colours, which is the fourth. */
  tint: [number, number, number, number];
}

/** The state of the blocks `left`, `middle` and `right` at any time, and when each Cue of a one-Beat Script fires. */
async function told(say: string, stage: string[] = []) {
  const { project } = await load(assemblyProject(newRoot(), { stage, beats: [`{ id: beat, say: ${JSON.stringify(say)}, hold: 2s }`] }));
  const cues = project.scene.timeline.chapters[0]!.beats[0]!.cues.map((cue) => cue.time);
  const layers = layerRenderer(project.scene);
  const state = (time: number) => (layers(time).find((l): l is PictureLayer => l.kind === 'picture')!.data as { parts: Record<string, { look: Look; pose: number[] }> }).parts;
  return { cues, look: (part: string, time: number) => state(time)[part]!.look, state };
}
const wrong = (cue: string) => problems({ beats: [`{ id: beat, say: ${JSON.stringify(`${cue} Look.`)} }`] });

const PLAIN: Look = { opacity: 1, highlight: 0, xray: 0, tint: [0, 0, 0, 0] };
/** #d1452c, the theme's warning colour, as fractions. */
const WARNING = [0.82, 0.271, 0.173, 1];
const close = (actual: readonly number[], expected: readonly number[]) => actual.forEach((x, i) => expect(x).toBeCloseTo(expected[i]!, 2));

describe('the state of a Part', () => {
  it('is as the file has it until a Cue says otherwise', async () => {
    const { state } = await told('Just look at this.');
    const part = { look: PLAIN, pose: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
    expect(state(0)).toMatchObject({ left: part, middle: part, right: part });
  });

  it('follows appear and hide, one Part at a time', async () => {
    const { cues, look } = await told('First {left appear 1s} one of them comes, and quite some time later {left hide} it goes.', ['visible: false']);
    const [appear, hide] = cues as [number, number];
    expect(look('left', appear + 0.5).opacity).toBeCloseTo(0.5, 5);
    expect(look('left', appear + 1).opacity).toBe(1);
    expect(look('middle', appear + 1).opacity).toBe(0);
    expect(look('left', hide + 0.4).opacity).toBe(0);
  });

  it('follows highlight and dim: dimming one fades the others, and dimming the Assembly brings all back', async () => {
    const { cues, look } = await told('Now {left highlight} the first of them, then {right dim} only the last of them, then {device dim} all as before.');
    const [highlight, dim, back] = cues as [number, number, number];
    expect(look('left', highlight + 0.2).highlight).toBeCloseTo(0.5, 5);
    expect(look('left', highlight + 0.4).highlight).toBe(1);
    expect(look('middle', highlight + 0.4)).toEqual(PLAIN);
    expect(['left', 'middle', 'right'].map((part) => look(part, dim + 0.4).opacity)).toEqual([expect.closeTo(0.3, 5), expect.closeTo(0.3, 5), 1]);
    expect(look('left', dim + 0.4).highlight).toBe(0);
    for (const part of ['left', 'middle', 'right']) expect(look(part, back + 0.4)).toEqual(PLAIN);
  });

  it('follows colour: from colour to colour without passing the old one, and back to its own', async () => {
    const { cues, look } = await told('Make {left colour warning} it one colour, and later on {left colour white 1s} another, and in the end {left colour own} as it was.');
    const [warning, white, own] = cues as [number, number, number];
    close(look('left', warning + 0.2).tint, WARNING.map((x) => x / 2));
    close(look('left', warning + 0.4).tint, WARNING);
    expect(look('left', white + 0.5).tint[3]).toBe(1);
    close(look('left', white + 0.5).tint, [0.91, 0.64, 0.59, 1]);
    expect(look('left', own + 0.4)).toEqual(PLAIN);
    expect(look('middle', white + 1)).toEqual(PLAIN);
  });

  it('follows xray on and off, and turns round smoothly when interrupted', async () => {
    const { cues, look } = await told('See {left xray 2s} inside {left xray off 1s} it.');
    const [on, off] = cues as [number, number];
    expect(off - on).toBeLessThan(2);
    const before = look('left', off - 1e-6).xray;
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(1);
    expect(look('left', off + 1e-6).xray).toBeCloseTo(before, 3);
    expect(look('left', off + 0.5).xray).toBeCloseTo(before / 2, 3);
    expect(look('left', off + 1)).toEqual(PLAIN);
  });

  it('is the same whichever order the moments are asked in', async () => {
    const { cues, state } = await told('Do {left colour red} this {left xray} and {left dim} that {left hide} now.');
    const times = [0, ...cues.map((t) => t + 0.1), 5];
    const forwards = times.map(state);
    expect([...times].reverse().map(state).reverse()).toEqual(forwards);
  });
});

describe('a Cue on a Part', () => {
  it('must name a colour Etoki knows, not a number', async () => {
    expect(await wrong('{left colour gren}')).toEqual([expect.stringMatching(/^scripts\/device\.yaml: beat "beat": Cue \{left colour\}: unknown colour "gren"; did you mean "green"\?$/)]);
    expect(await wrong('{left colour}')).toEqual([expect.stringMatching(/needs a colour, e\.g\. \{left colour accent\} \(colours: own, accent, warning, .*red/)]);
    expect(await wrong('{left colour #ff0000}')).toEqual([expect.stringMatching(/unknown colour "#ff0000" \(colours: own, accent/)]);
    expect(await wrong('{left colour red blue}')).toEqual([expect.stringMatching(/"blue" is one word too many/)]);
  });

  it('can only turn xray on or off', async () => {
    expect(await wrong('{left xray on 1s}')).toEqual([]);
    expect(await wrong('{left xray of}')).toEqual([expect.stringMatching(/Cue \{left xray\}: "of" is not something xray takes; write \{left xray\}, or \{left xray off\}/)]);
  });

  it('needs an Assembly to be there', async () => {
    const script = assemblyProject(newRoot());
    writeFileSync(script, readFileSync(script, 'utf8').replace('    model: device\n', ''));
    expect(await load(script).then(() => [], (error: { problems: string[] }) => error.problems)).toEqual([expect.stringMatching(/it shows an Assembly, so give it a "model" whose file has "type: 3d\/assembly"/)]);
  });

  it('must name a Part that is there and an action that Parts have', async () => {
    expect(await wrong('{lef highlight}')).toEqual([expect.stringMatching(/no element "lef" on the stage \(ids: device, device\.left, device\.middle, device\.right\)/)]);
    expect(await wrong('{left flow}')).toEqual([expect.stringMatching(/"device\.left" does not support "flow" \(it supports: appear, hide, highlight, dim, colour, xray, .*\)/)]);
  });
});
