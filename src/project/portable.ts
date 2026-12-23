/** What would break if the project's folder were moved, zipped or shared: whatever it names outside itself. */
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { DEFAULT_FONT } from '../render/fonts.ts';
import type { ProjectSettings } from './settings.ts';

const real = (path: string) => (existsSync(path) ? realpathSync(path) : path);

/** Whether `path` is outside `root`, by its name or, through a symbolic link, by where it really is. */
export function isOutside(root: string, path: string): boolean {
  const out = (from: string, to: string) => {
    const way = relative(from, to);
    return way === '..' || way.startsWith(`..${sep}`) || isAbsolute(way);
  };
  return out(root, path) || out(real(root), real(path));
}

export interface NamedFiles {
  root: string;
  settings: ProjectSettings;
  /** How messages show the Script, and its folder. */
  script: string;
  scriptDir: string;
  /** The Script's Models: name to path. */
  models: Readonly<Record<string, string>>;
  /** Footage and prepared files, by the name the Script gives them or a name of their own. */
  footage: ReadonlyMap<string, string>;
  /** What Models were prepared from. */
  sources: readonly string[];
  /** The project's style file and the fonts it names. */
  style: readonly string[];
}

/** One suggestion for each. Plugins listed by name come with `npm install`, so they are left out. */
export function portabilityAdvice({ root, settings, script, scriptDir, models, footage, sources, style }: NamedFiles): string[] {
  const move = 'so the project would break when it is moved or shared; ';
  const copy = `outside the project folder, ${move}copy it into the project, e.g. into assets/, and name it there`;
  const byPath = settings.plugins.flatMap((spec, i) => ((spec.startsWith('.') || isAbsolute(spec)) && isOutside(root, resolve(root, spec)) ? [`etoki.yaml: plugins[${i}]: "${spec}" is outside the project folder, ${move}install the Plugin into the project with npm and list it by its name`] : []));
  const font = settings.theme.font !== DEFAULT_FONT && isOutside(root, resolve(root, settings.theme.font)) ? [`etoki.yaml: theme.font: "${settings.theme.font}" is ${copy}`] : [];
  const named = Object.entries(models).flatMap(([name, path]) => (isOutside(root, resolve(scriptDir, path)) ? [`${script}: models.${name}: "${path}" is outside the project folder, ${move}copy it into models/ and name it there`] : []));
  const shown = [...footage].flatMap(([name, file]) => (resolve(scriptDir, name) === file && isOutside(root, file) ? [`${script}: "${name}" is ${copy}`] : []));
  const from = sources.filter((file) => !file.split(sep).includes('node_modules') && isOutside(root, file)).map((file) => `"${relative(root, file)}", which a Model is made from, is ${copy}`);
  const look = style.filter((file) => isOutside(root, file)).map((file) => `etoki.yaml: theme.style: "${relative(root, file)}" is outside the project folder, ${move}copy it into styles/ and name it there`);
  return [...byPath, ...font, ...look, ...named, ...shown, ...from];
}
