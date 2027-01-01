import type { ComponentRegistry } from '../components/component.ts';
import { sceneComponents } from '../plugins/plugin.ts';
import { ProjectError } from '../project/problems.ts';
import { resolveStage } from '../stage/stage.ts';
import type { Scene } from './scene.ts';

/** One stretch of a file's own sound: `duration` seconds of it, starting `from` seconds into the file at `time` on the Script's clock. */
export interface SoundRun {
  file: string;
  time: number;
  from: number;
  duration: number;
  /** Set when nothing else is to be heard with it. */
  alone?: true;
}

/** How loud a file's own sound is where a voice speaks over it: about 10 dB down, so the narration stays clear. */
export const UNDER_VOICE = 0.3;

/**
 * Everything heard in a Scene besides the voice: the sound of what its instances play
 * (`Component.sound`), for as long as they are on screen.
 */
export function soundRuns(scene: Scene, registry: ComponentRegistry = sceneComponents(scene.plugins)): SoundRun[] {
  const resolved = resolveStage(scene, registry);
  if (!resolved.ok) throw new ProjectError(resolved.problems);
  const { stage } = resolved;
  const { fps } = scene.output;
  return stage.instances.flatMap((inst) => {
    const runs = inst.component.sound?.({ params: inst.params, media: scene.media ?? {}, cues: stage.cuesAt(inst.id, Infinity) }) ?? [];
    return runs.flatMap((run) => {
      // Cut at the frames where the instance comes and goes.
      const end = run.time + run.duration;
      const heard: SoundRun[] = [];
      let since: number | undefined;
      const cut = (at: number) => {
        if (since !== undefined && at > since) heard.push({ ...run, time: since, from: run.from + since - run.time, duration: at - since });
        since = undefined;
      };
      for (let at = run.time, frame = Math.floor(run.time * fps) + 1; at < end; at = frame++ / fps) {
        if (stage.stateAt(inst.id, at).opacity <= 0) cut(at);
        else since ??= at;
      }
      cut(end);
      return heard;
    });
  });
}
