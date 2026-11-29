/**
 * `etoki preview`: serve the Presentation of a Script from a local server and tell open
 * pages to reload when the Script, a Model or a local Plugin is saved. The Presentation is
 * rebuilt from the files on every request, so what is served is always what is on disk.
 * A project with problems is shown as a page listing them (and printed to the terminal)
 * instead of stopping the server.
 */
import { projectFontFaceCss } from '../render/fonts.ts';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { buildPresentation } from '../presentation/html.ts';
import { loadProject } from '../project/load.ts';
import { ProjectError } from '../project/problems.ts';
import { SETTINGS_FILE } from '../project/settings.ts';

export interface PreviewOptions {
  /** The bundled in-page code of the Presentation (`dist/presentation.js`). */
  pageScript: string;
  /** `@font-face` rules with fonts as data URIs; by default the project's theme font, embedded. */
  fontFaceCss?: string;
  /** Port to listen on; 0 (default) picks a free one. */
  port?: number;
  /** Called with a line of terminal output on each (re)load; defaults to nothing. */
  log?: (line: string) => void;
}

export interface Preview {
  /** Address of the Presentation, with a trailing slash, on 127.0.0.1. */
  url: string;
  /** Problems found the last time the project was loaded; empty when it loaded cleanly. */
  readonly problems: string[];
  close(): Promise<void>;
}

const WATCHED = /\.(ya?ml|json|[cm]?[jt]s)$/;
const SKIPPED = new Set(['node_modules', 'out', 'dist', '.git', '.scratch', '.claude']);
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

/**
 * A fingerprint of every Script, Model, settings and Plugin source file of the project,
 * plus the folders of the Plugins it loaded (which may live outside it): changes when any is saved.
 */
function fingerprint(root: string, pluginFolders: readonly string[] = []): string {
  const parts: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name)) walk(join(dir, entry.name));
      } else if (WATCHED.test(entry.name)) {
        const stat = statSync(join(dir, entry.name), { throwIfNoEntry: false });
        if (stat !== undefined) parts.push(`${join(dir, entry.name)}:${stat.mtimeMs}:${stat.size}`);
      }
    }
  };
  walk(root);
  for (const folder of pluginFolders) if (existsSync(folder)) walk(folder);
  return String(parts.join('|').split('').reduce((hash, ch) => (Math.imul(hash, 31) + ch.charCodeAt(0)) | 0, 7));
}

function problemsPage(title: string, problems: string[]): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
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
  // Plugin folders known from the last load that found them; kept while the project has problems.
  let pluginFolders: string[] = [];

  function page(): { html: string; version: string } {
    let version = fingerprint(root, pluginFolders);
    problems.length = 0;
    try {
      const project = loadProject(scriptPath);
      const folders = project.plugins.map((p) => p.folder);
      if (folders.join('\n') !== pluginFolders.join('\n')) {
        pluginFolders = folders;
        version = fingerprint(root, pluginFolders);
      }
      const html = buildPresentation({ scene: project.scene, pageScript: options.pageScript, fontFaceCss: options.fontFaceCss ?? projectFontFaceCss(project) });
      const end = html.lastIndexOf('</body>');
      return { html: `${html.slice(0, end)}${RELOAD_SCRIPT(version)}${html.slice(end)}`, version };
    } catch (error) {
      if (!(error instanceof ProjectError)) throw error;
      problems.push(...error.problems);
      log(error.message);
      return { html: problemsPage('Etoki preview: problems', problems).replace('</body>', `${RELOAD_SCRIPT(version)}</body>`), version };
    }
  }

  const server: Server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    try {
      if (path === VERSION_PATH) {
        response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end(fingerprint(root, pluginFolders));
      } else if (path === '/') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page().html);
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
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
