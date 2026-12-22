/**
 * Preparing Models (Node only): a Plugin may name a `prepare` module, which turns a Model and the
 * files it points at (a CAD file, say) into files the page can draw and plain data for the
 * Components. The module is bundled and run here, never in the page.
 *
 * What it made is kept in the project, so nothing is prepared twice:
 *   .etoki/prepared/<Model file>/<hash>/files/<name>   the files
 *   .etoki/prepared/<Model file>/<hash>/prepared.json  { key, sources, data, files, figures, warnings }
 * `key` covers the Model, the Plugin's version and its prepare code; `sources` lists the files the
 * module read, with their content's hash. An entry counts while all of these still match.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Message, type Plugin as EsbuildPlugin } from 'esbuild';
import type { Browser, Page } from 'playwright';
import { BrowserError, launchBrowser } from '../browser.ts';
import { rendererArgs } from '../render/renderer.ts';
import * as api from './api.ts';
import type { LoadedPlugin } from './load.ts';

/** What a Plugin's prepare function is given. */
export interface PrepareContext<M = any> {
  /** The Model's type, without the Plugin's name ("assembly"). */
  type: string;
  /** The Model, as the type's schema gives it. */
  model: M;
  /** The project's folder. */
  project: string;
  /**
   * The absolute path of a file the Model names, relative to the Model file. Ask for every file
   * that is read this way: a change to any of them prepares the Model again.
   */
  source(path: string): string;
  /** A blank page in Etoki's pinned browser, drawing in software (WebGL in SwiftShader), which can load nothing from elsewhere. Etoki closes it. */
  openPage(): Promise<Page>;
}

/** What a prepare function returns; both parts are optional. */
export interface PrepareResult {
  /** What Components get as their Model instead of the Model itself: plain JSON. */
  data?: unknown;
  /** Files by name ("assembly.glb"), which the Component's painter opens by the same name. */
  files?: Readonly<Record<string, Uint8Array | string>>;
  /** Figures worth telling the author, one line each ("3 Parts, 1200 triangles"). Kept with the result and said by every command that loads the project. */
  figures?: readonly string[];
  /** Problems that do not stop the Model from being used, said like figures, as warnings. */
  warnings?: readonly string[];
}

/** The default export of a prepare module. Throw an Error to report a problem with the Model, or an AggregateError for several. Returning nothing leaves the Model as it is. */
export type PrepareFunction<M = any> = (context: PrepareContext<M>) => Promise<PrepareResult | undefined> | PrepareResult | undefined;

/** A Model to prepare. */
export interface ModelToPrepare {
  /** The Model file (absolute) and how messages show it. */
  file: string;
  shown: string;
  /** Its type without the Plugin's name. */
  type: string;
  data: unknown;
  plugin: LoadedPlugin;
}

/** A prepared Model. */
export interface PreparedModel {
  data: unknown;
  /** The prepared files, by name, to their absolute paths. */
  files: ReadonlyMap<string, string>;
  figures: readonly string[];
  warnings: readonly string[];
}

/** One figure or warning of a prepared Model, as messages show the Model. */
export type PrepareNote = { model: string; figure: string } | { model: string; warning: string };

export interface PrepareReport {
  /** The Models prepared now, as messages show them, and how long each took. */
  prepared: { model: string; ms: number }[];
  /** How many came from the cache. */
  cached: number;
  /** What the Plugins said of all of them, the cached ones too, in order. */
  notes: PrepareNote[];
}

interface Entry {
  key: string;
  /** Paths relative to the Model file, with their content's hash. */
  sources: { path: string; hash: string }[];
  data: unknown;
  files: string[];
  figures?: string[];
  warnings?: string[];
}

/** Changes when what is stored does, so that older entries are not used. */
const FORMAT = 2;

/** Entries of a Model that no longer match are deleted once unused for this long, so a render that still reads one is safe. */
const KEEP_UNUSED_MS = 24 * 3600 * 1000;

const FILE_NAME = /^[a-z0-9_][a-z0-9_.-]*$/i;

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** Prepares the Models of one load. The prepare modules and the browser are started when first needed; `close` ends them. */
export class Preparer {
  readonly report: PrepareReport = { prepared: [], cached: 0, notes: [] };
  /** Every file the prepare modules asked for, found or not. */
  readonly sources = new Set<string>();
  private readonly modules = new Map<string, Promise<PrepareModule>>();
  private readonly root: string;
  private browser: Promise<Browser> | undefined;

  constructor(root: string) {
    this.root = root;
  }

  /** The prepared Model, from the cache if nothing it depends on changed. Throws PrepareError if it cannot be prepared. */
  async prepare(model: ModelToPrepare, kind: 'model' | 'sheet' = 'model'): Promise<PreparedModel> {
    const module = await this.module(model.plugin, kind);
    const { plugin, file, type, data } = model;
    const path = relative(this.root, file).split(sep).join('/');
    const key = sha256(JSON.stringify({ format: FORMAT, path, type, model: data, plugin: plugin.name, version: plugin.version, code: module.hash, ...(kind === 'sheet' ? { kind } : {}) }));
    // A sheet has a folder of its own, so that tidying one never takes the other's entries.
    const folder = join(this.root, '.etoki', 'prepared', path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') + (kind === 'sheet' ? '.sheet' : ''));

    const found = this.find(folder, key, dirname(file));
    if (found !== undefined) this.report.cached++;
    const started = performance.now();
    const prepared = found ?? (await this.run(module, model, folder, key));
    if (found === undefined) this.report.prepared.push({ model: model.shown, ms: performance.now() - started });
    this.report.notes.push(...prepared.figures.map((figure) => ({ model: model.shown, figure })), ...prepared.warnings.map((warning) => ({ model: model.shown, warning })));
    return prepared;
  }

  async close(): Promise<void> {
    await (await this.browser?.catch(() => undefined))?.close();
  }

  private module(plugin: LoadedPlugin, kind: 'model' | 'sheet'): Promise<PrepareModule> {
    const file = kind === 'sheet' ? plugin.sheetFile : plugin.prepareFile;
    if (file === undefined) return Promise.reject(new PrepareError([`Plugin "${plugin.name}" has no ${kind === 'sheet' ? 'sheet' : 'prepare'} module`], true));
    const id = `${plugin.name}\0${file}`;
    let module = this.modules.get(id);
    if (module === undefined) this.modules.set(id, (module = bundlePrepare(plugin, file)));
    return module;
  }

  /** The entry for `key` whose sources are unchanged, if any. Older ones are deleted. */
  private find(folder: string, key: string, modelDir: string): PreparedModel | undefined {
    let found: PreparedModel | undefined;
    for (const name of existsSync(folder) ? readdirSync(folder) : []) {
      const dir = join(folder, name);
      const manifest = join(dir, 'prepared.json');
      const entry = readEntry(manifest);
      const fits =
        entry?.key === key &&
        entry.files.every((f) => isFile(join(dir, 'files', f))) &&
        entry.sources.every(({ path, hash }) => isFile(resolve(modelDir, path)) && sha256(readFileSync(resolve(modelDir, path))) === hash);
      if (found === undefined && fits) {
        found = { data: entry.data, files: filesIn(dir, entry.files), figures: entry.figures ?? [], warnings: entry.warnings ?? [] };
        for (const { path } of entry.sources) this.sources.add(resolve(modelDir, path));
        const now = new Date();
        utimesSync(manifest, now, now);
        continue;
      }
      const used = statSync(entry === undefined ? dir : manifest, { throwIfNoEntry: false })?.mtimeMs ?? 0;
      if (Date.now() - used > KEEP_UNUSED_MS) rmSync(dir, { recursive: true, force: true });
    }
    return found;
  }

  private async run(module: PrepareModule, { plugin, file, type, data: model }: ModelToPrepare, folder: string, key: string): Promise<PreparedModel> {
    const modelDir = dirname(file);
    const sources = new Map<string, string>();
    const pages: Page[] = [];
    const prepare = await module.load();
    let result: PrepareResult | undefined;
    try {
      result = await prepare({
        type,
        model: structuredClone(model),
        project: this.root,
        source: (path) => {
          const source = resolve(modelDir, path);
          this.sources.add(source);
          if (!isFile(source)) throw new Error(`file "${path}" not found (looked for ${relative(this.root, source)})`);
          sources.set(source, sha256(readFileSync(source)));
          return source;
        },
        openPage: async () => {
          // In software, as renders are by default, so that what a page measures is the same on every machine.
          const page = await blankPage(await (this.browser ??= launchBrowser({ args: rendererArgs('software') })));
          pages.push(page);
          return page;
        },
      });
    } catch (error) {
      if (error instanceof BrowserError) throw error;
      throw new PrepareError((error instanceof AggregateError ? error.errors : [error]).map((e: unknown) => (e instanceof Error ? `${e.name === 'Error' ? '' : `${e.name}: `}${e.message}` : String(e))));
    } finally {
      await Promise.all(pages.map((page) => page.context().close()));
    }

    const files = Object.entries(result?.files ?? {});
    const wrong = files.find(([name, content]) => !FILE_NAME.test(name) || !(typeof content === 'string' || content instanceof Uint8Array));
    if (wrong !== undefined) throw new PrepareError([`Plugin "${plugin.name}" prepared a file "${wrong[0]}" that cannot be kept: files are text or bytes (Uint8Array), under a name of letters, digits, ".", "_" and "-"`]);
    // Through JSON, so that a Model is the same just prepared as it is from the cache.
    const data: unknown = result?.data === undefined ? model : JSON.parse(JSON.stringify(result.data));
    const lines = (which: 'figures' | 'warnings') => {
      const said = result?.[which] ?? [];
      if (!Array.isArray(said) || said.some((line) => typeof line !== 'string')) throw new PrepareError([`Plugin "${plugin.name}" returned ${which} that are not a list of text lines`], true);
      return [...said];
    };
    const [figures, warnings] = [lines('figures'), lines('warnings')];
    const entry: Entry = { key, sources: [...sources].map(([path, hash]) => ({ path: relative(modelDir, path).split(sep).join('/'), hash })), data, files: files.map(([name]) => name), figures, warnings };

    // Written aside and moved into place whole, so another process never sees half an entry.
    const dir = join(folder, sha256(JSON.stringify([key, entry.sources])).slice(0, 16));
    const part = `${dir}.${randomBytes(4).toString('hex')}.part`;
    mkdirSync(join(part, 'files'), { recursive: true });
    for (const [name, content] of files) writeFileSync(join(part, 'files', name), content);
    writeFileSync(join(part, 'prepared.json'), `${JSON.stringify(entry)}\n`);
    rmSync(dir, { recursive: true, force: true });
    try {
      renameSync(part, dir);
    } catch (error) {
      rmSync(part, { recursive: true, force: true });
      // Another process prepared the same Model at the same moment.
      if (readEntry(join(dir, 'prepared.json'))?.key !== key) throw error;
    }
    return { data, files: filesIn(dir, entry.files), figures, warnings };
  }
}

/** Why a Model could not be prepared, written for the author. `plugin` says that the Plugin is at fault, whatever the Model. */
export class PrepareError extends Error {
  readonly problems: string[];
  readonly plugin: boolean;
  constructor(problems: string[], plugin = false) {
    super(problems.join('\n'));
    this.name = 'PrepareError';
    this.problems = problems;
    this.plugin = plugin;
  }
}

/** How prepared Models are reported: `Prepared 2 Models, 1 from the cache: models/device.yaml (1.20 s)`. */
export function preparedLine({ prepared, cached, notes }: PrepareReport): string {
  const each = prepared.map(({ model, ms }) => `${model} (${(ms / 1000).toFixed(2)} s)`).join(', ');
  const said = notes.map((note) => ('figure' in note ? `\n  ${note.model}: ${note.figure}` : `\nWarning: ${note.model}: ${note.warning}`));
  return `Prepared ${prepared.length} Model${prepared.length === 1 ? '' : 's'}, ${cached} from the cache${each === '' ? '' : `: ${each}`}${said.join('')}`;
}

const filesIn = (dir: string, names: readonly string[]): Map<string, string> => new Map(names.map((name) => [name, join(dir, 'files', name)]));

function readEntry(file: string): Entry | undefined {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Entry;
  } catch {
    return undefined;
  }
}

/** A page on a local address (so that every web API works) with nothing in it. */
async function blankPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.route('**/*', (route) => (route.request().url() === 'http://localhost/' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8">' }) : route.abort('blockedbyclient')));
  const page = await context.newPage();
  await page.goto('http://localhost/');
  return page;
}

interface PrepareModule {
  /** Identifies the code: the module's own and the versions of the packages it uses. */
  hash: string;
  /** Run the module and give the function it exports. Only done when a Model has to be prepared: CAD libraries are slow to load. */
  load(): Promise<PrepareFunction>;
}

/** Where a bundled prepare module finds the Plugin API that its `import … from "etoki"` means. */
const API = Symbol.for('etoki.plugin-api');

/**
 * Bundle a Plugin's own prepare code. Packages stay where they are installed (they may carry
 * WebAssembly or native code next to them) and are imported from there. One that is not
 * installed is an error only when imported, if it is imported with `import()`: that is how
 * a Plugin makes a large library optional.
 */
async function bundlePrepare(plugin: LoadedPlugin, entry: string): Promise<PrepareModule> {
  const fail = (problems: string[]) => new PrepareError(problems.map((p) => `Plugin "${plugin.name}": ${p}`), true);
  const packages = new Map<string, string>();
  const resolvePackages: EsbuildPlugin = {
    name: 'etoki-packages',
    setup(build) {
      build.onResolve({ filter: /^etoki$/ }, () => ({ path: 'etoki', namespace: 'etoki' }));
      build.onLoad({ filter: /.*/, namespace: 'etoki' }, () => ({ contents: "module.exports = globalThis[Symbol.for('etoki.plugin-api')];" }));
      build.onResolve({ filter: /^[^./]/ }, async ({ path, kind, resolveDir, importer, pluginData }) => {
        if (kind === 'entry-point' || pluginData === resolvePackages || /^(node|file|data):/.test(path)) return undefined;
        const found = await build.resolve(path, { kind, resolveDir, importer, pluginData: resolvePackages });
        if (found.errors.length > 0) return kind === 'dynamic-import' ? { path, external: true } : { errors: found.errors };
        // A package written in TypeScript cannot be run as it is, so it is bundled.
        if (found.external || !/\.([cm]?js|json|node)$/.test(found.path)) return found.external ? { path: found.path, external: true } : undefined;
        const url = pathToFileURL(found.path).href;
        packages.set(url, `${path}@${packageVersion(found.path)}`);
        return { path: url, external: true };
      });
    },
  };
  let code: string;
  try {
    const result = await build({
      entryPoints: [entry],
      absWorkingDir: plugin.folder,
      bundle: true,
      write: false,
      format: 'esm',
      platform: 'node',
      target: 'node22',
      logLevel: 'silent',
      minifyWhitespace: true,
      plugins: [resolvePackages],
    });
    code = result.outputFiles[0]!.text;
  } catch (error) {
    const errors = (error as { errors?: Message[] }).errors;
    if (errors === undefined) throw error;
    throw fail(errors.map((e) => `${e.location != null ? `${e.location.file}:${e.location.line}:${e.location.column}: ` : ''}${e.text}`));
  }
  // The same on every machine, wherever the packages are installed, so that a committed cache can be used.
  let portable = code;
  for (const [url, version] of packages) portable = portable.replaceAll(url, version);

  return {
    hash: sha256(portable),
    async load() {
      (globalThis as Record<symbol, unknown>)[API] = api;
      const dir = mkdtempSync(join(tmpdir(), 'etoki-prepare-'));
      try {
        const file = join(dir, 'prepare.mjs');
        writeFileSync(file, code);
        const module = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as { default?: unknown };
        if (typeof module.default !== 'function') throw new Error(`${entry} must default-export a function, e.g. definePrepare(async ({ model, source }) => ({ data, files })) from "etoki"`);
        return module.default as PrepareFunction;
      } catch (error) {
        throw fail([`its prepare module failed while loading: ${error instanceof Error ? error.message : String(error)}`]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

/** The version in the package.json of the package holding a file. */
function packageVersion(file: string): string {
  for (let dir = dirname(file); dirname(dir) !== dir; dir = dirname(dir)) {
    const manifest = join(dir, 'package.json');
    if (!existsSync(manifest)) continue;
    // Some packages have inner package.json files that only say how to load a folder.
    const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version?: string };
    if (version !== undefined) return version;
  }
  return '';
}
