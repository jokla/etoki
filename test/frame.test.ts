import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';

const oneBeat = join(import.meta.dirname, 'fixtures/one-beat/scripts/one-beat.yaml');

function frameAt(scriptPath: string, time: number, options?: { captions?: boolean }) {
  const project = loadProject(scriptPath);
  const svg = frameRenderer(project.scene)(time, options);
  return new DOMParser().parseFromString(svg, 'image/svg+xml') as unknown as Document;
}

const element = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`);

describe('frame function', () => {
  // At 150 words per minute, "A" lasts 0.24 s, so the Cue on "callout" fires at 0.24 s
  // and the appear transition (0.4 s) is over by 0.64 s.
  it('keeps the callout hidden before its Cue and shows it once the transition ends', () => {
    expect(element(frameAt(oneBeat, 0.1), 'note')?.getAttribute('data-etoki-visibility')).toBe('hidden');
    expect(element(frameAt(oneBeat, 1.0), 'note')?.getAttribute('data-etoki-visibility')).toBe('visible');
  });

  it('shows the current caption in the band at the bottom and lays the callout out above it', () => {
    const doc = frameAt(oneBeat, 1.0);
    const band = doc.querySelector('[data-etoki-role="caption-band"]')!;
    const [, bandTop, , bandHeight] = box(band);
    expect(band.textContent).toBe('A callout appears on cue.');
    // The band is the bottom 15% of a 1080-pixel frame.
    expect(bandTop + bandHeight).toBe(1080);
    expect(bandHeight).toBe(162);
    const [, noteTop, , noteHeight] = box(element(doc, 'note')!);
    expect(noteTop + noteHeight).toBeLessThanOrEqual(bandTop);
  });

  it('shows no caption text once the narration has ended, and none at all when captions are off', () => {
    // Narration ends at 1.84 s; the Beat holds for 1 s after that.
    expect(frameAt(oneBeat, 2.5).querySelector('[data-etoki-role="caption-band"]')!.textContent).toBe('');
    expect(frameAt(oneBeat, 1.0, { captions: false }).querySelector('[data-etoki-role="caption-band"]')!.textContent).toBe('');
  });
});

describe('stage instance areas', () => {
  const areas = join(import.meta.dirname, 'fixtures/areas/scripts/areas.yaml');

  // The stage is the 1920 x 918 area above the caption band; areas are fractions of it.
  it('lays each instance out inside its own area of the stage', () => {
    const doc = frameAt(areas, 1.0);
    const [lx, ly, lw, lh] = box(element(doc, 'left')!);
    expect(lx).toBeGreaterThanOrEqual(0);
    expect(lx + lw).toBeLessThanOrEqual(960);
    // Centred in its area: the left half.
    expect(lx + lw / 2).toBeCloseTo(480, -0.5);
    expect(ly + lh / 2).toBeCloseTo(459, -0.5);
    const [rx, ry, rw, rh] = box(element(doc, 'lower-right')!);
    expect(rx).toBeGreaterThanOrEqual(960);
    expect(ry).toBeGreaterThanOrEqual(459);
    expect(rx + rw / 2).toBeCloseTo(1440, -0.5);
    expect(ry + rh / 2).toBeCloseTo(688.5, -0.5);
  });
});

function box(el: Element): [number, number, number, number] {
  return el.getAttribute('data-etoki-box')!.split(' ').map(Number) as [number, number, number, number];
}
