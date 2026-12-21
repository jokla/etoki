import { ACTION_PRESETS, defineComponent, z, type ElementDecl } from 'etoki';
import { checkExplode, cueLengthOf, EXPLODE_ACTIONS } from './explode.ts';
import { LOOK_ACTIONS, LOOK_CHECKS } from './look.ts';
import type { PreparedAssembly } from './model.ts';
import { assemblyAt } from './state.ts';

type AssemblyParams = Record<string, never>;

/** The actions the core does not have. */
export const ACTIONS = [
  ...LOOK_ACTIONS,
  ...EXPLODE_ACTIONS,
];

/** The actions each Part supports. */
const PART_ACTIONS = [
  ...['appear', 'hide', 'highlight', 'dim'],
  ...LOOK_ACTIONS,
  ...EXPLODE_ACTIONS,
];

/** What is wrong with the words of a Cue on a Part, by its action. */
const PART_CHECKS: Record<string, (part: string, args: readonly string[]) => string | undefined> = {
  ...LOOK_CHECKS,
};

/** A 3D product, drawn by the painter in src/draw from the state src/state.ts works out. Its elements are the Parts. */
export const assembly = defineComponent<AssemblyParams>({
  type: 'assembly',
  params: z.object({}).strict() as z.ZodType<AssemblyParams>,
  actions: [...ACTION_PRESETS.instance, ...EXPLODE_ACTIONS],
  elements({ model }): ElementDecl[] {
    const parts = (model as Partial<PreparedAssembly> | undefined)?.parts;
    if (parts === undefined) throw new Error('it shows an Assembly, so give it a "model" whose file has "type: 3d/assembly"');
    return parts.map(({ name }) => ({ id: name, actions: PART_ACTIONS }));
  },
  checkCue({ element, action, args, model }) {
    if (EXPLODE_ACTIONS.includes(action)) return checkExplode(model as PreparedAssembly, element, action, args);
    return element === undefined ? undefined : PART_CHECKS[action]?.(element, args);
  },
  cueLength: ({ element, action, args, model }) => cueLengthOf(model as PreparedAssembly, element, action, args),
  picture: (context) => ({ box: context.area, data: assemblyAt(context) }),
  draw: () => ({ kind: 'group', children: [] }),
});
