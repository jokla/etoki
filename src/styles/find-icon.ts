/** Icons by name: the project's own (`icons/<name>.svg`), Etoki's, and all of Tabler as `tabler:<name>`. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { PATH_DATA } from '../display/path.ts';
import { closest } from '../project/closest.ts';
import { ICON_NAMES } from './icon-names.ts';
import { tablerIcons } from './shipped.ts';

/** The folder of a project's own icons. */
export const ICONS_DIR = 'icons';
const TABLER = 'tabler:';

/** The names of a project's own icons. */
export const ownIcons = (root: string): string[] =>
  existsSync(join(root, ICONS_DIR)) ? readdirSync(join(root, ICONS_DIR)).filter((file) => file.endsWith('.svg') && !file.startsWith('.')).map((file) => basename(file, '.svg')).sort() : [];

/** The paths of an icon, or what is wrong with its name or file, for the author. */
export function findIcon(name: string, root: string): string[] | { problem: string } {
  const own = ownIcons(root);
  if (own.includes(name)) {
    const icon = readIcon(readFileSync(join(root, ICONS_DIR, `${name}.svg`), 'utf8'));
    return 'wrong' in icon ? { problem: `${ICONS_DIR}/${name}.svg cannot be drawn in every Style: ${icon.wrong.join('; ')}` } : icon.paths;
  }
  const isTabler = name.startsWith(TABLER);
  const drawing = isTabler ? name.slice(TABLER.length) : Object.hasOwn(ICON_NAMES, name) ? ICON_NAMES[name]! : undefined;
  const all = tablerIcons();
  if (drawing !== undefined && Object.hasOwn(all, drawing)) return all[drawing]!.paths;
  const near = isTabler ? closest(name.slice(TABLER.length), Object.keys(all)) : closest(name, [...own, ...Object.keys(ICON_NAMES)]);
  const word = name.slice(isTabler ? TABLER.length : 0).split(/[^a-z0-9]/i)[0] || 'word';
  const hint = near !== undefined ? `did you mean "${isTabler ? TABLER : ''}${near}"?` : !isTabler && Object.hasOwn(all, name) ? `Tabler has one: "${TABLER}${name}"` : `find one with: etoki icons ${word}`;
  return { problem: `there is no icon "${name}"; ${hint}` };
}

/** The rules every icon is drawn by, so that any Style can draw it again from its lines. */
export function readIcon(svg: string): { paths: string[] } | { wrong: string[] } {
  const text = svg.replace(/<!--.*?-->|<\?.*?\?>|<!DOCTYPE[^>]*>|<(title|desc)\b[^>]*>.*?<\/\1>/gs, '');
  const paths = [...text.matchAll(/<path\b[^>]*?\sd="([^"]*)"/g)].map(([, d]) => d!.trim());
  const others = [...new Set([...text.matchAll(/<([a-z][\w:]*)/gi)].map(([, tag]) => tag!).filter((tag) => tag !== 'svg' && tag !== 'path'))];
  const colours = [...text.matchAll(/\b(?:fill|stroke)\s*[=:]\s*["']?([^"';\s/>]+)/gi)].map(([, colour]) => colour!).filter((colour) => !['none', 'currentcolor'].includes(colour.toLowerCase()));
  const wrong = [
    ...(/\sviewBox="0 0 24 24"/.test(text) ? [] : ['its viewBox must be "0 0 24 24"']),
    ...(/\bstroke-width\s*[=:]\s*["']?2(?:\.0*)?\b/.test(text) ? [] : ['its lines must be 2 wide (stroke-width="2")']),
    ...(others.length > 0 ? [`it may only hold <path>, not ${others.map((tag) => `<${tag}>`).join(', ')}; most drawing programs can turn shapes into paths`] : []),
    ...(/\stransform\s*=/.test(text) ? ['it may have no transform; apply it to the paths'] : []),
    ...(colours.length > 0 ? [`it may name no colours (${[...new Set(colours)].join(', ')}), which the Style gives; use stroke="currentColor" and fill="none"`] : []),
    ...(paths.length === 0 ? ['it has no <path> with a d'] : paths.some((d) => !PATH_DATA.test(d)) ? ['the d of a <path> holds something that is not a drawing'] : []),
  ];
  return wrong.length > 0 ? { wrong } : { paths };
}

export interface FoundIcon {
  name: string;
  /** Where it comes from. */
  from: 'project' | 'etoki' | 'tabler';
}

/** Icons found by words in their names or by what they are for, the best first. Without words, the project's and Etoki's own. */
export function searchIcons(words: readonly string[], root?: string): FoundIcon[] {
  const own = root === undefined ? [] : ownIcons(root);
  const all = tablerIcons();
  const wanted = words.map((word) => word.toLowerCase());
  const etoki = Object.entries(ICON_NAMES).filter(([name]) => !own.includes(name));
  // A word in the name counts more than one in the tags, a whole word more than a part of one.
  const score = (name: string, tags: string) =>
    wanted.reduce((sum, word) => {
      const [inName, inTags] = [name.split(/[^a-z0-9]+/), tags.split(/[^a-z0-9]+/)];
      const points = name === word ? 9 : inName.includes(word) ? 6 : inTags.includes(word) ? 4 : inName.some((part) => part.startsWith(word)) ? 3 : inTags.some((part) => part.startsWith(word)) ? 1 : -99;
      return sum + points;
    }, 0);
  const candidates = [
    ...own.map((name) => ({ name, from: 'project' as const, score: score(name, '') })),
    ...etoki.map(([name, drawing]) => ({ name, from: 'etoki' as const, score: score(name, `${drawing} ${all[drawing]?.words ?? ''}`) })),
    ...(wanted.length === 0 ? [] : Object.entries(all).filter(([name]) => !Object.values(ICON_NAMES).includes(name)).map(([name, { words }]) => ({ name: TABLER + name, from: 'tabler' as const, score: score(name, words) }))),
  ];
  const rank = { project: 0, etoki: 1, tabler: 2 };
  return candidates
    .filter((icon) => wanted.length === 0 || icon.score > 0)
    .sort((a, b) => b.score - a.score || rank[a.from] - rank[b.from] || a.name.length - b.name.length || (a.name < b.name ? -1 : 1))
    .map(({ name, from }) => ({ name, from }));
}
