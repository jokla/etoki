import type { Timeline } from '../timing/compile.ts';

/** One Chapter's slice of the video clock, and the base name of its clip and poster. */
export interface ChapterSegment {
  chapterId: string;
  /** `01-intro`: the Chapter's number in order, then its id. */
  name: string;
  from: number;
  to: number;
}

/** The segments to render as Chapter clips (and posters, taken at `from`), in Chapter order. */
export function chapterSegments(timeline: Timeline): ChapterSegment[] {
  const width = Math.max(2, String(timeline.chapters.length).length);
  return timeline.chapters.map((chapter, i) => ({
    chapterId: chapter.id,
    name: `${String(i + 1).padStart(width, '0')}-${chapter.id}`,
    from: chapter.start,
    to: chapter.end,
  }));
}
