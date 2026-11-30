/**
 * The speech cache: each Beat's speech as the engine returned it, kept in the project
 * (`.etoki/voice/`), so re-rendering speaks only new or edited Beats. Committing it is
 * optional; a committed cache lets CI render without the model.
 *
 * Layout: one pair of files per speech, named by its key, a SHA-256 of the request sent
 * to the engine (all of it: words, voice, speed and anything added later, such as
 * pronunciations) and the engine's name (engine and
 * model versions, backend and precision):
 *   <key>.pcm   16-bit little-endian mono PCM at VOICE_SAMPLE_RATE
 *   <key>.json  { engine, request, words } with the engine's word timings
 * The `.json` is written last, so a speech counts as cached only once both are complete.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineWord, SpeakRequest, Speech } from './engine.ts';

/** The cache folder of the project rooted at `root`. */
export const speechCacheDir = (root: string) => join(root, '.etoki', 'voice');

export interface SpeechCache {
  /** The engine whose speech this cache holds (part of every key). */
  readonly engine: string;
  get(request: SpeakRequest): Speech | undefined;
  set(request: SpeakRequest, speech: Speech): void;
}

interface Entry {
  engine: string;
  request: SpeakRequest;
  words: EngineWord[];
}

/** The speech cache in `dir` for `engine`, a VoiceEngine's name. */
export function speechCache(dir: string, engine: string): SpeechCache {
  const key = (request: SpeakRequest) =>
    createHash('sha256')
      .update(JSON.stringify({ engine, request }))
      .digest('hex');
  return {
    engine,
    get(request) {
      const base = join(dir, key(request));
      if (!existsSync(`${base}.json`) || !existsSync(`${base}.pcm`)) return undefined;
      let entry: Entry;
      try {
        entry = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as Entry;
      } catch {
        return undefined;
      }
      const bytes = readFileSync(`${base}.pcm`);
      const pcm = new Int16Array(bytes.length >> 1);
      for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readInt16LE(i * 2);
      return { pcm, words: entry.words };
    },
    set(request, speech) {
      mkdirSync(dir, { recursive: true });
      const base = join(dir, key(request));
      const bytes = Buffer.alloc(speech.pcm.length * 2);
      speech.pcm.forEach((sample, i) => bytes.writeInt16LE(sample, i * 2));
      writeAtomically(`${base}.pcm`, bytes);
      const entry: Entry = { engine, request, words: speech.words };
      writeAtomically(`${base}.json`, `${JSON.stringify(entry, null, 2)}\n`);
    },
  };
}

function writeAtomically(file: string, data: string | Buffer) {
  writeFileSync(`${file}.part`, data);
  renameSync(`${file}.part`, file);
}
