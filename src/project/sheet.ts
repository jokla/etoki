/**
 * `etoki parts`: a sheet of a Model, which shows what is in it (pictures and a list), made from
 * the Model file alone, before any Script. What is on it is up to the Plugin that owns the Model's
 * type: its `sheet` module makes it, through the same cache as preparing.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { PrepareError, Preparer } from '../plugins/prepare.ts';
import { loadProjectPlugins } from './load.ts';
import { ProjectError } from './problems.ts';

export interface ModelSheet {
  /** The list, as Markdown. */
  text: string;
  /** The pictures and the list written, absolute. */
  files: string[];
  /** Whether the sheet came from the cache. */
  cached: boolean;
}

/** The sheet of a Model file, written into `out` (default `<project>/out/parts/<Model name>`). Throws ProjectError. */
export async function modelSheet(modelFile: string, out?: string): Promise<ModelSheet> {
  const file = resolve(modelFile);
  if (!existsSync(file)) throw new ProjectError([`${modelFile}: Model file not found; give a Model file such as models/device.yaml, whose type is one of a Plugin`]);
  const { root, plugins } = loadProjectPlugins(file);
  const shown = relative(root, file) || basename(file);
  let data: unknown;
  try {
    data = parseYaml(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new ProjectError([`${shown}: YAML syntax: ${(error as Error).message}`]);
  }
  const { type, ...rest } = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const [pluginName, bare] = typeof type === 'string' ? type.split('/') : [];
  const plugin = plugins.find((p) => p.name === pluginName);
  const modelType = bare === undefined ? undefined : plugin?.definition.models?.[bare];
  if (plugin === undefined || bare === undefined || modelType === undefined) {
    throw new ProjectError([`${shown}: type: ${typeof type === 'string' ? JSON.stringify(type) : 'missing'} is not a Model type of a Plugin the project lists`]);
  }
  if (plugin.sheetFile === undefined) throw new ProjectError([`${shown}: the Plugin "${plugin.name}" makes no sheet of its Models`]);
  const parsed = modelType.schema.safeParse(rest);
  if (!parsed.success) throw new ProjectError(parsed.error.issues.map((i) => `${shown}: ${i.path.length > 0 ? i.path.map(String).join('.') : '(top level)'}: ${i.message}`));

  const preparer = new Preparer(root);
  try {
    const made = await preparer.prepare({ file, shown, type: bare, data: parsed.data, plugin }, 'sheet');
    const { text } = made.data as { text: string };
    const folder = out === undefined ? join(root, 'out', 'parts', basename(file, extname(file))) : resolve(out);
    mkdirSync(folder, { recursive: true });
    const files = [...made.files].map(([name, path]) => {
      copyFileSync(path, join(folder, name));
      return join(folder, name);
    });
    const list = join(folder, 'parts.md');
    writeFileSync(list, `${text}\n`);
    return { text, files: [...files, list], cached: preparer.report.cached > 0 };
  } catch (error) {
    if (!(error instanceof PrepareError)) throw error;
    throw new ProjectError(error.plugin ? error.problems : error.problems.map((p) => `${shown}: ${p}`));
  } finally {
    await preparer.close();
  }
}

