import { settledTime, type Scene } from './scene.ts';

/** One Snapshot to export: its name and the time of the settled frame it shows. */
export interface SnapshotPoint {
  name: string;
  beatId: string;
  /** Seconds from the start of the video. */
  time: number;
}

/**
 * Every Snapshot of a Scene, in Script order, at its Beat's settled frame (`settledTime`).
 * `everyBeat` adds the settled frame of every Beat the Script does not mark.
 */
export function snapshotPoints(scene: Scene, options: { everyBeat?: boolean } = {}): SnapshotPoint[] {
  const points: SnapshotPoint[] = [];
  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      // With everyBeat (the Director's review), unmarked Beats are named after the Beat; ids and Snapshot names share one namespace.
      const name = beat.snapshot ?? (options.everyBeat === true ? beat.id : undefined);
      if (name !== undefined) {
        points.push({ name, beatId: beat.id, time: settledTime(beat, scene.output.fps) });
      }
    }
  }
  return points;
}
