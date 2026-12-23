/** Spike: only the names, so that a Script with these Components can be checked. What they look like is in ../../figures.ts. */
import { ACTION_PRESETS, defineComponent, definePlugin, GRAPH_ACTIONS, z } from 'etoki';

const empty = { kind: 'group' as const, children: [] };
const infographic = defineComponent<any>({ type: 'infographic', params: z.any(), actions: ACTION_PRESETS.instance, elements: ({ params }) => params.items.map(({ id }: { id: string }) => ({ id, actions: ACTION_PRESETS.part })), draw: () => empty });
void GRAPH_ACTIONS;
export default definePlugin({ name: 'styles', components: [infographic] });
