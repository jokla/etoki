import { ACTION_PRESETS, defineComponent, z } from 'etoki';
import type { PreparedAssembly } from './model.ts';
import { assemblyAt } from './state.ts';

type AssemblyParams = Record<string, never>;

/** A 3D product, drawn by the painter in src/draw from the state src/state.ts works out. */
export const assembly = defineComponent<AssemblyParams>({
  type: 'assembly',
  params: z.object({}).strict() as z.ZodType<AssemblyParams>,
  actions: ACTION_PRESETS.instance,
  picture: ({ model, area, theme }) => ({ box: area, data: assemblyAt({ assembly: model as PreparedAssembly, aspect: area.width / area.height, background: theme.background }) }),
  draw: () => ({ kind: 'group', children: [] }),
});
