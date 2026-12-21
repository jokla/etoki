import { z } from 'zod';
import { ACTION_PRESETS, type CoreAction, type ResolvedCue } from '../stage/state.ts';
import { defineComponent } from './component.ts';

const Params = z
  .object({
    /** The video file, relative to the Script: an MP4 with H.264 video. */
    file: z.string().min(1),
  })
  .strict();

/** What Footage shows at one moment, for its painter. */
export interface FootageFrame {
  /** The video file, as the Script writes it. */
  file: string;
  /** Seconds into the file; past its end, the last frame stays. */
  time: number;
}

export const FOOTAGE_ACTIONS = [...ACTION_PRESETS.instance, 'play'] as const satisfies readonly CoreAction[];

/** Where the video stands: on its first frame until the first `play`, which runs it to its end. */
function footageTime(cues: readonly ResolvedCue[], time: number): number {
  const play = cues.find((c) => c.action === 'play');
  return play === undefined ? 0 : Math.max(0, time - play.time);
}

/** A finished video, such as a recording or a cinematic render, fitted whole into its area. `{<id> play}` plays it. */
export const footage = defineComponent<z.infer<typeof Params>>({
  type: 'footage',
  params: Params,
  actions: FOOTAGE_ACTIONS,
  files: ['file'],
  picture({ params, area, cues, time }) {
    const data: FootageFrame = { file: params.file, time: footageTime(cues(), time) };
    return { box: area, data };
  },
  draw: () => ({ kind: 'group', children: [] }),
});
