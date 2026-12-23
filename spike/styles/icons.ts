// @ts-nocheck: its packages are installed only in this folder, so a plain checkout cannot resolve them.
/** Spike: icons by meaning. A Script says `icon: camera`; the style says which drawing of a camera. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pointsOnPath } from 'points-on-path';
import outline from '@tabler/icons/tabler-nodes-outline.json' with { type: 'json' };

/** One path of an icon, in a square of `size` units. */
export interface IconPath { d: string; stroke: boolean; opacity: number; points?: [number, number][][] }
export interface Icon { size: number; paths: IconPath[] }

/**
 * A project's own icons, `icons/<name>.svg`, come before the shipped ones. Held to the shipped set's
 * drawing rules (24 grid, line width 2, paths only), so every style can draw them like the others.
 */
function ownIcon(name: string): string[] | undefined {
  const file = join(process.cwd(), 'icons', `${name}.svg`);
  if (!existsSync(file)) return undefined;
  const svg = readFileSync(file, 'utf8');
  const wrong = [!/viewBox="0 0 24 24"/.test(svg) && 'viewBox must be "0 0 24 24"', !/stroke-width="2"/.test(svg) && 'stroke-width must be 2', /<(?!\/|svg|path)/.test(svg) && 'only <path> is allowed', /#[0-9a-f]{3}|rgb\(/i.test(svg) && 'no colours: the style gives them'].filter(Boolean);
  if (wrong.length > 0) throw new Error(`${name}.svg: ${wrong.join('; ')}`);
  return [...svg.matchAll(/<path d="([^"]*)"/g)].map((m) => m[1]!);
}

/** Meaning: [Tabler name, Phosphor name] (Phosphor was tried for two tones, then dropped). The published set of names would be this table, kept small. */
export const NAMES: Record<string, [string, string]> = {
  camera: ['camera', 'camera'], light: ['sun', 'sun'], lens: ['aperture', 'aperture'], sensor: ['cpu', 'cpu'], phone: ['device-mobile', 'device-mobile'],
  image: ['photo', 'image'], person: ['user', 'user'], team: ['users', 'users'], router: ['arrows-split', 'arrows-split'], eye: ['eye', 'eye'],
  target: ['target', 'crosshair'], shield: ['shield', 'shield'], screen: ['device-desktop', 'monitor'], layers: ['stack-2', 'stack'], clock: ['clock-hour-4', 'clock'],
  ticket: ['ticket', 'ticket'], code: ['file-code', 'file-code'], check: ['circle-check', 'check-circle'], rocket: ['rocket', 'rocket-launch'], bug: ['bug', 'bug'],
  bolt: ['bolt', 'lightning'], database: ['database', 'database'], warning: ['alert-triangle', 'warning'], message: ['message', 'chat-circle'],
};

type Nodes = Record<string, [string, { d?: string }][]>;
export function icon(name: string, set: 'outline' | 'duotone' | 'lines'): Icon {
  const names = NAMES[name];
  const own = ownIcon(name);
  if (own === undefined && names === undefined) throw new Error(`no icon "${name}" (icons: ${Object.keys(NAMES).join(', ')})`);
  const lines = own ?? (outline as unknown as Nodes)[names![0]]!.map(([, a]) => a.d!);
  if (set === 'lines') return { size: 24, paths: lines.map((d) => ({ d, stroke: true, opacity: 1, points: pointsOnPath(d, 0.15) as [number, number][][] })) };
  // Two tones from one drawing: closed shapes get a pale fill under the same outline. No second set needed.
  if (set === 'duotone') return { size: 24, paths: [...lines.filter(closed).map((d) => ({ d, stroke: false, opacity: 0.22 })), ...lines.map((d) => ({ d, stroke: true, opacity: 1 }))] };
  return { size: 24, paths: lines.map((d) => ({ d, stroke: true, opacity: 1 })) };
}
/** Whether a path encloses an area: it is closed, or ends where it began. */
function closed(d: string): boolean {
  if (/z\s*$/i.test(d)) return true;
  const points = pointsOnPath(d, 0.2)[0] ?? [];
  const [a, b] = [points[0], points.at(-1)];
  return points.length > 6 && a !== undefined && b !== undefined && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.6;
}
