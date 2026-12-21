/** Which lighting setup an Assembly is seen in, and the `light` action that changes it. What each looks like is in src/draw/lighting.ts. */
import { closest, type DrawContext } from 'etoki';
import { changeTo, mixNumbers, valueAt } from './change.ts';

export const LIGHTS = ['studio', 'soft', 'dark'] as const;
export type LightName = (typeof LIGHTS)[number];

/** How much of each setup there is; together 1. Between two setups there is some of both, as light adds up. */
export type Light = Record<LightName, number>;

const only = (name: string): Light => Object.fromEntries(LIGHTS.map((l) => [l, l === name ? 1 : 0])) as Light;
const mix = (a: Light, b: Light, p: number): Light => Object.fromEntries(LIGHTS.map((l) => [l, mixNumbers(a[l], b[l], p)])) as Light;

export function lightOf({ cues, time }: DrawContext<unknown>): Light {
  const changes = cues().filter((cue) => cue.action === 'light').map((cue) => changeTo(cue, only(cue.args[0]!)));
  return valueAt(only('studio'), changes, time, mix);
}

/** The actions on the whole Assembly that are carried out here. */
export const LIGHT_ACTIONS = ['light'];

const isDuration = (arg: string) => /^\d+(\.\d+)?(ms|s)$/.test(arg);

/** What is wrong with the words of a Cue on the whole Assembly, by its action. */
export const LIGHT_CHECKS: Record<string, (args: readonly string[]) => string | undefined> = {
  light([name, ...rest]) {
    const known = `(setups: ${LIGHTS.join(', ')})`;
    if (name === undefined || isDuration(name)) return `it needs a lighting setup, e.g. {device light dark} ${known}`;
    if (!(LIGHTS as readonly string[]).includes(name)) {
      const near = closest(name, LIGHTS);
      return `unknown lighting setup "${name}"${near !== undefined ? `; did you mean "${near}"?` : ` ${known}`}`;
    }
    const extra = rest.find((arg, i) => i > 0 || !isDuration(arg));
    return extra === undefined ? undefined : `"${extra}" is one word too many; after the setup comes only how long the change takes, e.g. {device light ${name} 1s}`;
  },
};
