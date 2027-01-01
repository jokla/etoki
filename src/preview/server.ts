/**
 * `etoki preview`: serve the Presentation of a Script from a local server and tell open
 * pages to reload when the Script, a Model, a local Plugin or a video it shows is saved. The Presentation is
 * rebuilt from the files whenever they change, so what is served is always what is on disk.
 * A voiced project's voice is prepared first (speaking only Beats whose narration changed)
 * and played in the Presentation.
 * A project with problems is shown as a page listing them (and printed to the terminal)
 * instead of stopping the server.
 */
import { BrowserError } from '../browser.ts';
import { projectFontFaceCss } from '../render/fonts.ts';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { preparedLine } from '../plugins/prepare.ts';
import { FAVICON } from '../presentation/favicon.ts';
import { buildPresentation, type PresentationInput } from '../presentation/html.ts';
import { ProjectError } from '../project/problems.ts';
import { SETTINGS_FILE } from '../project/settings.ts';
import { openRenderSession, type RenderSession } from '../render/browser.ts';
import { presentationFiles, presentationSound, presentationVoice } from '../render/render.ts';
import { SoundFilesError } from '../sound/library.ts';
import { VoiceModelError } from '../voice/model.ts';
import { keptOpenVoice, loadVoicedProject, localVoice, spokeLine, type VoicedLoadOptions } from '../voice/project.ts';

export interface PreviewOptions {
  /** The bundled in-page code of the Presentation (`dist/presentation.js`). */
  pageScript: string;
  /** The same for a project with sound (`dist/presentation-sound.js`). */
  soundPageScript?: string;
  /** `@font-face` rules with fonts as data URIs; by default the project's theme font, embedded. */
  fontFaceCss?: string;
  /** Port to listen on; 0 (default) picks a free one. */
  port?: number;
  /** Called with a line of terminal output on each (re)load; defaults to nothing. */
  log?: (line: string) => void;
  /** The bundled render page (`dist/page.js`) that encodes a voiced project's speech; by default the one next to the bundle. */
  renderPageScript?: string;
  /** How a voiced project's voice is spoken; by default the local engine with the project's speech cache. */
  voice?: VoicedLoadOptions;
}

export interface Preview {
  /** Address of the Presentation, with a trailing slash, on 127.0.0.1. */
  url: string;
  /** Problems found the last time the project was loaded; empty when it loaded cleanly. */
  readonly problems: string[];
  close(): Promise<void>;
}

// Icons and fonts change how it looks. Videos too, so that a project whose video was missing or unusable recovers once that is replaced.
const WATCHED = /\.(ya?ml|json|[cm]?[jt]s|svg|woff2?|ttf|otf|mp4|m4v|mov|wav)$/i;
// `.etoki` holds the speech cache and prepared Models, which the preview itself writes.
const SKIPPED = new Set(['node_modules', 'out', 'dist', '.git', '.scratch', '.claude', '.agents', '.etoki']);
const VERSION_PATH = '/__etoki/version';

/** Reload the page when the project's version changes. */
const RELOAD_SCRIPT = (version: string) =>
  `<script>(function(){var v=${JSON.stringify(version)};setInterval(function(){fetch(${JSON.stringify(VERSION_PATH)},{cache:'no-store'}).then(function(r){return r.text()}).then(function(n){if(n!==v)location.reload()}).catch(function(){})},500)})()</script>`;

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The folder that holds etoki.yaml (searching upwards), or the Script's folder if there is none. */
function projectRoot(scriptPath: string): string {
  const start = dirname(resolve(scriptPath));
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, SETTINGS_FILE))) return dir;
    if (dirname(dir) === dir) return start;
  }
}

/** What the last load that worked used beside the project's own folder. */
interface Used {
  /** The Plugins' folders. */
  folders: readonly string[];
  /** The files the stage shows, and those its Models are prepared from. */
  files: readonly string[];
}

/**
 * A fingerprint of every Script, Model, settings and Plugin source file of the project,
 * plus the folders of the Plugins it loaded and the files it shows (which may live outside it):
 * changes when any is saved.
 */
function fingerprint(root: string, { folders, files }: Used): string {
  const parts: string[] = [];
  const add = (file: string) => {
    const stat = statSync(file, { throwIfNoEntry: false });
    if (stat !== undefined) parts.push(`${file}:${stat.mtimeMs}:${stat.size}`);
  };
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name)) walk(join(dir, entry.name));
      } else if (WATCHED.test(entry.name)) {
        add(join(dir, entry.name));
      }
    }
  };
  walk(root);
  for (const folder of folders) if (existsSync(folder)) walk(folder);
  files.forEach(add);
  return String(parts.join('|').split('').reduce((hash, ch) => (Math.imul(hash, 31) + ch.charCodeAt(0)) | 0, 7));
}

function problemsPage(title: string, problems: string[]): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${FAVICON}` +
    `<style>body{margin:0;padding:24px;background:#111;color:#eee;font:15px/1.5 Inter,sans-serif}h1{font-size:20px;color:#f88}li{margin:6px 0;font-family:ui-monospace,monospace;font-size:13px}</style></head>` +
    `<body><h1>${problems.length} problem${problems.length === 1 ? '' : 's'} to fix before this can be shown</h1>` +
    `<ul data-etoki-problems>${problems.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>` +
    `<p>Save the Script or a Model and this page reloads.</p></body></html>`
  );
}

export async function startPreview(scriptPath: string, options: PreviewOptions): Promise<Preview> {
  const root = projectRoot(scriptPath);
  const log = options.log ?? (() => undefined);
  const problems: string[] = [];
  // Kept while the project has problems.
  let used: Used = { folders: [], files: [] };

  // One voice engine for the server's lifetime: after an edit only the changed Beats are spoken, without reloading the model.
  const voiceOptions = keptOpenVoice(options.voice ?? localVoice(log));
  // Opened when a voiced project is first shown and kept until the preview closes: it encodes the speech the page plays.
  let session: Promise<RenderSession> | undefined;
  // The page of the files' current version; rebuilt only when they change.
  let built: { version: string; page?: Promise<string> } | undefined;

  /** Reload when these change too, from the version now being built on. */
  function watch(current: { version: string }, now: Used): void {
    if (JSON.stringify(now) === JSON.stringify(used)) return;
    used = now;
    current.version = fingerprint(root, used);
  }

  async function build(current: { version: string }): Promise<string> {
    problems.length = 0;
    try {
      const started = performance.now();
      // The speech cache means only Beats whose narration changed are spoken again.
      const { project, voice, prepared } = await loadVoicedProject(scriptPath, voiceOptions);
      if (voice !== undefined) log(spokeLine(voice, performance.now() - started));
      if (prepared !== undefined) log(preparedLine(prepared));
      watch(current, { folders: project.plugins.map((p) => p.folder), files: [...project.files.values(), ...project.sources, ...(project.style?.files ?? [])] });
      const fontFaceCss = options.fontFaceCss ?? projectFontFaceCss(project);
      let clips: Map<string, Uint8Array> | undefined;
      let sound: PresentationInput['sound'];
      if (voice !== undefined || project.sound !== undefined) {
        if (session === undefined) {
          const opening = openRenderSession(fontFaceCss, undefined, options.renderPageScript);
          opening.catch(() => {
            if (session === opening) session = undefined;
          });
          session = opening;
        }
        if (voice !== undefined) clips = await presentationVoice(await session, project, voice);
        sound = await presentationSound(await session, project, { voice, log, bed: false });
      }
      const html = buildPresentation({ scene: project.scene, pageScript: (sound !== undefined ? options.soundPageScript : undefined) ?? options.pageScript, fontFaceCss, files: presentationFiles(project), ...(clips !== undefined ? { voice: clips } : {}), ...(sound !== undefined ? { sound } : {}) });
      const end = html.lastIndexOf('</body>');
      return `${html.slice(0, end)}${RELOAD_SCRIPT(current.version)}${html.slice(end)}`;
    } catch (error) {
      if (error instanceof VoiceModelError || error instanceof SoundFilesError || error instanceof BrowserError) {
        log(error.message);
        return problemsPage(error instanceof BrowserError ? 'Etoki preview: no Chromium' : error instanceof SoundFilesError ? 'Etoki preview: no instruments' : 'Etoki preview: no voice', [error.message]).replace('</body>', `${RELOAD_SCRIPT(current.version)}</body>`);
      }
      if (!(error instanceof ProjectError)) throw error;
      // Also what a Model is prepared from, so that replacing a file with a problem is noticed.
      watch(current, { ...used, files: [...new Set([...used.files, ...error.files])] });
      problems.push(...error.problems);
      log(error.message);
      return problemsPage('Etoki preview: problems', problems).replace('</body>', `${RELOAD_SCRIPT(current.version)}</body>`);
    }
  }

  function page(): Promise<string> {
    const version = fingerprint(root, used);
    if (built?.version !== version || built.page === undefined) {
      const current: { version: string; page?: Promise<string> } = { version };
      const page = build(current);
      current.page = page;
      // A failure is not kept: the next request tries again.
      page.catch(() => {
        if (built === current) built = undefined;
      });
      built = current;
      return page;
    }
    return built.page;
  }

  const server: Server = createServer(async (request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    try {
      if (path === VERSION_PATH) {
        response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end(fingerprint(root, used));
      } else if (path === '/') {
        const html = await page();
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html);
      } else {
        response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      }
    } catch (error) {
      log(error instanceof Error ? (error.stack ?? error.message) : String(error));
      response.writeHead(500, { 'content-type': 'text/plain' }).end('Etoki preview failed; see the terminal.');
    }
  });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(options.port ?? 0, '127.0.0.1', done);
  });
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}/`,
    problems,
    close: async () => {
      await new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      });
      await (await session?.catch(() => undefined))?.close();
      await voiceOptions.close();
    },
  };
}
