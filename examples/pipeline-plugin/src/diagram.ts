import { GRAPH_ACTIONS, defineComponent, graph, z, type DisplayNode, type ElementDecl, type Theme } from 'etoki';
import { connectionId, type Pipeline } from './model.ts';

const Params = z
  .object({
    direction: z.enum(['right', 'down']).default('right'),
    /** Pixels kept free at the bottom of the stage, for a latency bar or another Component. */
    reserve: z.number().min(0).default(0),
  })
  .strict();
type Params = z.infer<typeof Params>;

/** The core graph Component's own node height, so annotations scale with its layout. */
const NODE_HEIGHT = 120;

/** The graph Component keeps its layout per params object, so each instance's params must stay the same object across frames. */
const graphParams = new WeakMap<object, { direction: 'right' | 'down' }>();
function paramsFor(params: Params) {
  let result = graphParams.get(params);
  if (result === undefined) graphParams.set(params, (result = { direction: params.direction }));
  return result;
}

/** The Pipeline Model as the plain graph the core graph Component lays out. */
function asGraph(model: Pipeline) {
  return {
    nodes: model.stages.map((s) => ({ id: s.id, label: s.label ?? s.id, note: `${s.rate} fps · ${s.latency} ms` })),
    connections: model.connections.map((c) => ({ id: connectionId(c), from: c.from, to: c.to, ...(c.rate !== undefined ? { label: `${c.rate} fps` } : {}) })),
  };
}

/** A stage's group holds its box first; the GPU badge is added to the group. */
function annotateStage(node: DisplayNode, model: Pipeline, theme: Theme): DisplayNode {
  if (node.kind !== 'group') return node;
  const stage = model.stages.find((s) => s.id === node.id);
  const box = node.children[0];
  if (stage === undefined || box?.kind !== 'rect') return node;
  const s = box.height / NODE_HEIGHT;
  const children: DisplayNode[] = [...node.children];
  if (stage.gpu) {
    const w = 84 * s;
    const h = 40 * s;
    const x = box.x + box.width - w + 12 * s;
    const y = box.y - h / 2;
    children.push(
      { kind: 'rect', x, y, width: w, height: h, radius: 10 * s, fill: theme.accent, stroke: theme.ink, strokeWidth: 2 * s },
      { kind: 'text', x: x + w / 2, y: y + h / 2 + 10 * s, lines: ['GPU'], fontSize: 28 * s, fontWeight: 600, align: 'middle', fill: theme.surface },
    );
  }
  return { ...node, children };
}

/**
 * The Pipeline Model drawn as a flow diagram. The core graph Component does the layout,
 * writes each stage's rate and latency and each connection's rate, and carries out the
 * actions; this adds the GPU badges.
 */
export const diagram = defineComponent<Params>({
  type: 'diagram',
  params: Params,
  actions: GRAPH_ACTIONS.instance,
  elements({ params, model }): ElementDecl[] {
    return graph.elements!({ params: paramsFor(params), model: asGraph(model as Pipeline) });
  },
  draw(context) {
    const pipeline = context.model as Pipeline;
    const drawn = graph.draw({ ...context, params: paramsFor(context.params), area: { ...context.area, height: context.area.height - context.params.reserve }, model: asGraph(pipeline) });
    if (drawn.kind !== 'group') return drawn;
    return { ...drawn, children: drawn.children.map((c) => annotateStage(c, pipeline, context.theme)) };
  },
});
