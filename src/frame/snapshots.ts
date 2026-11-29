import type { Scene } from './scene.ts';

/** One Snapshot to export: its name and the time of the settled frame it shows. */
export interface SnapshotPoint {
  name: string;
  beatId: string;
  /** Seconds from the start of the video. */
  time: number;
}

/**
 * Every Snapshot of a Scene, in Script order. The settled frame is the last frame the
 * video shows for the Beat (half a frame before its end, so the next Beat's Cues have
 * not started).
 */
export function snapshotPoints(scene: Scene): SnapshotPoint[] {
  const points: SnapshotPoint[] = [];
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      if (beat.snapshot !== undefined) {
        points.push({ name: beat.snapshot, beatId: beat.id, time: Math.max(beat.start, beat.end - 0.5 / scene.output.fps) });
      }
    }
  }
  return points;
}
