import { GRAPH_ACTIONS, defineComponent, graph, kitOf, z, type Box, type DisplayNode, type ElementDecl, type Kit, type Theme } from 'etoki';
import { connectionId, type Pipeline } from './model.ts';

const Params = z
  .object({
    direction: z.enum(['right', 'down']).default('right'),
  })
  .strict();
type Params = z.infer<typeof Params>;

/** The core graph Component's own node height, so annotations scale with its layout. */
const NODE_HEIGHT = 120;
/** The same for the emblem of a stage with an icon. */
const EMBLEM_SIZE = 190;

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
    nodes: model.stages.map((s) => ({ id: s.id, label: s.label ?? s.id, note: `${s.rate} fps · ${s.latency} ms`, icon: s.icon, tone: s.tone })),
    connections: model.connections.map((c) => ({ id: connectionId(c), from: c.from, to: c.to, ...(c.rate !== undefined ? { label: `${c.rate} fps` } : {}) })),
  };
}

/** A stage's group holds its box or its emblem first; the GPU badge is added to the group, on the upper right corner of either. */
function annotateStage(node: DisplayNode, model: Pipeline, theme: Theme, kit: Kit, area: Box): DisplayNode {
  if (node.kind !== 'group') return node;
  const stage = model.stages.find((s) => s.id === node.id);
  const first = node.children[0];
  if (stage === undefined || (first?.kind !== 'rect' && first?.kind !== 'emblem')) return node;
  const box = first.kind === 'rect' ? first : { x: first.cx - first.size / 2, y: first.cy - first.size / 2, width: first.size, height: first.size };
  const s = first.kind === 'rect' ? box.height / NODE_HEIGHT : box.height / EMBLEM_SIZE;
  const children: DisplayNode[] = [...node.children];
  if (stage.gpu) {
    const up = Math.max(1, Math.min(area.width / 1920, area.height / 918));
    const headScale = Math.min(1, kit.look.headingSize);
    const fontSize = Math.max((25 * up) / headScale, (34 * s) / headScale);
    const textW = kit.width('GPU', fontSize, 600);
    const w = Math.max(textW + 24 * Math.max(s, up * 0.7), 76 * up, 102 * s);
    const h = Math.max(fontSize * headScale * 1.38, 36 * up, 46 * s);
    const x = box.x + box.width - w + 12 * s;
    const y = box.y - h * 0.75;
    children.push(
      { kind: 'rect', x, y, width: w, height: h, radius: 10 * s, fill: theme.accent, stroke: theme.ink, strokeWidth: 2 * s },
      { kind: 'text', x: x + w / 2, y: y + h / 2 + fontSize * headScale * 0.35, lines: ['GPU'], fontSize, fontWeight: 600, align: 'middle', fill: theme.surface, room: textW },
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
  // A Pipeline has no Versions, so the core graph says why there is nothing to "show".
  checkCue: (cue) => graph.checkCue!({ ...cue, params: paramsFor(cue.params), model: asGraph(cue.model as Pipeline) }),
  icons: ({ model }) => (model as Pipeline).stages.flatMap(({ icon }) => icon ?? []),
  draw(context) {
    const pipeline = context.model as Pipeline;
    const kit = kitOf(context);
    const drawn = graph.draw({ ...context, params: paramsFor(context.params), model: asGraph(pipeline) });
    if (drawn.kind !== 'group') return drawn;
    return { ...drawn, children: drawn.children.map((c) => annotateStage(c, pipeline, context.theme, kit, context.area)) };
  },
});
