/**
 * Through the frame function: the core timeline Component (lanes over time with blocks and a moving "now"
 * line) and the `play` Cue, observed through the frame function's SVG.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { afterAll, describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject, type Project } from '../src/project/load.ts';
import { ProjectError } from '../src/project/problems.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-timeline-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;

const MODEL = `length: 100
timeScale: 60
lanes:
  - id: frames
    label: Frames
    blocks:
      - { id: frame-0, start: 0, end: 16.667, label: "0" }
      - { id: frame-1, start: 16.667, end: 33.333, label: "1" }
  - id: gpu
    label: GPU
    blocks:
      - { id: detector-0, start: 0, end: 14, label: detector, style: busy }
      - { id: clash, start: 50, end: 60, style: overlap }
`;

function project(say: string, model = MODEL, params = ''): Project {
  const root = join(work, `p${counter++}`);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'etoki.yaml'), 'etoki: 1\n');
  writeFileSync(join(root, 'cycle.yaml'), model);
  writeFileSync(
    join(root, 'scripts/test.yaml'),
    `etoki: 1
title: Timeline
models:
  cycle: ../cycle.yaml
stage:
  - id: schedule
    component: timeline
    model: cycle
    visible: true${params}
chapters:
  - id: main
    beats:
      - id: one
        say: ${JSON.stringify(say)}
        hold: 3s
`,
  );
  return loadProject(join(root, 'scripts/test.yaml'));
}

function frames(p: Project) {
  const frame = frameRenderer(p.scene, p.components);
  return (time: number) => new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document;
}
const cueTime = (p: Project) => p.timeline.chapters[0]!.beats[0]!.cues[0]!.time;
const el = (doc: Document, id: string) => doc.querySelector(`[data-etoki-id="${id}"]`);
const box = (doc: Document, id: string) => el(doc, id)!.getAttribute('data-etoki-box')!.split(' ').map(Number) as [number, number, number, number];
/** The x the now line is drawn at. */
const nowX = (doc: Document) => {
  const [x, , w] = box(doc, 'schedule.now');
  return x + w / 2;
};

describe('the timeline', () => {
  const doc = frames(project('Watch the cycle.'))(0.1);

  it('draws every lane and block of its Model at their clock positions', () => {
    for (const id of ['frames', 'gpu', 'frame-0', 'frame-1', 'detector-0', 'clash']) expect(el(doc, `schedule.${id}`), id).not.toBeNull();
    const [x0, , w0] = box(doc, 'schedule.frame-0');
    const [x1] = box(doc, 'schedule.frame-1');
    const [xd, , wd] = box(doc, 'schedule.detector-0');
    expect(x1).toBeCloseTo(x0 + w0, 3);
    expect(xd).toBeCloseTo(x0, 3);
    expect(wd / w0).toBeCloseTo(14 / 16.667, 3);
    expect(el(doc, 'schedule.frames')!.textContent).toContain('Frames');
  });

  it('draws overlap blocks in the warning colour', () => {
    expect(el(doc, 'schedule.clash')!.querySelector('rect')?.getAttribute('fill') ?? el(doc, 'schedule.clash')!.getAttribute('fill')).toBe('#d1452c');
  });

  it('puts the now line at the start of its clock before any play', () => {
    expect(nowX(doc)).toBeCloseTo(box(doc, 'schedule.frame-0')[0], 3);
  });
});

describe('play', () => {
  it('moves the now line from one clock time to another during the Cue', () => {
    const p = project('Frame {schedule play 0ms..16.7ms 1s} zero.');
    const at = frames(p);
    const start = cueTime(p);
    const begin = at(start);
    const middle = at(start + 0.5);
    const end = at(start + 1.5);
    const x0 = box(begin, 'schedule.frame-0')[0];
    const x1 = box(begin, 'schedule.frame-1')[0];
    expect(nowX(begin)).toBeCloseTo(x0, 3);
    expect(nowX(middle)).toBeGreaterThan(x0 + 1);
    expect(nowX(middle)).toBeLessThan(x1 - 1);
    // 16.7 ms is a hair after frame 1 starts at 16.667 ms.
    expect(nowX(end)).toBeCloseTo(x1 + (box(begin, 'schedule.frame-1')[2] * 0.033) / 16.667, 1);
    expect(el(end, 'schedule.now')!.textContent).toContain('16.7 ms');
  });

  it('takes as long as the clock range times the Model time scale unless given a duration', () => {
    const p = project('Frame {schedule play 0ms..16.7ms} zero.');
    const at = frames(p);
    const start = cueTime(p);
    // timeScale 60: 16.7 ms of clock last about one second.
    expect(nowX(at(start + 0.9))).toBeLessThan(nowX(at(start + 1.1)));
    expect(nowX(at(start + 1.1))).toBeCloseTo(nowX(at(start + 2)), 3);
  });

  it('is reported when its range is not written as <from>..<to>', () => {
    try {
      project('Frame {schedule play soon} zero.');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ProjectError);
      expect((e as ProjectError).problems.join('\n')).toMatch(/play.*0ms\.\.16\.7ms/);
    }
  });
});

describe('dim on one block', () => {
  /** The opacity a node is seen at: its own times every ancestor's, each clamped to 0..1 as SVG does. */
  const seen = (node: Element | null): number =>
    node === null ? 1 : Math.min(1, Math.max(0, Number(node.getAttribute('opacity') ?? 1))) * seen(node.parentElement);
  /** The lowest opacity any drawn shape inside a node is seen at. */
  const faintest = (node: Element | null): number => Math.min(...[...node!.querySelectorAll('rect, text')].map(seen));

  it('keeps that block clear while its own lane and every other block fade', () => {
    const p = project('Frame zero goes to the {detector-0 dim} detector.');
    const at = frames(p);
    const before = at(cueTime(p) - 0.01);
    const after = at(cueTime(p) + 1);
    /** How far an element has faded since before the Cue. */
    const faded = (id: string) => faintest(el(after, `schedule.${id}`)) / faintest(el(before, `schedule.${id}`));
    expect(faded('detector-0')).toBeCloseTo(1, 3);
    expect(faded('frame-0')).toBeCloseTo(0.3, 3);
    expect(faded('clash')).toBeCloseTo(0.3, 3);
    // The lane's own background and label fade too.
    expect(faded('gpu')).toBeCloseTo(0.3, 3);
  });
});

describe('a timeline Model with problems', () => {
  it('is reported with the field at fault', () => {
    try {
      project('Hello.', 'length: 100\nlanes:\n  - id: gpu\n    blocks:\n      - { start: 0, end: soon }\n');
      expect.unreachable();
    } catch (e) {
      expect((e as ProjectError).problems.join('\n')).toMatch(/end/);
    }
  });
});

describe('the timeline title', () => {
  it('sits above the now line and its time, so the two never read as one line, even at 0 ms', () => {
    const doc = frames(project('Watch the cycle.', MODEL, '\n    params: { title: 100 ms cycle }'))(0.1);
    const title = [...el(doc, 'schedule')!.querySelectorAll('text')].find((t) => t.textContent === '100 ms cycle')!;
    const [nx, ny, nw] = box(doc, 'schedule.now');
    const size = Number(title.getAttribute('font-size'));
    const tx = Number(title.getAttribute('x'));
    const ty = Number(title.getAttribute('y'));
    const [, tt, , th] = [tx, ty - size * 0.8, title.textContent!.length * size * 0.55, size * 1.05];
    expect(tt + th + 8).toBeLessThanOrEqual(ny);
    expect(nx + nw).toBeGreaterThan(tx);
  });
});
