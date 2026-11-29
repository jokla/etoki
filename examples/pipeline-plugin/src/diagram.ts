import { GRAPH_ACTIONS, defineComponent, graph, mixColour, pointAlong, textWidth, z, type DisplayNode, type ElementDecl, type Theme } from 'etoki';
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
    nodes: model.stages.map((s) => ({ id: s.id, label: s.label ?? s.id })),
    connections: model.connections.map((c) => ({ id: connectionId(c), from: c.from, to: c.to })),
  };
}

/** A stage's group holds its box first; the rate, latency and GPU badge are added to the group. */
function annotateStage(node: DisplayNode, model: Pipeline, theme: Theme): DisplayNode {
  if (node.kind !== 'group') return node;
  const stage = model.stages.find((s) => s.id === node.id);
  const box = node.children[0];
  if (stage === undefined || box?.kind !== 'rect') return node;
  const s = box.height / NODE_HEIGHT;
  const children: DisplayNode[] = [
    ...node.children,
    { kind: 'text', x: box.x + box.width / 2, y: box.y + box.height + 38 * s, lines: [`${stage.rate} fps · ${stage.latency} ms`], fontSize: 28 * s, align: 'middle', fill: theme.ink },
  ];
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

/** A connection's arrow gets its rate written beside its longest stretch; both then share the connection's id. */
function annotateConnection(line: DisplayNode, model: Pipeline, theme: Theme, scale: number): DisplayNode {
  if (line.kind !== 'line') return line;
  const connection = model.connections.find((c) => connectionId(c) === line.id);
  if (connection?.rate === undefined) return line;
  // The stretch of the arrow that holds its halfway point.
  const lengths = line.points.slice(1).map((q, i) => Math.hypot(q[0] - line.points[i]![0], q[1] - line.points[i]![1]));
  let walked = 0;
  let index = 0;
  while (index < lengths.length - 1 && walked + lengths[index]! < lengths.reduce((x, y) => x + y, 0) / 2) walked += lengths[index++]!;
  const from = line.points[index]!;
  const to = line.points[index + 1] ?? from;
  const centre = pointAlong(line.points, 0.5);
  const text = `${connection.rate} fps`;
  const font = 24 * scale;
  // Step off the stretch along its normal (the upper side), far enough for the text box to clear it.
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  let nx = -(to[1] - from[1]) / length;
  let ny = (to[0] - from[0]) / length;
  if (ny > 0 || (ny === 0 && nx > 0)) [nx, ny] = [-nx, -ny];
  const away = (textWidth(text, font) / 2) * Math.abs(nx) + (font / 2) * Math.abs(ny) + 10 * scale;
  const { id, ...arrow } = line;
  return {
    kind: 'group',
    id,
    children: [
      arrow,
      {
        kind: 'text',
        x: centre[0] + nx * away,
        y: centre[1] + ny * away + font * 0.35,
        lines: [text],
        fontSize: font,
        align: 'middle',
        fill: mixColour(theme.ink, theme.surface, 0.25),
      },
    ],
  };
}

/**
 * The Pipeline Model drawn as a flow diagram. The core graph Component does the layout and
 * carries out the actions; this adds each stage's rate, latency and GPU badge, and each
 * connection's rate.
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
    const stage = drawn.children.find((c) => c.kind === 'group' && c.children[0]?.kind === 'rect');
    const box = stage?.kind === 'group' ? stage.children[0] : undefined;
    const scale = box?.kind === 'rect' ? box.height / NODE_HEIGHT : 1;
    return {
      ...drawn,
      children: drawn.children.map((c) => (c.kind === 'line' ? annotateConnection(c, pipeline, context.theme, scale) : annotateStage(c, pipeline, context.theme))),
    };
  },
});
