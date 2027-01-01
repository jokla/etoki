/** Where recorded instruments come from, and how they get onto this computer: once, from pinned revisions, each file checked (ADR 0019). */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { RecordingSet } from './instruments.ts';
import { RECORDINGS } from './recordings.ts';

export interface Collection {
  title: string;
  /** An SPDX name. The full text is in `licences/<id>.txt`. */
  licence: 'CC0-1.0' | 'MIT';
  /** Who made it, for the notices. */
  by: string;
  home: string;
  /** Where a file of the pinned revision is. */
  url: (path: string) => string;
}

const github = (repository: string, revision: string) => ({
  home: `https://github.com/${repository}`,
  url: (path: string) => `https://raw.githubusercontent.com/${repository}/${revision}/${path.split('/').map(encodeURIComponent).join('/')}`,
});

export const COLLECTIONS = {
  vsco2: { title: 'Versilian Studios Chamber Orchestra 2: Community Edition', licence: 'CC0-1.0', by: 'Versilian Studios (Sam Gossner) and contributors', ...github('sgossner/VSCO-2-CE', '52ceb8232052f43e60090dbdccc6eff7d0252ac2') },
  vcsl: { title: 'Versilian Community Sample Library', licence: 'CC0-1.0', by: 'Versilian Studios (Sam Gossner) and contributors', ...github('sgossner/VCSL', '7f9e4b50cf48d03092cbcb8091c77bc67cd81409') },
  virtuosity: { title: 'Virtuosity Drums', licence: 'CC0-1.0', by: 'Versilian Studios and Karoryfer Samples', ...github('sfzinstruments/virtuosity_drums', '9f04cf9a734527edfbb0a4eee1f674e45bbf71bc') },
  sneakybass: { title: 'Sneakybass', licence: 'CC0-1.0', by: 'Karoryfer Samples', ...github('sfzinstruments/karoryfer.sneakybass', 'cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d') },
  musescore: { title: 'MuseScore_General SoundFont', licence: 'MIT', by: 'Frank Wen, Michael Cowgill, S. Christian Collins and MuseScore contributors', home: 'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/', url: (path: string) => `https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/${path}` },
} satisfies Record<string, Collection>;

const COLLECTION_OF: Readonly<Record<RecordingSet, keyof typeof COLLECTIONS>> = {
  piano: 'vsco2', violins: 'vsco2', cellos: 'vsco2', harp: 'vsco2', flute: 'vsco2', horn: 'vsco2', vibraphone: 'vcsl', bass: 'sneakybass', drums: 'virtuosity', xstick: 'vcsl', midi: 'musescore',
};

export interface RecordingFile {
  /** Its path below the library's folder. */
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}

/** The files of a set, in the order in which equally near ones are chosen. */
export function recordingFiles(set: RecordingSet): RecordingFile[] {
  const collection = COLLECTION_OF[set];
  return RECORDINGS[set].trim().split('\n').map((line) => {
    const [, sha256, bytes, path] = /^(\S+) (\d+) (.+)$/.exec(line)!;
    return { name: `${collection}/${path}`, url: COLLECTIONS[collection].url(path!), bytes: Number(bytes), sha256: sha256! };
  });
}

/** Names a folder that holds the recordings, for machines that are offline: laid out like the per-user cache. Etoki then never downloads any. */
export const SOUND_FILES_ENV = 'ETOKI_SOUND_FILES';

/** A recording is missing, damaged or cannot be downloaded; the message says how to fix it. */
export class SoundFilesError extends Error {}

const cacheDir = (): string => join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'etoki', 'sound');
export const soundFilesDir = (): string => process.env[SOUND_FILES_ENV] || cacheDir();

const sizeOf = (files: readonly RecordingFile[]): number => files.reduce((sum, f) => sum + f.bytes, 0);
export const megabytes = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

const missingFrom = (dir: string, sets: Iterable<RecordingSet>): RecordingFile[] => [...new Set(sets)].flatMap(recordingFiles).filter((file) => !existsSync(join(dir, file.name)));

export interface Library {
  /** A recording's bytes, the same ones every time: checked as they are read. */
  read(file: RecordingFile): Uint8Array;
}

/** Make sure that the recordings of `sets` are on this computer, downloading what is missing. */
export async function ensureLibrary(sets: Iterable<RecordingSet>, log: (line: string) => void = () => {}): Promise<Library> {
  const dir = soundFilesDir();
  const missing = missingFrom(dir, sets);
  if (missing.length > 0) {
    if (process.env[SOUND_FILES_ENV]) {
      throw new SoundFilesError(
        `${missing.length} recordings of instruments are not in ${dir}, which ${SOUND_FILES_ENV} names, such as ${missing[0]!.name}. ` +
          `Copy the folder ${cacheDir()} from a computer that has run "npx etoki setup" in this project, or unset ${SOUND_FILES_ENV} to let Etoki download them (${megabytes(sizeOf(missing))}, once).`,
      );
    }
    log(`Downloading recorded instruments (${megabytes(sizeOf(missing))}, once) into ${dir}`);
    const waiting = [...missing];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let file = waiting.shift(); file !== undefined; file = waiting.shift()) await download(file, dir).catch((error: unknown) => {
        waiting.length = 0;
        throw error;
      });
    }));
    log('Recorded instruments: ready; later renders use them without downloading.');
  }
  return { read: (file) => readChecked(file, join(dir, file.name)) };
}

function readChecked(file: RecordingFile, path: string): Uint8Array {
  const bytes = readFileSync(path);
  if (sha256(bytes) !== file.sha256) throw new SoundFilesError(`${path} is not the recording that Etoki expects; delete it and run "npx etoki setup" to download it again`);
  return bytes;
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** Seconds without a single byte after which a download is given up, however long the whole takes on a slow connection. */
const STALLED = 30;
/** Seconds to wait before a second and a third try. */
const AGAIN = [1, 4];
/** Answers of a server that may be different a moment later: too slow, too many requests, or trouble of its own. */
const passing = (status: number): boolean => status === 408 || status === 429 || status >= 500;

/** An answer that asking again will not change. */
class Refused extends Error {}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const stop = new AbortController();
  const stalled = () => stop.abort(new Error(`nothing came for ${STALLED} s`));
  let timer = setTimeout(stalled, STALLED * 1000);
  try {
    const response = await fetch(url, { signal: stop.signal });
    if (!response.ok) throw new (passing(response.status) ? Error : Refused)(`HTTP ${response.status}`);
    const parts: Uint8Array[] = [];
    for await (const part of response.body ?? []) {
      parts.push(part);
      clearTimeout(timer);
      timer = setTimeout(stalled, STALLED * 1000);
    }
    return Buffer.concat(parts);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPatiently(url: string): Promise<Uint8Array> {
  for (const wait of AGAIN) {
    try {
      return await fetchBytes(url);
    } catch (error) {
      if (error instanceof Refused) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    }
  }
  return fetchBytes(url);
}

async function download(file: RecordingFile, dir: string): Promise<void> {
  const target = join(dir, file.name);
  const partial = `${target}.${process.pid}.part`;
  try {
    const bytes = await fetchPatiently(file.url);
    if (sha256(bytes) !== file.sha256) throw new Error('it is not the file that Etoki expects');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(partial, bytes);
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { force: true });
    throw new SoundFilesError(
      `Etoki could not download the recording ${file.url} (${error instanceof Error ? error.message : String(error)}). ` +
        `Run "npx etoki setup" once online; for a computer that is offline, copy ${cacheDir()} from one that is not and set ${SOUND_FILES_ENV} to the copy. The Score "analog-synth-pulse" needs no recordings.`,
    );
  }
}
