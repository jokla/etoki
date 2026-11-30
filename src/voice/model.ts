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

/** Where the model lives: `<XDG cache or ~/.cache>/etoki/voice/<model>@<revision>`. */
export function voiceModelDir(): string {
  const cache = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(cache, 'etoki', 'voice', `Kokoro-82M-v1.0-ONNX-timestamped@${MODEL_REVISION.slice(0, 12)}`);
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
  const dir = options.dir ?? voiceModelDir();
  const missing = modelFiles(voice).filter((file) => !existsSync(join(dir, file)));
  if (missing.length === 0) return dir;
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
      throw new Error(`could not download the voice model file ${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
    log(`  downloaded ${file}`);
  }
  return dir;
}
