/**
 * Loading the Plugins a project lists (Node only): find each Plugin's folder, bundle its
 * TypeScript with esbuild (so Plugin authors need no build step), run it and check what
 * it contributes. Problems are collected, never thrown.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { buildSync, type Message } from 'esbuild';
import { DERIVED_ACTIONS, isCoreAction } from '../stage/state.ts';
import { BUNDLE_GLOBAL, evaluatePlugin, type PluginBundle, type PluginDefinition } from './plugin.ts';

/** A Plugin loaded for a project. */
export interface LoadedPlugin {
  /** The Plugin's name, the prefix of its Model and Component types. */
  name: string;
  /** How `etoki.yaml` lists it: a local path, an npm package name or anything npm can install. */
  spec: string;
  /** The Plugin's folder (holding its package.json). */
  folder: string;
  /** Director notes: a short Markdown guide telling the Director what the Plugin is for and how to use it. */
  notes: string;
  notesFile: string;
  definition: PluginDefinition;
  /** The version in its package.json. */
  version: string;
  /** The module that prepares its Models (absolute), if it has one. */
  prepareFile?: string;
  /** The module that makes the sheet of a Model for `etoki parts` (absolute), if it has one. */
  sheetFile?: string;
  /** The bundled painters of its pictures, if it has any. */
  painters?: string;
  /** The bundled code, which the Scene carries into the browser. */
  bundle: PluginBundle;
}

/** The `etoki` field of a Plugin's package.json: its manifest. */
interface Manifest {
  /** Entry file, default "plugin.ts". */
  plugin?: string;
  /** Director notes, default "DIRECTOR.md". */
  notes?: string;
  /** Module that prepares its Models in Node (see prepare.ts); none by default. */
  prepare?: string;
  /** Module that makes a sheet of a Model, pictures and a list of what is in it, for `etoki parts`, run like `prepare`; none by default. */
  sheet?: string;
  /** Module with the painters of its Components' pictures, run only in the page; none by default. */
  painters?: string;
}

const ID = /^[a-z][a-z0-9-]*$/;
/** A Plugin's name may also start with a digit ("3d"). */
const PLUGIN_NAME = /^[a-z0-9][a-z0-9-]*$/;
/** An npm package name, optionally with a version or tag ("name@1.2.0"). */
const PACKAGE = /^((?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*)(?:@[^/:]+)?$/;

/**
 * Load every Plugin listed in `etoki.yaml`. `settingsFile` is how that file is shown in
 * messages. Each problem names the list entry it is about.
 */
export function loadPlugins(root: string, specs: readonly string[], settingsFile: string, problems: string[]): LoadedPlugin[] {
  const loaded: LoadedPlugin[] = [];
  specs.forEach((spec, i) => {
    const where = `${settingsFile}: plugins[${i}] ("${spec}")`;
    const found = findPlugin(root, spec);
    if (typeof found === 'string') {
      problems.push(`${where}: ${found}`);
      return;
    }
    const before = problems.length;
    const plugin = loadPlugin(spec, found.folder, (p) => problems.push(`${where}: ${p}`));
    if (plugin === undefined || problems.length > before) return;
    const twin = loaded.find((p) => p.name === plugin.name);
    if (twin !== undefined) {
      problems.push(`${where}: another Plugin listed ("${twin.spec}") is also named "${plugin.name}"; list each Plugin once`);
      return;
    }
    loaded.push(plugin);
  });
  return loaded;
}

/** The Plugin's folder, or why it cannot be found. */
function findPlugin(root: string, spec: string): { folder: string } | string {
  if (spec.startsWith('./') || spec.startsWith('../') || isAbsolute(spec)) {
    const folder = resolve(root, spec);
    if (!existsSync(folder) || !statSync(folder).isDirectory()) return `Plugin folder not found (looked for ${folder})`;
    return { folder };
  }
  const name = packageName(root, spec);
  const folder = name !== undefined ? installedPackage(root, name) : undefined;
  if (folder === undefined) {
    return `Plugin is not installed; run "npm install ${spec}" in ${root}, or list a local Plugin by a path starting with "./"`;
  }
  return { folder };
}

/**
 * The package name an npm spec installs: the spec itself for a name (with or without a
 * version), otherwise the project's package.json dependency recorded for that spec
 * (git URLs, tarballs and other specs npm can install).
 */
function packageName(root: string, spec: string): string | undefined {
  const named = PACKAGE.exec(spec);
  if (named !== null) return named[1];
  for (let dir = root; ; dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      const pkg = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string> | undefined>;
      for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        const entry = Object.entries(pkg[field] ?? {}).find(([, value]) => value === spec);
        if (entry !== undefined) return entry[0];
      }
      return undefined;
    }
    if (dirname(dir) === dir) return undefined;
  }
}

/** Where Node would find an installed package from the project root. */
function installedPackage(root: string, name: string): string | undefined {
  for (let dir = root; ; dir = dirname(dir)) {
    const folder = join(dir, 'node_modules', name);
    if (existsSync(join(folder, 'package.json'))) return folder;
    if (dirname(dir) === dir) return undefined;
  }
}

function loadPlugin(spec: string, folder: string, problem: (p: string) => void): LoadedPlugin | undefined {
  const pkgFile = join(folder, 'package.json');
  if (!existsSync(pkgFile)) {
    problem(`${folder} has no package.json; a Plugin is a folder whose package.json has an "etoki" field`);
    return undefined;
  }
  let manifest: Manifest;
  let version = '';
  try {
    const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as { etoki?: unknown; version?: unknown };
    if (typeof pkg.etoki !== 'object' || pkg.etoki === null) {
      problem(`not an Etoki Plugin: ${pkgFile} needs an "etoki" field, e.g. "etoki": { "plugin": "plugin.ts", "notes": "DIRECTOR.md" }`);
      return undefined;
    }
    manifest = pkg.etoki as Manifest;
    if (typeof pkg.version === 'string') version = pkg.version;
  } catch (error) {
    problem(`${pkgFile} is not valid JSON: ${(error as Error).message}`);
    return undefined;
  }

  const entry = join(folder, manifest.plugin ?? 'plugin.ts');
  const notesFile = join(folder, manifest.notes ?? 'DIRECTOR.md');
  if (!existsSync(entry)) problem(`Plugin entry file not found (looked for ${entry}); set "etoki.plugin" in its package.json`);
  if (!existsSync(notesFile)) problem(`Plugin has no Director notes (looked for ${notesFile}); every Plugin ships a short Markdown guide for the Director`);
  const optional = (field: 'prepare' | 'painters' | 'sheet') => {
    if (manifest[field] === undefined) return undefined;
    const file = join(folder, manifest[field]);
    if (!existsSync(file)) problem(`Plugin ${field} module not found (looked for ${file}); correct "etoki.${field}" in its package.json, or leave it out`);
    return file;
  };
  const prepareFile = optional('prepare');
  const paintersFile = optional('painters');
  const sheetFile = optional('sheet');
  if ([entry, notesFile, prepareFile, paintersFile, sheetFile].some((file) => file !== undefined && !existsSync(file))) return undefined;

  const code = bundle(entry, problem);
  if (code === undefined) return undefined;
  let exported: unknown;
  try {
    exported = evaluatePlugin(code);
  } catch (error) {
    problem(`Plugin code failed while loading: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
  const definition = checkDefinition(exported, entry, problem);
  if (definition === undefined) return undefined;
  const pictured = (definition.components ?? []).filter((c) => c.picture !== undefined);
  if (pictured.length > 0 && paintersFile === undefined) {
    problem(`Component "${pictured[0]!.type}" has a picture, which needs a painter; name the module that default-exports definePainters({ ${pictured[0]!.type}: … }) as "etoki.painters" in package.json`);
    return undefined;
  }
  // Drawing libraries are large and embedded in every Presentation that shows a picture.
  const painters = paintersFile === undefined ? undefined : bundle(paintersFile, problem, true);
  if (paintersFile !== undefined && painters === undefined) return undefined;
  return {
    name: definition.name,
    spec,
    folder,
    notes: readFileSync(notesFile, 'utf8'),
    notesFile,
    definition,
    version,
    bundle: { name: definition.name, code },
    ...(prepareFile !== undefined ? { prepareFile } : {}),
    ...(sheetFile !== undefined ? { sheetFile } : {}),
    ...(painters !== undefined ? { painters } : {}),
  };
}

/** Bundle a module of the Plugin into one script for the browser; `etoki` stays an import Etoki answers. */
function bundle(entry: string, problem: (p: string) => void, minify = false): string | undefined {
  try {
    const result = buildSync({
      entryPoints: [entry],
      bundle: true,
      write: false,
      format: 'iife',
      globalName: BUNDLE_GLOBAL,
      platform: 'browser',
      target: 'es2022',
      logLevel: 'silent',
      external: ['etoki'],
      minify,
    });
    return result.outputFiles[0]!.text;
  } catch (error) {
    const errors = (error as { errors?: Message[] }).errors;
    if (errors === undefined) throw error;
    for (const e of errors) {
      const builtin = /^Could not resolve "(node:[^"]+|[^"]+)"/.exec(e.text)?.[1];
      const hint = builtin !== undefined && (builtin.startsWith('node:') || builtinModules.includes(builtin)) ? ' (Plugins also run in the browser, so they cannot use Node modules, except in the "prepare" module)' : '';
      problem(`${e.location !== null ? `${e.location.file}:${e.location.line}:${e.location.column}: ` : ''}${e.text}${hint}`);
    }
    return undefined;
  }
}

/** Check the shape of what the entry file exports; only Etoki ids and known actions pass. */
function checkDefinition(exported: unknown, entry: string, problem: (p: string) => void): PluginDefinition | undefined {
  if (typeof exported !== 'object' || exported === null || typeof (exported as PluginDefinition).name !== 'string') {
    problem(`${entry} must default-export definePlugin({ name, models, components, actions }) from "etoki"`);
    return undefined;
  }
  const definition = exported as PluginDefinition;
  const before = { count: 0 };
  const fail = (p: string) => {
    before.count++;
    problem(p);
  };
  if (!PLUGIN_NAME.test(definition.name)) fail(`Plugin name "${definition.name}" must use lowercase letters, digits and dashes, starting with a letter or digit`);
  for (const action of definition.actions ?? []) {
    if (!ID.test(action)) fail(`Cue action "${action}" must be a lowercase word such as "fill"`);
    else if (isCoreAction(action) || (DERIVED_ACTIONS as readonly string[]).includes(action)) fail(`Cue action "${action}" is a core action already; give the Plugin's action another name`);
  }
  for (const [type, model] of Object.entries(definition.models ?? {})) {
    if (!ID.test(type)) fail(`Model type "${type}" must use lowercase letters, digits and dashes (Etoki prefixes it with "${definition.name}/")`);
    if (typeof model?.schema?.safeParse !== 'function') fail(`Model type "${type}" needs a "schema" (a zod schema, e.g. from "etoki"'s z)`);
  }
  for (const component of definition.components ?? []) {
    if (!ID.test(component.type)) fail(`Component type "${component.type}" must be a bare name such as "meter" (Etoki prefixes it with "${definition.name}/")`);
  }
  return before.count > 0 ? undefined : definition;
}
