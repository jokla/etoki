import { settledTime } from '../frame/scene.ts';
import type { Timeline } from '../timing/compile.ts';

/** One Chapter's clip: its slice of the video clock, its poster frame, and the base name of both files. */
export interface ChapterClip {
  chapterId: string;
  /** `01-intro`: the Chapter's number in order, then its id. */
  name: string;
  from: number;
  to: number;
  /** Time of the poster: the settled frame of the Chapter's last Beat, so it shows the finished picture. */
  poster: number;
}

/** The Chapter clips to render, in Chapter order. */
export function chapterClips(timeline: Timeline, fps: number): ChapterClip[] {
  const width = Math.max(2, String(timeline.chapters.length).length);
  return timeline.chapters.map((chapter, i) => ({
    chapterId: chapter.id,
    name: `${String(i + 1).padStart(width, '0')}-${chapter.id}`,
    from: chapter.start,
    to: chapter.end,
    poster: settledTime(chapter.beats.at(-1)!, fps),
  }));
}
