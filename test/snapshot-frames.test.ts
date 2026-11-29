/** Through the frame function, for Snapshots: which frames are exported, and what they show. */
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { snapshotPoints } from '../src/frame/snapshots.ts';
import { loadProject } from '../src/project/load.ts';
import { interFontFaceCss } from '../src/render/fonts.ts';

const snapshots = join(import.meta.dirname, 'fixtures/snapshots/scripts/snapshots.yaml');

describe('Snapshot frames', () => {
  it('lists Snapshots named after the Beat or explicitly, at the settled frame of their Beat', () => {
    const points = snapshotPoints(loadProject(snapshots).scene);
    expect(points.map((p) => [p.name, p.beatId])).toEqual([
      ['opening', 'opening'],
      ['both-shown', 'closing'],
    ]);
    const [opening, closing] = points;
    expect(opening!.time).toBeGreaterThan(1);
    expect(closing!.time).toBeGreaterThan(opening!.time);
  });

  it('shows what the Beat has revealed so far, with fonts embedded and nothing external', () => {
    const project = loadProject(snapshots);
    const frame = frameRenderer(project.scene);
    const [opening, closing] = snapshotPoints(project.scene);
    const svgOf = (time: number) => frame(time, { captions: false, fontFaceCss: interFontFaceCss() });
    const visibility = (svg: string, id: string) =>
      (new DOMParser().parseFromString(svg, 'image/svg+xml') as unknown as Document).querySelector(`[data-etoki-id="${id}"]`)?.getAttribute('data-etoki-visibility');

    expect(visibility(svgOf(opening!.time), 'first')).toBe('visible');
    expect(visibility(svgOf(opening!.time), 'second')).toBe('hidden');
    expect(visibility(svgOf(closing!.time), 'second')).toBe('visible');
    const svg = svgOf(closing!.time);
    expect(svg).toContain('@font-face');
    expect(svg).not.toMatch(/(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!data:|#)/);
  });
});
