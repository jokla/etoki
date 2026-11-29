/** Seam A: Chapter clips end on the settled frame of the Chapter's last Beat. */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { loadProject } from '../src/project/load.ts';
import { chapterSegments } from '../src/render/chapters.ts';

const twoChapters = join(import.meta.dirname, 'fixtures/two-chapters/scripts/two-chapters.yaml');

describe('Chapter segments', () => {
  const project = loadProject(twoChapters);
  const segments = chapterSegments(project.timeline);

  it('are numbered in Chapter order and named by Chapter id', () => {
    expect(segments.map((s) => s.name)).toEqual(['01-intro', '02-wrap-up']);
  });

  it('each span exactly their Chapter on the video clock', () => {
    expect(segments.map((s) => [s.from, s.to])).toEqual(project.timeline.chapters.map((c) => [c.start, c.end]));
  });

  it("end on a frame identical to the settled frame of the Chapter's last Beat", () => {
    const frame = frameRenderer(project.scene);
    const fps = project.settings.output.fps;
    for (const segment of segments) {
      const frames = Math.ceil((segment.to - segment.from) * fps - 1e-6);
      const lastFrame = frame(segment.from + (frames - 1) / fps);
      // Just before the Chapter ends, the Beat is settled; at `to` the next Chapter has already begun.
      expect(lastFrame).toBe(frame(segment.to - 1e-6));
    }
  });
});
