/** Named materials and lighting setups without a browser (seam A): what a Model and Cues may name, and how the light changes. */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-materials-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

async function open(options: AssemblyProject) {
  const root = join(work, String(made++));
  const { project } = await loadVoicedProject(assemblyProject(root, options), { openEngine: async () => expect.fail('opened a voice engine') });
  return { root, scene: project.scene };
}
const problems = (options: AssemblyProject) => open(options).then(() => [], (error: { problems?: string[] }) => error.problems ?? [String(error)]);

const MATERIALS = ['white-plastic', 'black-plastic', 'brushed-aluminium', 'steel', 'brass', 'copper', 'rubber', 'circuit-board', 'glass', 'lens', 'screen', 'image-sensor', 'glow'];
const materials = (named: Record<string, string>) => `parts:\n${Object.entries(named).map(([part, material]) => `  ${part}: { from: [${part}], material: ${material} }\n`).join('')}`;

describe('the material of a Part', () => {
  it.each(MATERIALS)('may be %s', async (material) => {
    expect(await problems({ model: materials({ left: material }) })).toEqual([]);
  });

  it('must be one Etoki knows: another is an error with the closest name', async () => {
    expect(await problems({ model: materials({ left: 'brushed-aluminum', right: 'velvet' }) })).toEqual([
      'models/device.yaml: parts.left.material: unknown material "brushed-aluminum"; did you mean "brushed-aluminium"? (Model type 3d/assembly)',
      `models/device.yaml: parts.right.material: unknown material "velvet" (materials: ${MATERIALS.join(', ')}) (Model type 3d/assembly)`,
    ]);
  });

  it('replaces all the file gave the Part, and nothing of the others', async () => {
    const red: [number, number, number] = [0.8, 0.02, 0.02];
    const box = (x: number) => [[x, 0, 0], [x + 1, 1, 1]] as [[number, number, number], [number, number, number]];
    const { root } = await open({
      shapes: [
        { name: 'motor', children: [{ box: box(0), colour: red }, { box: box(1), colour: [0, 1, 0] }] },
        { name: 'lid', children: [{ box: box(2), colour: red }, { box: box(3), colour: [0, 0, 1] }] },
      ],
      model: materials({ motor: 'copper' }),
    });
    const folder = join(root, '.etoki/prepared');
    const glb = readFileSync(join(folder, readdirSync(folder, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith('.glb'))!));
    const { nodes, meshes, materials: written } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const colours = (part: string) => meshes[nodes.find((n: any) => n.name === part).mesh].primitives.map((p: any) => written[p.material].pbrMetallicRoughness?.baseColorFactor);
    expect(colours('motor')).toHaveLength(1);
    expect(colours('lid')).toEqual([[...red, 1], [0, 0, 1, 1]]);
  });
});

describe('the light', () => {
  const beat = (say: string) => ({ beats: [`{ id: beat, say: ${JSON.stringify(say)}, hold: 3s }`] });
  /** The light at a time, and when the Cues fire. */
  async function lit(say: string) {
    const { scene } = await open(beat(say));
    const layers = layerRenderer(scene);
    const light = (time: number) => (layers(time).find((l): l is PictureLayer => l.kind === 'picture')!.data as { light: Record<string, number> }).light;
    return { light, cues: scene.timeline.chapters[0]!.beats[0]!.cues.map((c) => c.time) };
  }

  it('is the studio until a Cue names another setup, then changes over', async () => {
    const { light, cues } = await lit('Now {device light dark 1s} it is dark.');
    expect(light(cues[0]!)).toEqual({ studio: 1, soft: 0, dark: 0 });
    expect(light(cues[0]! + 0.5)).toEqual({ studio: 0.5, soft: 0, dark: 0.5 });
    expect(light(cues[0]! + 1)).toEqual({ studio: 0, soft: 0, dark: 1 });
  });

  it('goes on from wherever it is when interrupted', async () => {
    const { light, cues } = await lit('Now {device light dark 2s} it {device light soft 1s} changes.');
    const [dark, soft] = cues as [number, number];
    expect(soft - dark).toBeLessThan(2);
    const before = light(soft - 1e-6);
    expect(before['studio']).toBeGreaterThan(0);
    expect(before['dark']).toBeGreaterThan(0);
    for (const setup of ['studio', 'soft', 'dark']) expect(light(soft + 1e-6)[setup]).toBeCloseTo(before[setup]!, 3);
    expect(light(soft + 1)).toEqual({ studio: 0, soft: 1, dark: 0 });
  });

  it('must be a setup Etoki knows: another is an error with the closest name', async () => {
    const wrong = (cue: string) => problems(beat(`Look ${cue} here.`));
    expect(await wrong('{device light sofd}')).toEqual([expect.stringMatching(/Cue \{device light\}: unknown lighting setup "sofd"; did you mean "soft"\?$/)]);
    expect(await wrong('{device light sunset}')).toEqual([expect.stringMatching(/unknown lighting setup "sunset" \(setups: studio, soft, dark\)$/)]);
    expect(await wrong('{device light 1s}')).toEqual([expect.stringMatching(/it needs a lighting setup, e\.g\. \{device light dark\} \(setups: studio, soft, dark\)$/)]);
    expect(await wrong('{device light dark soft}')).toEqual([expect.stringMatching(/"soft" is one word too many/)]);
    expect(await wrong('{left light dark}')).toEqual([expect.stringMatching(/"device\.left" does not support "light"/)]);
  });
});
