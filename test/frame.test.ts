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

  it('colours each word in the accent colour once it is spoken, karaoke style, and keeps it coloured', () => {
    const project = loadProject(oneBeat);
    const frame = frameRenderer(project.scene);
    const words = project.timeline.chapters[0]!.beats[0]!.words;
    const spokenAt = (time: number) => {
      const doc = new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document;
      const spoken = [...doc.querySelectorAll('[data-etoki-role="spoken-word"]')];
      for (const s of spoken) expect(s.getAttribute('fill')).toBe(project.scene.theme.accent);
      return spoken.map((s) => s.textContent);
    };
    words.forEach((word, i) => expect(spokenAt(word.start + 0.01)).toEqual(words.slice(0, i + 1).map((w) => w.text)));
  });

  it('keeps the last caption up, fully coloured, while the Beat holds after its narration', () => {
    // Narration ends at 1.84 s; the Beat holds for 1 s after that.
    const holding = frameAt(oneBeat, 2.5);
    expect(holding.querySelector('[data-etoki-role="caption-band"]')!.textContent).toBe('A callout appears on cue.');
    expect([...holding.querySelectorAll('[data-etoki-role="spoken-word"]')].map((w) => w.textContent).join(' ')).toBe('A callout appears on cue.');
  });

  it('shows no caption text when captions are off', () => {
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

describe('a frame of only what is seen', () => {
  const stageOf = (svg: string) => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml') as unknown as Document;
    let hidden = 0;
    for (const group of doc.querySelectorAll('[data-etoki-role="stage"] > [data-etoki-visibility="hidden"]')) {
      hidden += group.innerHTML.length;
      group.innerHTML = '';
      for (const name of ['transform', 'data-etoki-box']) group.removeAttribute(name);
    }
    return { hidden, svg: String(doc.documentElement) };
  };

  it.each(['two-beats/scripts/two-beats.yaml', 'graph/scripts/graph.yaml', 'areas/scripts/areas.yaml', 'one-beat/scripts/one-beat.yaml'])('is the whole one but for what is hidden, which it leaves out: %s', (script) => {
    const { scene } = loadProject(join(import.meta.dirname, 'fixtures', script));
    const frame = frameRenderer(scene);
    for (let i = 0; i <= 30; i++) {
      const time = (i * scene.timeline.duration) / 30;
      const seen = stageOf(frame(time, { seenOnly: true }));
      expect(seen.hidden).toBe(0);
      expect(seen.svg).toBe(stageOf(frame(time)).svg);
    }
  });

  it('has the camera go to what is hidden just the same', () => {
    const { scene } = loadProject(join(import.meta.dirname, 'fixtures/graph/scripts/graph.yaml'));
    const beat = scene.timeline.chapters[0]!.beats[1]!;
    beat.cues.push({ target: 'flowchart', action: 'hide', args: ['0s'], time: beat.start, beatId: beat.id });
    const frame = frameRenderer(scene);
    const viewBox = (svg: string) => /data-etoki-role="stage"[^>]*viewBox="([^"]+)"/.exec(svg)![1];
    const time = beat.end - 0.05;
    expect(frame(time)).toMatch(/data-etoki-id="flowchart"[^>]*data-etoki-visibility="hidden"/);
    expect(viewBox(frame(time))).not.toBe(viewBox(frame(0)));
    expect(viewBox(frame(time, { seenOnly: true }))).toBe(viewBox(frame(time)));
  });
});
