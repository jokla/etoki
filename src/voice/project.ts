/**
 * Load a project with its voice: when `etoki.yaml` names a voice, prepare it first and
 * load the project with the voice's word timings. Models that a Plugin prepares are prepared
 * here too, so every command loads its project through this.
 */
import { relative } from 'node:path';
import { PrepareError, Preparer, type PreparedModel, type PrepareReport } from '../plugins/prepare.ts';
import { finishProject, readProject, type PreparedModels, type Project, type ReadProject } from '../project/load.ts';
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
  /** Load as if `theme.style` named this Style. */
  style?: string;
}

export interface VoicedProject {
  project: Project;
  /** The prepared voice, when the project is voiced. */
  voice?: PreparedVoice;
  /** What Plugins prepared, when the project has Models they prepare. */
  prepared?: PrepareReport;
}

/** Like loadProject, plus the voice and prepared Models. A project with neither loads exactly as with loadProject. */
export async function loadVoicedProject(scriptPath: string, options: VoicedLoadOptions): Promise<VoicedProject> {
  const read = readProject(scriptPath, options.style);
  const { root, settings, script } = read;
  // Without valid inputs there is nothing to speak: finishProject throws with every problem.
  const voice =
    root === undefined || settings?.voice === undefined || script === undefined
      ? undefined
      : await prepareVoice(script, settings.voice, {
          openEngine: () => options.openEngine(settings.voice!),
          source: relative(root, read.scriptPath),
          ...(options.engineName !== undefined ? { cache: speechCache(speechCacheDir(root), options.engineName) } : {}),
        });
  const { report, ...prepared } = await prepareModels(read);
  const project = finishProject(read, voice !== undefined ? { timer: voice.timer } : {}, prepared);
  return { project, ...(voice !== undefined ? { voice } : {}), ...(report !== undefined ? { prepared: report } : {}) };
}

/** Have Plugins prepare the Models that need it, one after the other. Problems are returned with the others, never thrown. */
async function prepareModels(read: ReadProject): Promise<PreparedModels & { report?: PrepareReport }> {
  const models = new Map<string, PreparedModel | { problems: string[] }>();
  const waiting = [...read.models].filter(([, model]) => model.preparedBy !== undefined);
  if (waiting.length === 0 || read.root === undefined) return { models, sources: [] };
  const preparer = new Preparer(read.root);
  try {
    for (const [name, { file, shown, data, preparedBy }] of waiting) {
      try {
        models.set(name, await preparer.prepare({ file, shown, data, ...preparedBy! }));
      } catch (error) {
        if (!(error instanceof PrepareError)) throw error;
        models.set(name, { problems: error.plugin ? error.problems : error.problems.map((p) => `${shown}: ${p}`) });
      }
    }
  } finally {
    await preparer.close();
  }
  return { models, sources: [...preparer.sources], report: preparer.report };
}

/**
 * The real engine with the speech cache: Beats already in the project's cache are not
 * spoken, so the model is needed only when one is missing. Then it is downloaded into the
 * per-user cache the first time (saying so through `log`) and HeadTTS starts in the
 * pinned browser.
 */
export function localVoice(log: (line: string) => void): VoicedLoadOptions {
  return {
    openEngine: async (settings) => openHeadTtsEngine({ modelDir: await ensureVoiceModel(settings.name, { log }), voice: settings.name }),
    engineName: headTtsEngineName(),
  };
}

/**
 * For a long-running server such as the preview: the engine is opened when first needed
 * and kept for every later load, so an edit does not start the browser and load the model
 * again. It is opened again only for another voice (whose files may need downloading) or
 * after it failed. `close` closes it.
 */
export function keptOpenVoice(options: VoicedLoadOptions): VoicedLoadOptions & { close(): Promise<void> } {
  let kept: { voice: string; engine: Promise<VoiceEngine> } | undefined;
  const drop = async () => {
    const dropped = kept;
    kept = undefined;
    await (await dropped?.engine.catch(() => undefined))?.close();
  };
  return {
    ...options,
    async openEngine(settings) {
      if (kept?.voice !== settings.name) {
        await drop();
        const opening = { voice: settings.name, engine: options.openEngine(settings) };
        opening.engine.catch(() => {
          if (kept === opening) kept = undefined;
        });
        kept = opening;
      }
      const engine = await kept.engine;
      return {
        name: engine.name,
        async speak(request) {
          try {
            return await engine.speak(request);
          } catch (error) {
            await drop();
            throw error;
          }
        },
        // Kept open for the next load; closed by `close`.
        async close() {},
      };
    },
    close: drop,
  };
}

/** How a prepared voice is reported: `Spoke N Beats with <voice>, M from the cache, in X s`. */
export function spokeLine(voice: PreparedVoice, ms: number): string {
  return `Spoke ${voice.spoken} Beat${voice.spoken === 1 ? '' : 's'} with ${voice.settings.name}, ${voice.cached} from the cache, in ${(ms / 1000).toFixed(2)} s`;
}
