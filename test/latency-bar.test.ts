/**
 * Through the frame function: the core latency bar Component (a measured span made of named segments, with
 * its total), observed through the frame function's SVG.
 */
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';

const script = join(import.meta.dirname, 'fixtures/latency-bar/scripts/latency-bar.yaml');
const project = loadProject(script);
const frame = frameRenderer(project.scene);
const doc = (time: number) => new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document;
const revealed = doc(project.timeline.duration - 0.01);
const bar = revealed.querySelector('[data-etoki-id="latency.bar"]')!;

type Box = [number, number, number, number];
/** A text's box, estimated at 0.55 em per character like the rest of Etoki. */
function textBox(t: Element): Box {
  const size = Number(t.getAttribute('font-size'));
  const width = t.textContent!.length * size * 0.55;
  const anchor = t.getAttribute('text-anchor') ?? 'start';
  const x = Number(t.getAttribute('x')) - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
  return [x, Number(t.getAttribute('y')) - size * 0.8, width, size * 1.05];
}
const overlap = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const segments = () => [...bar.querySelectorAll('[data-etoki-role="latency-segment"]')];

describe('the core latency bar', () => {
  it('states the total of its segments', () => {
    expect(revealed.querySelector('[data-etoki-id="latency"]')!.textContent).toContain('End-to-end latency: 23 ms');
  });

  it('labels every segment with its name and milliseconds, even the ones too narrow to hold them', () => {
    const text = bar.textContent!;
    for (const [name, ms] of [['Camera', 5], ['Frame router', 1], ['Detector', 14], ['Compositor', 2], ['Display', 1]] as const) {
      expect(text).toContain(name);
      expect(text).toMatch(new RegExp(`${name}\\D*?${ms} ms`));
    }
    expect(segments()).toHaveLength(5);
  });

  it('keeps labels apart and off the other segments, using leader lines for narrow ones', () => {
    const labels = [...bar.querySelectorAll('text')];
    const boxes = labels.map(textBox);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!), `${labels[i]!.textContent} × ${labels[j]!.textContent}`).toBe(false);
    }
    const rects = segments().map((r) => ['x', 'y', 'width', 'height'].map((a) => Number(r.getAttribute(a))) as Box);
    labels.forEach((label, i) => {
      const own = rects.filter((r) => overlap(r, boxes[i]!));
      // A label sits inside its own segment, or outside the bar altogether.
      expect(own.length, label.textContent!).toBeLessThanOrEqual(1);
    });
    const leaders = [...bar.querySelectorAll('[data-etoki-role="leader"]')];
    expect(leaders.length).toBeGreaterThan(0);
    // No leader line runs through a label.
    for (const leader of leaders) {
      const [[x, y1], [, y2]] = leader.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number)) as [[number, number], [number, number]];
      const crossed = labels.filter((_, i) => overlap(boxes[i]!, [x - 1, Math.min(y1, y2), 2, Math.abs(y2 - y1)]));
      expect(crossed.map((t) => t.textContent)).toEqual([]);
    }
  });

  it('stays inside its area of the stage', () => {
    // The stage is 918 px high; the area is its bottom 40%.
    const [, y, , h] = revealed.querySelector('[data-etoki-id="latency"]')!.getAttribute('data-etoki-box')!.split(' ').map(Number) as Box;
    expect(y).toBeGreaterThanOrEqual(918 * 0.6);
    expect(y + h).toBeLessThanOrEqual(918);
  });

  it('is empty, with no segment labels, before it is revealed', () => {
    const before = doc(0.1).querySelector('[data-etoki-id="latency.bar"]')!;
    expect(before.textContent).toBe('');
  });
});
