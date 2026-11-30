/**
 * The Kokoro model files the voice engine needs, kept in a per-user cache and served to
 * the render browser from there. They are downloaded once from the Hugging Face Hub at a
 * pinned revision; nothing is fetched at render time (ADR 0005).
 */
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** The Hugging Face repository HeadTTS loads: Kokoro-82M v1.0 ONNX with word timestamps. */
export const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped';
/** Pinned so every machine speaks with the same weights. */
export const MODEL_REVISION = 'dd4401a9add81ac692d20e240d22ec9dda82cc29';

/** Files every voice needs, relative to the model folder (fp32 weights: exports use WASM at fp32). */
const MODEL_FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model.onnx'];

/** The files one voice needs: the shared model plus the voice's style vectors. */
export function modelFiles(voice: string): string[] {
  return [...MODEL_FILES, `voices/${voice}.bin`];
}

/**
 * Names a folder holding the model files, for offline machines: the same layout as the
 * per-user cache (config.json, tokenizer.json, tokenizer_config.json, onnx/model.onnx,
 * voices/<voice>.bin). When it is set, Etoki never downloads; it uses that folder or fails.
 */
export const VOICE_MODEL_ENV = 'ETOKI_VOICE_MODEL';

/** The model is missing, broken or cannot be downloaded; the message says how to fix it. */
export class VoiceModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceModelError';
  }
}

/** The per-user cache: `<XDG cache or ~/.cache>/etoki/voice/<model>@<revision>`. */
export function voiceModelCacheDir(): string {
  const cache = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(cache, 'etoki', 'voice', `Kokoro-82M-v1.0-ONNX-timestamped@${MODEL_REVISION.slice(0, 12)}`);
}

/** Where the model lives: the folder ETOKI_VOICE_MODEL names, or else the per-user cache. */
export function voiceModelDir(): string {
  return process.env[VOICE_MODEL_ENV] || voiceModelCacheDir();
}

/** How to put the model in place by hand, for messages. */
function byHand(voice: string, into?: string): string {
  const files = `${modelFiles(voice).join(', ')} from https://huggingface.co/${MODEL_ID}/tree/${MODEL_REVISION}`;
  return into !== undefined
    ? `download ${files} into ${into}, keeping the onnx/ and voices/ subfolders`
    : `download ${files} into a folder, keeping the onnx/ and voices/ subfolders, and set ${VOICE_MODEL_ENV} to that folder`;
}

/** A VoiceModelError for a model in `dir` that the engine could not load, saying how to fix it. */
export function brokenVoiceModel(voice: string, dir: string, cause: string): VoiceModelError {
  const fix =
    process.env[VOICE_MODEL_ENV] !== undefined && process.env[VOICE_MODEL_ENV] !== ''
      ? `${byHand(voice, dir)} (the folder ${VOICE_MODEL_ENV} names)`
      : `delete ${dir} and render again to download it again, or ${byHand(voice)}`;
  // The cause is for diagnosis; browser stack frames are not.
  const reason = cause.replace(/\n\s*at [^;\n]*;?/g, '').replace(/\s*\n\s*/g, ' ');
  return new VoiceModelError(`Etoki could not load the voice model in ${dir}; its files may be incomplete or damaged. To fix it, ${fix}. (${reason})`);
}

/** Whether every file `voice` needs is in `dir`. */
export function hasVoiceModel(voice: string, dir = voiceModelDir()): boolean {
  return modelFiles(voice).every((file) => existsSync(join(dir, file)) && statSync(join(dir, file)).size > 0);
}

/**
 * Download whatever `voice` still needs into `dir`, saying so through `log`. Each file
 * is written beside its final name and renamed when complete, so an interrupted
 * download is never mistaken for a model.
 */
export async function ensureVoiceModel(voice: string, options: { dir?: string; log?: (line: string) => void } = {}): Promise<string> {
  const fromEnv = options.dir === undefined ? process.env[VOICE_MODEL_ENV] || undefined : undefined;
  const dir = options.dir ?? voiceModelDir();
  const missing = modelFiles(voice).filter((file) => !existsSync(join(dir, file)));
  if (missing.length === 0) return dir;
  if (fromEnv !== undefined) {
    throw new VoiceModelError(
      `The voice model is not in ${dir}, which ${VOICE_MODEL_ENV} names: it lacks ${missing.join(', ')}. ` +
        `Either ${byHand(voice, dir)}, or unset ${VOICE_MODEL_ENV} to let Etoki download it (about 330 MB, once) into ${voiceModelCacheDir()}.`,
    );
  }
  const log = options.log ?? (() => {});
  log(`Downloading the Kokoro voice model${missing.includes('onnx/model.onnx') ? ' (about 330 MB, once)' : ''} into ${dir}`);
  for (const file of missing) {
    const url = `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/${file}`;
    const target = join(dir, file);
    const partial = `${target}.part`;
    mkdirSync(dirname(target), { recursive: true });
    try {
      const response = await fetch(url);
      if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status}`);
      await pipeline(Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(partial));
      renameSync(partial, target);
    } catch (error) {
      rmSync(partial, { force: true });
      throw new VoiceModelError(
        `Etoki could not download the voice model file ${url} (${error instanceof Error ? error.message : String(error)}). ` +
          `Render again once online, or, on an offline machine, ${byHand(voice)}.`,
      );
    }
    log(`  downloaded ${file}`);
  }
  log(`The voice model is in ${dir}; later renders use it without downloading.`);
  return dir;
}
