/** Sounds and Scores that a project or its Plugins bring, found by name in their folders. */
import { existsSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { closest } from '../project/closest.ts';
import { SETTINGS_FILE, type SoundSettings } from '../project/settings.ts';
import { CORE_ACTIONS, DERIVED_ACTIONS } from '../stage/state.ts';
import { SOUND_EFFECTS } from './names.ts';

/** In a project and in a Plugin. */
export const SOUNDS_DIR = 'sounds';
/** In a Plugin: Scores and finished music. A project names the files of its own by path. */
export const MUSIC_DIR = 'music';

/** What this needs to know of a Plugin. */
export interface SoundPlugin {
  name: string;
  folder: string;
  definition: { actions?: string[] };
}

export interface OwnFile {
  /** Absolute. */
  file: string;
  /** How messages show it. */
  shown: string;
}

export interface SoundBook {
  /** The files by the name that a Cue gives them, also those that take the place of one of Etoki's. */
  files: ReadonlyMap<string, OwnFile>;
  /** Every name that a Cue may give. */
  names: ReadonlySet<string>;
  /** Why there is no sound of this name. */
  missing(name: string): string;
}

const NAME = /^[a-z][a-z0-9-]*$/;
const AUDIO = /\.(wav|mp3|m4a|aac|ogg|opus|flac|aiff?)$/i;

/** A name that a Cue can give. */
const wavName = (bare: string): string => `${NAME.test(bare) ? bare : `sound-${bare}`}.wav`;

const filesIn = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder).filter((f) => !f.startsWith('.')).sort() : []);
const slug = (file: string): string => file.slice(0, file.length - extname(file).length).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The sounds that Cues of this project can name. Reads folders, no sound. */
export function soundBook(root: string, plugins: readonly SoundPlugin[], settings: SoundSettings | undefined, problems: string[]): SoundBook {
  const files = new Map<string, OwnFile>();
  /** Files that are there and cannot be used, by the name they would have. */
  const unusable = new Map<string, string>();
  const read = (folder: string, prefix: string, shown: (file: string) => string, taken: ReadonlySet<string>) => {
    for (const file of filesIn(folder).filter((f) => AUDIO.test(f))) {
      const [name, bare] = [prefix + slug(file), slug(file)];
      const place = shown(`${SOUNDS_DIR}/${file}`);
      if (!/\.wav$/i.test(file)) unusable.set(name, `${place} is not a WAV file; convert it with: ffmpeg -i "${SOUNDS_DIR}/${file}" -ar 48000 -c:a pcm_s16le "${SOUNDS_DIR}/${wavName(bare)}"`);
      else if (!NAME.test(bare) || bare !== file.slice(0, -4)) unusable.set(name, `${place} needs a name of lowercase letters, digits and dashes that begins with a letter, such as "${wavName(bare)}"`);
      else if (taken.has(bare)) unusable.set(name, `${place} has the name of a Cue action; give it another`);
      else files.set(name, { file: join(folder, file), shown: place });
    }
  };
  // `{sound pulse}` may mean an element called "sound".
  read(join(root, SOUNDS_DIR), '', (file) => file, new Set([...CORE_ACTIONS, ...DERIVED_ACTIONS, ...plugins.flatMap((p) => p.definition.actions ?? [])]));
  for (const { name, folder } of plugins) read(join(folder, SOUNDS_DIR), `${name}/`, (file) => `Plugin "${name}": ${file}`, new Set());

  const found = new Map(files);
  const names = new Set<string>([...SOUND_EFFECTS, ...files.keys()]);
  const missing = (name: string): string => {
    const why = found.has(name) ? undefined : unusable.get(name);
    if (why !== undefined) return `no Sound effect "${name}": ${why}`;
    const [plugin, bare] = name.split('/');
    if (bare !== undefined && !plugins.some((p) => p.name === plugin)) return `no Sound effect "${name}": ${noPlugin(plugin!, plugins)}`;
    const near = closest(name, [...names]);
    return `no Sound effect "${name}"${near !== undefined ? `; did you mean "${near}"?` : ''} (Sound effects: ${[...names].join(', ')}; for one of your own, add ${SOUNDS_DIR}/<name>.wav)`;
  };
  for (const [name, by] of Object.entries(settings?.effects?.replace ?? {})) {
    const own = found.get(by);
    const where = `${SETTINGS_FILE}: sound.effects.replace.${name}`;
    const etokis = SOUND_EFFECTS as readonly string[];
    if (!etokis.includes(name)) problems.push(`${where}: only one of Etoki's can be replaced: ${etokis.join(', ')}`);
    else if (own !== undefined) files.set(name, own);
    else if (etokis.includes(by)) problems.push(`${where}: "${by}" is one of Etoki's; name a sound of the project (${SOUNDS_DIR}/<name>.wav) or of a Plugin (<plugin>/<name>)`);
    else problems.push(`${where}: ${missing(by)}`);
  }
  return { files, names, missing };
}

const noPlugin = (name: string, plugins: readonly SoundPlugin[]): string => `there is no Plugin "${name}" in this project (${plugins.length > 0 ? `Plugins: ${plugins.map((p) => p.name).join(', ')}` : `list it under "plugins" in ${SETTINGS_FILE}`})`;

/** `acme/morning`: what a Plugin calls it, not a path, which has an ending. */
export const isPluginName = (name: string): boolean => /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(name);

/** The Scores (`yaml`) or finished music (`wav`) of a Plugin, by name. */
export const pluginMusic = (plugin: SoundPlugin, ending: 'yaml' | 'wav'): string[] =>
  filesIn(join(plugin.folder, MUSIC_DIR)).filter((f) => f.endsWith(`.${ending}`)).map((f) => f.slice(0, -ending.length - 1));

/** The file of a Plugin's Score or finished music, or why there is none. */
export function findPluginMusic(name: string, ending: 'yaml' | 'wav', plugins: readonly SoundPlugin[]): OwnFile | { wrong: string } {
  const [owner, bare] = name.split('/') as [string, string];
  const plugin = plugins.find((p) => p.name === owner);
  if (plugin === undefined) return { wrong: noPlugin(owner, plugins) };
  const all = pluginMusic(plugin, ending);
  if (all.includes(bare)) return { file: join(plugin.folder, MUSIC_DIR, `${bare}.${ending}`), shown: `Plugin "${owner}": ${MUSIC_DIR}/${bare}.${ending}` };
  const near = closest(bare, all);
  return { wrong: `the Plugin "${owner}" has no ${MUSIC_DIR}/${bare}.${ending}${near !== undefined ? `; did you mean "${owner}/${near}"?` : ''} (it has: ${all.join(', ') || 'none'})` };
}
