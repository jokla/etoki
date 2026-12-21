import { ACTION_PRESETS, defineComponent, z, type ElementDecl } from 'etoki';
import { LIGHT_ACTIONS, LIGHT_CHECKS } from './light.ts';
import { LOOK_ACTIONS, LOOK_CHECKS } from './look.ts';
import type { PreparedAssembly } from './model.ts';
import { assemblyAt } from './state.ts';

type AssemblyParams = Record<string, never>;

/** The actions the core does not have. */
export const ACTIONS = [
  ...LIGHT_ACTIONS,
  ...LOOK_ACTIONS,
];

/** The actions the whole Assembly supports. */
const ASSEMBLY_ACTIONS = [
  ...ACTION_PRESETS.instance,
  ...LIGHT_ACTIONS,
];

/** The actions each Part supports. */
const PART_ACTIONS = [
  ...['appear', 'hide', 'highlight', 'dim'],
  ...LOOK_ACTIONS,
];

/** What is wrong with the words of a Cue on a Part, by its action. */
const PART_CHECKS: Record<string, (part: string, args: readonly string[]) => string | undefined> = {
  ...LOOK_CHECKS,
};

/** What is wrong with the words of a Cue on the whole Assembly, by its action. */
const ASSEMBLY_CHECKS: Record<string, (args: readonly string[]) => string | undefined> = {
  ...LIGHT_CHECKS,
};

/** A 3D product, drawn by the painter in src/draw from the state src/state.ts works out. Its elements are the Parts. */
export const assembly = defineComponent<AssemblyParams>({
  type: 'assembly',
  params: z.object({}).strict() as z.ZodType<AssemblyParams>,
  actions: ASSEMBLY_ACTIONS,
  elements({ model }): ElementDecl[] {
    const parts = (model as Partial<PreparedAssembly> | undefined)?.parts;
    if (parts === undefined) throw new Error('it shows an Assembly, so give it a "model" whose file has "type: 3d/assembly"');
    return parts.map(({ name }) => ({ id: name, actions: PART_ACTIONS }));
  },
  checkCue: ({ element, action, args }) => (element === undefined ? ASSEMBLY_CHECKS[action]?.(args) : PART_CHECKS[action]?.(element, args)),
  picture: (context) => ({ box: context.area, data: assemblyAt(context) }),
  slow({ id, model }) {
    const lenses = (model as PreparedAssembly).parts.filter((part) => part.refracts).map((part) => part.name);
    return lenses.length === 0 ? undefined : `"${id}" has refracting lenses (${lenses.join(', ')}), which can more than double the time a frame takes; for drafts add --gpu, or give them the material glass, which does not refract`;
  },
  draw: () => ({ kind: 'group', children: [] }),
});
