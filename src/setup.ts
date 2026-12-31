/** `etoki setup`: download what a project needs besides its npm packages, saying what and how big. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { BrowserError, launchBrowser } from './browser.ts';
import type { RecordingSet } from './sound/instruments.ts';
import { ensureLibrary, soundFilesDir } from './sound/library.ts';
import { ensureVoiceModel, hasVoiceModel, voiceModelDir } from './voice/model.ts';

export interface SetupOptions {
  /** The voice whose model to download; undefined in a project without a voice, or outside one. */
  voice: string | undefined;
  /** The recorded instruments that the project's Bed plays. */
  recordings?: readonly RecordingSet[];
  log: (line: string) => void;
  /** Replaces trying and downloading Chromium; for tests. */
  browser?: BrowserSteps;
}

export interface BrowserSteps {
  /** Start it once; a BrowserError says why it cannot. */
  start(): Promise<void>;
  download(): Promise<void>;
}

const chromium: BrowserSteps = {
  start: async () => (await launchBrowser()).close(),
  download: () =>
    new Promise((done, failed) => {
      const cli = join(dirname(createRequire(import.meta.url).resolve('playwright/package.json')), 'cli.js');
      // Only the headless one: the full browser is 400 MB more, and Etoki never opens a window.
      const child = spawn(process.execPath, [cli, 'install', '--only-shell', 'chromium'], { stdio: ['ignore', 'inherit', 'inherit'] });
      child.once('error', failed);
      child.once('exit', (code) => (code === 0 ? done() : failed(new BrowserError('missing', 'Etoki could not download its Chromium. Check the connection (and a proxy, if you have one: set HTTPS_PROXY), then run "npx etoki setup" again.'))));
    }),
};

/** Everything downloaded already is left alone, so running it again is safe and quick. */
export async function setUp({ voice, recordings = [], log, browser = chromium }: SetupOptions): Promise<void> {
  try {
    await browser.start();
    log('Chromium: ready');
  } catch (error) {
    if (!(error instanceof BrowserError) || error.reason !== 'missing') throw error;
    log('Chromium: downloading (about 130 MB, 290 MB on disk, once for all your projects)');
    await browser.download();
    await browser.start();
    log('Chromium: ready');
  }
  if (voice !== undefined) {
    if (!hasVoiceModel(voice)) await ensureVoiceModel(voice, { log });
    log(`Voice "${voice}": ready (in ${voiceModelDir()})`);
  }
  if (recordings.length > 0) {
    await ensureLibrary(recordings, log);
    log(`Recorded instruments for the Bed: ready (in ${soundFilesDir()})`);
  }
}
