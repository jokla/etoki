import { evaluatePlugin, type PluginBundle } from '../plugins/plugin.ts';
import type { OpenPainter } from './painter.ts';

/** The painters of the Plugins a Scene carries, by full Component type ("plugin-name/type"). Browser only: their code may need a page to load. */
export function pluginPainters(bundles: readonly PluginBundle[] = []): [string, OpenPainter][] {
  return bundles.flatMap(({ name, painters }) => {
    if (painters === undefined) return [];
    const exported = evaluatePlugin(painters);
    if (typeof exported !== 'object' || exported === null) throw new Error(`the "painters" module of Plugin "${name}" must default-export definePainters({ … }) from "etoki"`);
    return Object.entries(exported as Record<string, OpenPainter>).map(([type, open]): [string, OpenPainter] => [`${name}/${type}`, open]);
  });
}
