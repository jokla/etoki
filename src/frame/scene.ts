import type { Box } from '../display/list.ts';
import type { PluginBundle } from '../plugins/plugin.ts';
import type { OutputSettings, Theme } from '../project/settings.ts';
import type { StageInstance } from '../script/schema.ts';
import type { Icons } from '../styles/icon.ts';
import type { Style } from '../styles/style.ts';
import type { Timeline } from '../timing/compile.ts';

/** What is known about a video file without decoding it. */
export interface MediaInfo {
  /** Seconds. */
  duration: number;
  /** Whether it has sound; absent when it has none. */
  sound?: true;
  /** Seconds into the video at which its sound begins; absent when it does from the start. */
  soundBegins?: number;
}

/**
 * Everything needed to draw any frame of one Script, as plain JSON: the loaded project
 * reduced to what the frame function reads. The renderer and the Presentation ship it
 * into the browser as is. Core Components are part of the frame function; Plugin
 * Components travel inside the Scene as bundled code, so the browser draws them too.
 */
export interface Scene {
  output: OutputSettings;
  theme: Theme;
  /** The project's Style; absent when it has none. `theme` then has its colours. */
  style?: Style;
  /** The icons the Script and its Models name; absent when they name none. */
  icons?: Icons;
  timeline: Timeline;
  stage: StageInstance[];
  /** Loaded Model data by the name the Script gives it. */
  models: Record<string, unknown>;
  /** The files the stage shows (`Component.files`), by name as the Script writes them; absent when it shows none. */
  media?: Record<string, MediaInfo>;
  /** UTF-8 text of source files referenced by Components (`Component.textFiles`), by path as the Script writes them; absent when there are none. */
  sources?: Record<string, string>;
  /** Names of the files Plugins prepared, by the Model they belong to; absent when there are none. */
  prepared?: Record<string, string[]>;
  /** The project's Plugins, bundled; their Components join the core ones. */
  plugins?: PluginBundle[];
}

/** The name, among all files of a project, of one a Plugin prepared for a Model. */
export const preparedName = (model: string, file: string) => `model:${model}/${file}`;

/** The name, among all files of a project, of what an instance calls `file`: a file prepared for its Model comes before one the Script names. */
export function preparedFile(scene: Scene, instance: string, file: string): string {
  const model = scene.stage.find((i) => i.id === instance)?.model;
  return model !== undefined && scene.prepared?.[model]?.includes(file) === true ? preparedName(model, file) : file;
}

/** Share of the frame height reserved for captions at the bottom, in every version. */
export const CAPTION_BAND = 0.15;

/** The caption band, in stage coordinates. */
export function captionBand(output: OutputSettings): Box {
  const height = Math.round(output.height * CAPTION_BAND);
  return { x: 0, y: output.height - height, width: output.width, height };
}

/** Where Components lay out: the whole frame above the caption band. */
export function stageArea(output: OutputSettings): Box {
  return { x: 0, y: 0, width: output.width, height: output.height - captionBand(output).height };
}

/** An instance's area (fractions of the stage) in frame pixels, inside `stage` (the stage area). */
export function areaBox(area: { x: number; y: number; width: number; height: number }, stage: Box): Box {
  return { x: stage.x + area.x * stage.width, y: stage.y + area.y * stage.height, width: area.width * stage.width, height: area.height * stage.height };
}

/** Frames needed to show [from, to) at `fps`: rounded up, so a Beat's hold is never cut short. */
export function frameCount(from: number, to: number, fps: number): number {
  return Math.max(1, Math.ceil((to - from) * fps - 1e-6));
}

/**
 * The time of a Beat's settled frame: the last frame the video shows for it, half a frame
 * before its end, so the next Beat's Cues (one may fire on its first word, at the Beat's
 * end) have not started. Snapshots, Chapter posters and the Presentation all show this frame.
 */
export function settledTime(beat: { start: number; end: number }, fps: number): number {
  return Math.max(beat.start, beat.end - 0.5 / fps);
}
