import { ACTION_PRESETS, closest, defineComponent, z, type ElementDecl } from 'etoki';
import { checkExplode, cueLengthOf, EXPLODE_ACTIONS } from './explode.ts';
import { checkLabel, LABEL_ACTIONS, labelsOf } from './labels.ts';
import { LIGHT_ACTIONS, LIGHT_CHECKS } from './light.ts';
import { LOOK_ACTIONS, LOOK_CHECKS } from './look.ts';
import type { PreparedAssembly } from './model.ts';
import { checkMovements, checkPlay, MOVEMENT_ACTIONS, playLengthOf } from './movement.ts';
import { checkShellCue, checkShells } from './shell.ts';
import { assemblyAt, type AssemblyState } from './state.ts';
import { checkView, PART_VIEW_ACTIONS, VIEW_ACTIONS, viewLength } from './views.ts';

type AssemblyParams = Record<string, never>;

/** The actions the core does not have. */
export const ACTIONS = [
  ...LIGHT_ACTIONS,
  ...LOOK_ACTIONS,
  ...EXPLODE_ACTIONS,
  ...VIEW_ACTIONS,
  ...LABEL_ACTIONS,
];

/** The actions the whole Assembly supports. */
const ASSEMBLY_ACTIONS = [
  ...ACTION_PRESETS.instance,
  ...LIGHT_ACTIONS,
  ...EXPLODE_ACTIONS,
  ...MOVEMENT_ACTIONS,
  ...VIEW_ACTIONS,
  ...LABEL_ACTIONS,
];

/** The actions each Part supports. */
const PART_ACTIONS = [
  ...['appear', 'hide', 'highlight', 'dim'],
  ...LOOK_ACTIONS,
  ...EXPLODE_ACTIONS,
  ...PART_VIEW_ACTIONS,
  ...LABEL_ACTIONS,
];

/** A 3D product, drawn by the painter in src/draw from the state src/state.ts works out. Its elements are the Parts. */
export const assembly = defineComponent<AssemblyParams, AssemblyState>({
  type: 'assembly',
  params: z.object({}).strict() as z.ZodType<AssemblyParams>,
  actions: ASSEMBLY_ACTIONS,
  elements({ model }): ElementDecl[] {
    const parts = (model as Partial<PreparedAssembly> | undefined)?.parts;
    if (parts === undefined) throw new Error('it shows an Assembly, so give it a "model" whose file has "type: 3d/assembly"');
    return parts.map(({ name }) => ({ id: name, actions: PART_ACTIONS }));
  },
  checkCue(cue) {
    const { element, action, args } = cue;
    const model = cue.model as PreparedAssembly;
    const shell = checkShellCue(model, element, action);
    if (shell !== undefined) return shell;
    if (EXPLODE_ACTIONS.includes(action)) return checkExplode(model, element, action, args);
    if (MOVEMENT_ACTIONS.includes(action)) return checkPlay(model, args);
    if (VIEW_ACTIONS.includes(action)) return checkView(cue, model);
    if (LABEL_ACTIONS.includes(action)) return checkLabel(element, args);
    return element === undefined ? LIGHT_CHECKS[action]?.(args) : LOOK_CHECKS[action]?.(element, args);
  },
  check: ({ model, beats, at }) => [...checkMovements(at(0).id, model as PreparedAssembly, beats, at), ...checkShells(model as PreparedAssembly, beats, at)],
  cueLength: (cue) => (VIEW_ACTIONS.includes(cue.action) ? viewLength(cue) : playLengthOf(cue.model as PreparedAssembly, cue.action, cue.args) ?? cueLengthOf(cue.model as PreparedAssembly, cue.element, cue.action, cue.args)),
  // Motors while Parts move, and the click of a lock once they are together again.
  effect({ element, action, args, model }) {
    if (action === 'assemble') return { name: 'latch', after: cueLengthOf(model as PreparedAssembly, element, action, args) ?? 0 };
    return action === 'explode' || MOVEMENT_ACTIONS.includes(action) ? 'servo' : undefined;
  },
  surface({ element, model }) {
    const parts = (model as PreparedAssembly).parts;
    const part = parts.find((p) => p.name === element);
    if (part === undefined) {
      const near = closest(element, parts.map((p) => p.name));
      return `there is no Part "${element}"${near !== undefined ? `; did you mean "${near}"?` : ` (Parts: ${parts.map((p) => p.name).join(', ')})`}`;
    }
    if (part.face === null) {
      const flat = parts.filter((p) => p.face !== null).map((p) => p.name);
      return `the Part "${element}" has no flat face to draw on (its largest is less than a sixteenth of its surface); name a Part with one, such as a screen${flat.length > 0 ? ` (Parts with one: ${flat.join(', ')})` : ''}`;
    }
    return undefined;
  },
  picture(context) {
    const data = assemblyAt(context);
    return { box: context.area, data, ...(data.styling !== undefined ? { styled: true as const } : {}) };
  },
  still: true,
  slow({ id, model }) {
    const lenses = (model as PreparedAssembly).parts.filter((part) => part.refracts).map((part) => part.name);
    return lenses.length === 0 ? undefined : `"${id}" has refracting lenses (${lenses.join(', ')}), which can more than double the time a frame takes; for drafts add --gpu, or give them the material glass, which does not refract`;
  },
  // Turned by hand, labels are laid out for what is shown, and their sides too.
  draw: (context) => labelsOf(context, (time) => context.shown ?? assemblyAt({ ...context, time, cues: (id) => context.cues(id).filter((cue) => cue.time <= context.time) })),
});
