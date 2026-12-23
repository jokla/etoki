/** What Parts cover, judged by where their surface is and not only by the box around them (seam A). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document } from '@gltf-transform/core';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer, layerRenderer, type PictureLayer } from '../src/frame/frame.ts';
import { loadVoicedProject } from '../src/voice/project.ts';
import type { DrawContext } from '../src/components/component.ts';
import { project as toArea, type Camera } from '../plugins/3d/src/camera.ts';
import { surfaceOf } from '../plugins/3d/src/prepare/surface.ts';
import type { Shape } from '../plugins/3d/src/prepare/shapes.ts';
import { placeLabels } from '../plugins/3d/src/labels.ts';
import type { AssemblyState } from '../plugins/3d/src/state.ts';
import type { Box3, PreparedAssembly, Vec3 } from '../plugins/3d/src/model.ts';
import { assemblyProject, type AssemblyProject } from './support/assembly.ts';
import type { BoxNode } from './support/glb.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-assembly-surface-test-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let made = 0;

async function settled(say: string, options: AssemblyProject) {
  const { project } = await loadVoicedProject(assemblyProject(join(work, String(made++)), { ...options, beats: [`{ id: beat, say: ${JSON.stringify(say)}, hold: 4s }`] }), { openEngine: async () => expect.fail('opened a voice engine') });
  const layer = layerRenderer(project.scene)(project.timeline.duration - 0.01).find((l): l is PictureLayer => l.kind === 'picture')!;
  return { state: layer.data as AssemblyState, area: layer.box, model: project.scene.models['device'] as PreparedAssembly, theme: project.scene.theme };
}

const WHITE: Vec3 = [1, 1, 1];
/** A monitor whose frame stands out in front of its screen, on a foot that reaches further forward still. */
const MONITOR: BoxNode[] = [
  {
    name: 'monitor',
    children: [
      { name: 'top', box: [[-12, 7, -1], [12, 8, 1]], colour: WHITE },
      { name: 'bottom', box: [[-12, -8, -1], [12, -7, 1]], colour: WHITE },
      { name: 'left', box: [[-12, -7, -1], [-11, 7, 1]], colour: WHITE },
      { name: 'right', box: [[11, -7, -1], [12, 7, 1]], colour: WHITE },
      { name: 'neck', box: [[-1, -12, -1], [1, -8, 1]], colour: WHITE },
      { name: 'foot', box: [[-6, -13, -4], [6, -12, 6]], colour: WHITE },
    ],
  },
  { name: 'screen', box: [[-11, -7, -1], [11, 7, 0.5]], colour: [0, 0, 1] },
];

describe('what stands in front of a viewed Part', () => {
  it('is not the frame around it', async () => {
    const { state } = await settled('Look at {screen view} the screen.', { shapes: MONITOR });
    expect(state.parts['monitor']!.clear).toBe(1);
  });

  it('is a case it is inside of, but not one that is open towards the viewer', async () => {
    const walls: BoxNode[] = [
      { name: 'back', box: [[-10, -10, -10], [10, 10, -9]], colour: WHITE },
      { name: 'left', box: [[-10, -10, -9], [-9, 10, 10]], colour: WHITE },
      { name: 'right', box: [[9, -10, -9], [10, 10, 10]], colour: WHITE },
      { name: 'floor', box: [[-9, -10, -9], [9, -9, 10]], colour: WHITE },
      { name: 'roof', box: [[-9, 9, -9], [9, 10, 10]], colour: WHITE },
    ];
    const motor: BoxNode = { name: 'motor', box: [[-3, -3, -3], [3, 3, 3]], colour: [1, 0, 0] };
    const model = 'views:\n  motor: { from: [0, 0, 1], look: motor }\n';
    const front: BoxNode = { name: 'front', box: [[-9, -9, 9], [9, 9, 10]], colour: WHITE };
    const clear = async (children: BoxNode[]) => (await settled('Look at {device view motor} it.', { shapes: [{ name: 'case', children }, motor], model })).state.parts['case']!.clear;
    expect(await clear(walls)).toBe(1);
    expect(await clear([...walls, front])).toBeLessThan(0.2);
  });
});

describe('a label', () => {
  it('points at the Part itself where the middle of its box is empty', async () => {
    const { state, area, model, theme } = await settled('Look at {device view front} this {monitor label} thing.', { shapes: [MONITOR[0]!, { name: 'block', box: [[20, -4, -1], [26, 4, 1]], colour: [0, 1, 0] }], model: 'views:\n  front: { from: [0, 0, 1] }\n' });
    const [label] = placeLabels({ area, model, theme, cues: () => [] } as unknown as DrawContext<unknown>, state, { monitor: 1, block: 0 });
    const monitor = model.parts.find(({ name }) => name === 'monitor')!;
    const under = monitor.surface.some((box) => inPicture(box, state.camera, area, label!.anchor));
    expect(under).toBe(true);
  });

  it('covers none of the labelled Parts in a close-up of a row of them', async () => {
    const row: BoxNode[] = ['one', 'two', 'three', 'four'].map((name, i) => ({ name, box: [[12 * i, -4, -1], [12 * i + 3, 4, 1]], colour: WHITE }));
    // What fills the picture above and below them, as an opened housing does.
    const around: BoxNode[] = [{ name: 'over', box: [[-6, 12, -1], [45, 30, 1]], colour: WHITE }, { name: 'under', box: [[-6, -30, -1], [45, -12, 1]], colour: WHITE }];
    const { state, area, model, theme } = await settled('Look at {device view row} them.', { shapes: [...row, ...around], model: 'views:\n  row: { from: [0, 0, 1], look: [one, two, three, four] }\n' });
    const shown = Object.fromEntries(model.parts.map(({ name }) => [name, row.some((part) => part.name === name) ? 1 : 0]));
    const labels = placeLabels({ area, model, theme, cues: () => [] } as unknown as DrawContext<unknown>, state, shown);
    expect(labels).toHaveLength(4);
    for (const { box, text } of labels) {
      for (const [x, y] of [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.5, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]] as const) {
        const point: [number, number] = [box.x + x * box.width, box.y + y * box.height];
        const covered = model.parts.filter(({ name, box }) => shown[name] === 1 && inPicture(box, state.camera, area, point));
        expect(covered.map(({ name }) => name), `under "${text}"`).toEqual([]);
      }
    }
  });

  it('stays on one side of the product while the camera moves', async () => {
    const row: BoxNode[] = ['one', 'two', 'three'].map((name, i) => ({ name, box: [[12 * i, -4, -1], [12 * i + 3, 4, 1]], colour: WHITE }));
    const tall: BoxNode = { name: 'tall', box: [[-30, -30, -1], [-20, 30, 1]], colour: WHITE };
    const { project } = await loadVoicedProject(
      assemblyProject(join(work, String(made++)), { shapes: [...row, tall], model: 'views:\n  row: { from: [0.6, 0, 1], look: [one, two, three] }\n', beats: ['{ id: beat, say: "Look at {device view row 2s} {two label 0s} them.", hold: 4s }'] }),
      { openEngine: async () => expect.fail('opened a voice engine') },
    );
    const frame = frameRenderer(project.scene);
    const { cues } = project.timeline.chapters[0]!.beats[0]!;
    // The label's words are over or under its Part all the time, never beside it.
    for (let time = cues[1]!.time + 0.01; time < cues[1]!.time + 3; time += 0.05) {
      const svg = /data-etoki-role="part-label"[^]*?<\/text>/.exec(frame(time))![0];
      const [, x1, y1, x2, y2] = /points="([-\d.]+),([-\d.]+) ([-\d.]+),([-\d.]+)"/.exec(svg)!.map(Number);
      expect(Math.abs(y2! - y1!), `at ${time}`).toBeGreaterThan(Math.abs(x2! - x1!));
    }
  });
});

/** Whether a point of the picture is over a box, as its corners land in it. */
function inPicture({ min, max }: Box3, camera: Camera, area: PictureLayer['box'], [x, y]: [number, number]): boolean {
  const points = [min, max].flatMap((a) => [min, max].flatMap((b) => [min, max].map((c) => toArea(camera, area, [a[0], b[1], c[2]])!)));
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  return x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys);
}

describe('the boxes that follow a surface', () => {
  const shape = (positions: number[]): Shape => ({ path: ['a'], node: new Document().createNode(), material: null, attributes: new Map([['POSITION', { size: 3, values: new Float64Array(positions) }]]), indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) });

  it('hold a large flat triangle tightly, wherever it is', () => {
    const boxes = surfaceOf([shape([-0.5, -0.5, 0.1, 0.5, -0.5, 0.1, 0.5, 0.5, 0.1])]);
    expect(boxes.every(({ min, max }) => min[2] <= 0.1 && max[2] >= 0.1 && max[2] - min[2] < 0.01)).toBe(true);
    // The empty half of the square around the triangle stays empty.
    expect(boxes.some(({ min, max }) => min[0] < -0.4 && max[0] > -0.4 && min[1] < 0.4 && max[1] > 0.4)).toBe(false);
  });

  it('is a single box for a small thing', () => {
    expect(surfaceOf([shape([0, 0, 0, 0.02, 0, 0, 0.02, 0.02, 0.01])])).toHaveLength(1);
  });
});
