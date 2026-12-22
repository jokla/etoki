/**
 * Parts written as code: a TypeScript file that builds shapes with replicad (OpenCascade). It runs
 * here, while preparing, on the author's machine, is written as STEP in memory and from there is a
 * STEP file like any other.
 *
 * What the file may import is small: `replicad` itself, `etoki-3d` (`defineParts`, which only gives
 * the types), Node's own modules and its own files and packages. replicad and its kernel are optional
 * installs; they are only ever imported here, in Node, so nothing of them can reach the page.
 */
import { build, type Message, type Plugin } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AnyShape } from 'replicad';
import type { Document } from '@gltf-transform/core';
import type { Detail } from '../model.ts';
import { readStep } from './step.ts';

/** What to install: the major versions this was written for. */
const PACKAGES = 'replicad@1 replicad-opencascadejs@1';

/** Where the bundled file finds the replicad that Etoki has opened for it. */
const LIBRARY = Symbol.for('etoki.3d.replicad');

/** What a file's default export lists, once for each Part. */
interface CodePart {
  name: string;
  shape: AnyShape;
  colour?: string;
}

/** Runs the file and reads the Parts it lists, as a document like that of a STEP file: `source` is Etoki's, and gives the path of a file the Model depends on. */
export async function readCode(path: string, name: string, source: (path: string) => string, detail: Detail): Promise<Document> {
  const replicad = await openReplicad(name);
  const show = (file: string) => (file === path ? name : relative(dirname(path), file).split(sep).join('/'));
  const parts = await run(path, name, show, source, replicad);
  const blob = replicad.exportSTEP(
    parts.map(({ name: part, shape, colour }) => ({ name: part, shape, ...(colour !== undefined ? { color: colour } : {}) })),
    { unit: 'MM' },
  );
  return readStep(new Uint8Array(await blob.arrayBuffer()), name, detail);
}

type Replicad = typeof import('replicad');

/** replicad with its kernel started. It is slow to start, so it is only done once. */
let opened: Promise<Replicad> | undefined;
function openReplicad(name: string): Promise<Replicad> {
  return (opened ??= (async () => {
    try {
      const replicad = await import('replicad');
      const { default: init } = await import('replicad-opencascadejs');
      // The kernel writes its own log to the console.
      replicad.setOC((await (init as (options: object) => Promise<unknown>)({ print: () => {}, printErr: () => {} })) as Parameters<typeof replicad.setOC>[0]);
      return replicad;
    } catch (error) {
      if ((error as { code?: string }).code !== 'ERR_MODULE_NOT_FOUND' || !/replicad/.test((error as Error).message)) throw error;
      throw new Error(`${name}: Parts written as code need replicad, which is not installed; run "npm install ${PACKAGES}" where the 3D Plugin is installed, or export the product as GLB or STEP`);
    }
  })().catch((error) => {
    opened = undefined;
    throw error;
  }));
}

/** Bundle the file and what it imports, run it, and give the Parts it lists. */
async function run(path: string, name: string, show: (file: string) => string, source: (path: string) => string, replicad: Replicad): Promise<CodePart[]> {
  const fail = (file: string, line: number, column: number, text: string) => new Error(`${show(file)}:${line}:${column}: ${text}`);
  const surface: Plugin = {
    name: 'etoki-3d',
    setup(esbuild) {
      esbuild.onResolve({ filter: /^etoki-3d$/ }, () => ({ path: 'etoki-3d', namespace: 'etoki-3d' }));
      esbuild.onLoad({ filter: /.*/, namespace: 'etoki-3d' }, () => ({ contents: 'export const defineParts = (parts) => parts;' }));
      // The replicad that Etoki has started, so that the file need not start the kernel itself.
      esbuild.onResolve({ filter: /^replicad$/ }, () => ({ path: 'replicad', namespace: 'replicad' }));
      esbuild.onLoad({ filter: /.*/, namespace: 'replicad' }, () => ({
        contents: `const library = globalThis[Symbol.for('etoki.3d.replicad')];\nexport const { ${Object.keys(replicad).join(', ')} } = library;\nexport default library;`,
      }));
    },
  };
  let bundle;
  try {
    bundle = await build({
      entryPoints: [path],
      absWorkingDir: dirname(path),
      bundle: true,
      write: false,
      outfile: join(dirname(path), 'parts.mjs'),
      format: 'esm',
      platform: 'node',
      target: 'node22',
      logLevel: 'silent',
      sourcemap: 'external',
      metafile: true,
      // Packages the file uses are inside the bundle, which cannot import them from where it is written.
      banner: { js: "import { createRequire as etokiRequire } from 'node:module'; const require = etokiRequire(import.meta.url);" },
      plugins: [surface],
    });
  } catch (error) {
    const errors = (error as { errors?: Message[] }).errors;
    if (errors === undefined) throw error;
    throw new AggregateError(
      errors.map((e) => (e.location != null ? fail(join(dirname(path), e.location.file), e.location.line, e.location.column + 1, e.text) : new Error(`${name}: ${e.text}`))),
    );
  }
  // Every file that went into it: a change to any of them is a change to the Parts.
  for (const input of Object.keys(bundle.metafile.inputs)) if (/^[^:]+$/.test(input) || /^\w:/.test(input)) source(join(dirname(path), input));
  const [code, map] = [bundle.outputFiles.find((f) => f.path.endsWith('.mjs'))!.text, bundle.outputFiles.find((f) => f.path.endsWith('.map'))!.text];
  const folder = mkdtempSync(join(tmpdir(), 'etoki-code-'));
  const file = join(folder, 'parts.mjs');
  (globalThis as Record<symbol, unknown>)[LIBRARY] = replicad;
  try {
    writeFileSync(file, code);
    const sourceMap = new SourceMap(JSON.parse(map) as ConstructorParameters<typeof SourceMap>[0]);
    // The error as the author reads it: where it is in their own file, not in the bundle.
    const where = (error: unknown): Error => {
      const { stack = '', message = String(error), name: kind = 'Error' } = error instanceof Error ? error : ({} as Error);
      const frame = new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+):(\\d+)`).exec(stack);
      const text = `${kind === 'Error' ? '' : `${kind}: `}${message}`;
      const at = frame === null ? undefined : sourceMap.findEntry(Number(frame[1]) - 1, Number(frame[2]) - 1);
      const found = at as { originalSource?: string; originalLine?: number; originalColumn?: number } | undefined;
      if (found?.originalSource === undefined) return new Error(`${name}: ${text}`);
      return fail(join(dirname(path), found.originalSource), found.originalLine! + 1, found.originalColumn! + 1, text);
    };
    let made: unknown;
    try {
      const module = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as { default?: unknown };
      if (typeof module.default !== 'function') throw new Error(`${name}: it must default-export a function that returns the Parts, e.g. export default defineParts(() => [{ name: 'base', shape, colour: '#808080' }]) with defineParts from "etoki-3d"`);
      made = await (module.default as () => unknown)();
    } catch (error) {
      throw error instanceof Error && error.message.startsWith(`${name}: `) ? error : where(error);
    }
    return check(made, name);
  } finally {
    delete (globalThis as Record<symbol, unknown>)[LIBRARY];
    rmSync(folder, { recursive: true, force: true });
  }
}

/** What the function returned, as Parts, or what is wrong with it. */
function check(made: unknown, name: string): CodePart[] {
  if (!Array.isArray(made) || made.length === 0) throw new Error(`${name}: the function must return a list of Parts, at least one: { name, shape, colour }`);
  const problems: Error[] = [];
  const seen = new Set<string>();
  made.forEach((part: Partial<CodePart> | null, i) => {
    const at = `${name}: Part ${i + 1}${typeof part?.name === 'string' ? ` ("${part.name}")` : ''}`;
    if (typeof part?.name !== 'string' || part.name === '') problems.push(new Error(`${at} needs a name`));
    else if (seen.has(part.name)) problems.push(new Error(`${at}: the name is used twice`));
    else seen.add(part.name);
    if (part === null || typeof part !== 'object' || typeof (part.shape as { wrapped?: unknown } | undefined)?.wrapped !== 'object') problems.push(new Error(`${at} needs a shape built with replicad, such as makeBox(...)`));
    if (part?.colour !== undefined && !/^#[0-9a-f]{6}$/i.test(part.colour)) problems.push(new Error(`${at}: the colour must be written like "#c0392b"`));
  });
  if (problems.length > 0) throw new AggregateError(problems);
  return made as CodePart[];
}
