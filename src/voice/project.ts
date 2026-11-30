/**
 * Load a project with its voice: when `etoki.yaml` names a voice, prepare it first and
 * load the project with the voice's word timings. Every command that needs the voiced
 * timeline goes through here.
 */
import { relative, resolve } from 'node:path';
import { loadProject, readSettingsAndScript, type Project } from '../project/load.ts';
import type { VoiceSettings } from '../project/settings.ts';
import { speechCache, speechCacheDir } from './cache.ts';
import type { VoiceEngine } from './engine.ts';
import { headTtsEngineName, openHeadTtsEngine } from './headtts.ts';
import { ensureVoiceModel } from './model.ts';
import { prepareVoice, type PreparedVoice } from './prepare.ts';

export interface VoicedLoadOptions {
  /** Opens the voice engine for these settings; called only when a Beat has to be spoken. */
  openEngine: (settings: VoiceSettings) => Promise<VoiceEngine>;
  /**
   * The name the opened engine will have (VoiceEngine.name). Given, speech is cached in
   * the project's `.etoki/voice/` under it, and only Beats missing there are spoken.
   */
  engineName?: string;
}

export interface VoicedProject {
  project: Project;
  /** The prepared voice, when the project is voiced. */
  voice?: PreparedVoice;
}

/** Like loadProject, plus the voice. An unvoiced project loads exactly as before. */
export async function loadVoicedProject(scriptPath: string, options: VoicedLoadOptions): Promise<VoicedProject> {
  const inputs = readSettingsAndScript(scriptPath);
  const settings = inputs?.settings.voice;
  // Without valid inputs loadProject throws with every problem; without a voice it is month one.
  if (inputs === undefined || settings === undefined) return { project: loadProject(scriptPath) };
  const voice = await prepareVoice(inputs.script, settings, {
    openEngine: () => options.openEngine(settings),
    source: relative(inputs.root, resolve(scriptPath)),
    ...(options.engineName !== undefined ? { cache: speechCache(speechCacheDir(inputs.root), options.engineName) } : {}),
  });
  return { project: loadProject(scriptPath, { timer: voice.timer }), voice };
}

/**
 * The real engine with the speech cache: Beats already in the project's cache are not
 * spoken, so the model is needed (and downloaded) only when one is missing.
 */
export function localVoice(log: (line: string) => void): VoicedLoadOptions {
  return { openEngine: localVoiceEngine(log), engineName: headTtsEngineName() };
}

/**
 * Opens the real engine: downloads the model into the per-user cache the first time
 * (saying so through `log`), then starts HeadTTS in the pinned browser.
 */
export function localVoiceEngine(log: (line: string) => void): VoicedLoadOptions['openEngine'] {
  return async (settings) => openHeadTtsEngine({ modelDir: await ensureVoiceModel(settings.name, { log }), voice: settings.name });
}

/** How a prepared voice is reported: `Spoke N Beats with <voice>, M from the cache, in X s`. */
export function spokeLine(voice: PreparedVoice, ms: number): string {
  return `Spoke ${voice.spoken} Beat${voice.spoken === 1 ? '' : 's'} with ${voice.settings.name}, ${voice.cached} from the cache, in ${(ms / 1000).toFixed(2)} s`;
}
