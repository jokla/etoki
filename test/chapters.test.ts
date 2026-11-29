/** Through the frame function: Chapter clips end on the settled frame of the Chapter's last Beat, which is also their poster. */
import { join } from 'node:path';
import { DOMParser } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { frameRenderer } from '../src/frame/frame.ts';
import { settledTime } from '../src/frame/scene.ts';
import { loadProject } from '../src/project/load.ts';
import { chapterClips } from '../src/render/chapters.ts';

const twoChapters = join(import.meta.dirname, 'fixtures/two-chapters/scripts/two-chapters.yaml');

describe('Chapter clips', () => {
  const project = loadProject(twoChapters);
  const fps = project.settings.output.fps;
  const clips = chapterClips(project.timeline, fps);
  const frame = frameRenderer(project.scene);
  const visibility = (time: number, id: string) =>
    (new DOMParser().parseFromString(frame(time), 'image/svg+xml') as unknown as Document).querySelector(`[data-etoki-id="${id}"]`)?.getAttribute('data-etoki-visibility');

  it('are numbered in Chapter order and named by Chapter id', () => {
    expect(clips.map((s) => s.name)).toEqual(['01-intro', '02-wrap-up']);
  });

  it('each span exactly their Chapter on the video clock', () => {
    expect(clips.map((s) => [s.from, s.to])).toEqual(project.timeline.chapters.map((c) => [c.start, c.end]));
  });

  it("end on a frame identical to the settled frame of the Chapter's last Beat", () => {
    project.timeline.chapters.forEach((chapter, i) => {
      const clip = clips[i]!;
      const frames = Math.ceil((clip.to - clip.from) * fps - 1e-6);
      const lastFrame = frame(clip.from + (frames - 1) / fps);
      expect(lastFrame).toBe(frame(settledTime(chapter.beats.at(-1)!, fps)));
    });
  });

  it("have a poster showing their own Chapter's finished picture, not the previous Chapter's", () => {
    const [intro, wrapUp] = clips;
    expect(wrapUp!.poster).toBe(settledTime(project.timeline.chapters[1]!.beats.at(-1)!, fps));
    expect(visibility(intro!.poster, 'first')).toBe('visible');
    expect(visibility(intro!.poster, 'second')).toBe('hidden');
    expect(visibility(wrapUp!.poster, 'second')).toBe('visible');
  });
});
