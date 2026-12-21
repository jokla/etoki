import { ACTION_PRESETS, defineComponent, z, type ElementDecl } from 'etoki';
import { LOOK_ACTIONS, LOOK_CHECKS } from './look.ts';
import type { PreparedAssembly } from './model.ts';
import { assemblyAt } from './state.ts';
import { checkView, PART_VIEW_ACTIONS, VIEW_ACTIONS, viewLength } from './views.ts';

type AssemblyParams = Record<string, never>;

/** The actions the core does not have. */
export const ACTIONS = [
  ...LOOK_ACTIONS,
  ...VIEW_ACTIONS,
];

/** The actions each Part supports. */
const PART_ACTIONS = [
  ...['appear', 'hide', 'highlight', 'dim'],
  ...LOOK_ACTIONS,
  ...PART_VIEW_ACTIONS,
];

/** What is wrong with the words of a Cue on a Part, by its action. */
const PART_CHECKS: Record<string, (part: string, args: readonly string[]) => string | undefined> = {
  ...LOOK_CHECKS,
};

/** A 3D product, drawn by the painter in src/draw from the state src/state.ts works out. Its elements are the Parts. */
export const assembly = defineComponent<AssemblyParams>({
  type: 'assembly',
  params: z.object({}).strict() as z.ZodType<AssemblyParams>,
  actions: [...ACTION_PRESETS.instance, ...VIEW_ACTIONS],
  elements({ model }): ElementDecl[] {
    const parts = (model as Partial<PreparedAssembly> | undefined)?.parts;
    if (parts === undefined) throw new Error('it shows an Assembly, so give it a "model" whose file has "type: 3d/assembly"');
    return parts.map(({ name }) => ({ id: name, actions: PART_ACTIONS }));
  },
  checkCue(cue) {
    const { element, action, args } = cue;
    if (VIEW_ACTIONS.includes(action)) return checkView(cue, cue.model as PreparedAssembly);
    return element === undefined ? undefined : PART_CHECKS[action]?.(element, args);
  },
  cueLength: (cue) => (VIEW_ACTIONS.includes(cue.action) ? viewLength(cue) : undefined),
  picture: (context) => ({ box: context.area, data: assemblyAt(context) }),
  draw: () => ({ kind: 'group', children: [] }),
});
