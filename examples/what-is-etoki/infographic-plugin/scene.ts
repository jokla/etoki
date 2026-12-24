import { ACTION_PRESETS, defineComponent, mixColour, pointAlong, textWidth, transitionLength, z, type Box, type DisplayNode, type ElementDecl } from 'etoki';
import { drawIcon, ICONS, rect, tonesOf, type IconName, type ToneName } from './icons.ts';

const TONE_NAMES = ['blue', 'coral', 'violet', 'teal', 'amber', 'grey'] as const satisfies readonly ToneName[];
const Id = z.string().regex(/^[a-z][a-z0-9-]*$/);
const Share = z.number().min(0).max(1);

const Item = z.object({
  id: Id,
  icon: z.enum(Object.keys(ICONS) as [IconName, ...IconName[]]),
  /** Centre of the icon, as fractions of the area. */
  x: Share,
  y: Share,
  /** Height in pixels of the icon, or of the tile it sits on. */
  size: z.number().min(40).max(900).default(220),
  tone: z.enum(TONE_NAMES).default('blue'),
  /** Draws a rounded tile behind the icon. */
  tile: z.boolean().default(false),
  /** Crosses the icon out. */
  crossed: z.boolean().default(false),
  label: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  labelSize: z.number().min(16).max(160).default(36),
}).strict();

const Link = z.object({
  /** Defaults to "from-to". */
  id: Id.optional(),
  from: Id,
  to: Id,
  /** Bends the arrow sideways, as a share of its length. */
  bend: z.number().min(-1).max(1).default(0),
  /** Said in a bubble on the arrow. */
  label: z.string().min(1).optional(),
}).strict();

const Params = z.object({
  /** A heading at the top: the element `title`. */
  title: z.string().min(1).optional(),
  items: z.array(Item).min(1),
  links: z.array(Link).default([]),
}).strict().superRefine((s, ctx) => {
  const ids = new Set<string>(['title']);
  const add = (id: string, path: (string | number)[]) => {
    if (ids.has(id)) ctx.addIssue({ code: 'custom', path, message: `id "${id}" is already used in this scene` });
    ids.add(id);
  };
  s.items.forEach((n, i) => add(n.id, ['items', i, 'id']));
  s.links.forEach((l, i) => {
    for (const end of ['from', 'to'] as const) if (!s.items.some((n) => n.id === l[end])) ctx.addIssue({ code: 'custom', path: ['links', i, end], message: `no item "${l[end]}"` });
    add(linkId(l), ['links', i]);
  });
});

type SceneParams = z.infer<typeof Params>;
type ItemData = SceneParams['items'][number];
type LinkData = SceneParams['links'][number];
type Pt = [number, number];
const linkId = (l: { id?: string; from: string; to: string }) => l.id ?? `${l.from}-${l.to}`;

const GAP = 26;

/** Where a line from the centre of an item towards `to` leaves its square. */
function edge(c: Pt, half: number, to: Pt): Pt {
  const dx = to[0] - c[0], dy = to[1] - c[1];
  const k = (half + GAP) / Math.max(Math.abs(dx), Math.abs(dy), 1);
  return [c[0] + dx * k, c[1] + dy * k];
}

/** Room an item's label takes under it, so that an arrow leaving downwards starts below it. */
const under = (n: ItemData) => (n.label ? n.labelSize * 1.35 : 0) + (n.note ? 36 : 0);

function route(l: LinkData, items: ItemData[], area: Box): Pt[] {
  const [a, b] = [items.find((n) => n.id === l.from)!, items.find((n) => n.id === l.to)!];
  const at = (n: ItemData): Pt => [area.x + n.x * area.width, area.y + n.y * area.height];
  const start = edge(at(a), a.size / 2, at(b));
  const end = edge(at(b), b.size / 2, at(a));
  if (start[1] > at(a)[1] + a.size / 2) start[1] += under(a);
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const mid: Pt = [(start[0] + end[0]) / 2 - dy * l.bend, (start[1] + end[1]) / 2 + dx * l.bend];
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24, u = 1 - t;
    return [u * u * start[0] + 2 * u * t * mid[0] + t * t * end[0], u * u * start[1] + 2 * u * t * mid[1] + t * t * end[1]];
  });
}

/** An illustrated scene: icons placed by hand, joined by curved arrows. Icons pop in on `appear` and move on `play`. */
export const scene = defineComponent<SceneParams>({
  type: 'scene',
  params: Params as z.ZodType<SceneParams>,
  actions: ACTION_PRESETS.instance,
  elements({ params }): ElementDecl[] {
    return [
      ...(params.title ? [{ id: 'title', actions: ACTION_PRESETS.shown }] : []),
      ...params.items.map((n) => ({ id: n.id, actions: [...ACTION_PRESETS.part, 'play'] })),
      ...params.links.map((l) => ({ id: linkId(l), actions: [...ACTION_PRESETS.part, 'flow'] })),
    ];
  },
  draw({ params, area, theme, style, state, cues, time }) {
    const tones = tonesOf(theme, style?.look.tones);
    const drawItem = (n: ItemData): DisplayNode => {
      const s = state(n.id);
      const tone = tones[n.tone];
      const play = cues(n.id).filter((c) => c.action === 'play').at(-1);
      const p = play && Math.min(1, Math.max(0, (time - play.time) / Math.max(0.001, transitionLength(play.args))));
      const cx = area.x + n.x * area.width, cy = area.y + n.y * area.height;
      // Grows a little past its size and back while it appears.
      const pop = 0.8 + 0.2 * s.opacity + 0.1 * Math.sin(Math.PI * s.opacity) * (s.visibility === 'hiding' ? 0 : 1);
      const scale = (n.size / 100) * pop * (1 + 0.08 * s.pulse);
      const icon = drawIcon(n.icon, n.tone, p, tones);
      const art: DisplayNode[] = [
        ...(s.highlight > 0 ? [{ kind: 'rect', x: -7, y: -7, width: 114, height: 114, radius: 26, stroke: theme.accent, strokeWidth: 3.5, fill: 'none', opacity: s.highlight } as DisplayNode] : []),
        ...(n.tile ? [{ kind: 'rect', x: 0, y: 4, width: 100, height: 100, radius: 22, fill: tone.base, opacity: 0.14 } as DisplayNode, { kind: 'rect', x: 0, y: 0, width: 100, height: 100, radius: 22, fill: tone.soft } as DisplayNode] : []),
        n.tile ? { kind: 'group', transform: { x: 19, y: 19, scale: 0.62 }, children: icon } : { kind: 'group', children: icon },
        ...(n.crossed ? [{ kind: 'line', points: [[4, 96], [96, 4]], stroke: theme.background, strokeWidth: 15 } as DisplayNode, { kind: 'line', points: [[4, 96], [96, 4]], stroke: theme.warning, strokeWidth: 7 } as DisplayNode] : []),
      ];
      const base = cy + n.size / 2 + n.labelSize * 1.15 + (n.tile ? 16 : 6);
      return {
        kind: 'group', id: n.id, children: [
          { kind: 'group', transform: { x: cx - 50 * scale, y: cy - 50 * scale, scale }, children: art },
          ...(n.label ? [{ kind: 'text', x: cx, y: base, lines: [n.label], fontSize: n.labelSize, fontWeight: 600, align: 'middle', fill: theme.ink } as DisplayNode] : []),
          ...(n.note ? [{ kind: 'text', x: cx, y: base + 26 + n.labelSize * 0.35, lines: [n.note], fontSize: 28, align: 'middle', fill: tones.grey.deep } as DisplayNode] : []),
        ],
      };
    };

    const drawLink = (l: LinkData): DisplayNode => {
      const s = state(linkId(l));
      const all = route(l, params.items, area);
      // The arrow draws itself from its start while it appears.
      const drawn = s.visibility === 'showing' ? s.opacity : 1;
      const points = drawn >= 1 ? all : Array.from({ length: 25 }, (_, i) => pointAlong(all, (i / 24) * drawn));
      const tip = points[24]!, back = points[21]!;
      const d = Math.hypot(tip[0] - back[0], tip[1] - back[1]) || 1;
      const [ux, uy] = [(tip[0] - back[0]) / d, (tip[1] - back[1]) / d];
      const head: Pt[] = [tip, [tip[0] - 24 * ux - 13 * uy, tip[1] - 24 * uy + 13 * ux], [tip[0] - 24 * ux + 13 * uy, tip[1] - 24 * uy - 13 * ux], tip];
      const children: DisplayNode[] = [
        { kind: 'line', points: [...points.slice(0, 24), [tip[0] - 14 * ux, tip[1] - 14 * uy]], stroke: mixColour(theme.ink, theme.background, 0.6), strokeWidth: 6 },
        { kind: 'line', points: head, fill: mixColour(theme.ink, theme.background, 0.45) },
      ];
      if (s.flow !== undefined) {
        for (const lag of [0, 0.12, 0.24]) {
          const at = s.flow * 1.24 - lag;
          if (at < 0 || at > 1) continue;
          const [x, y] = pointAlong(all, at);
          children.push({ kind: 'ellipse', role: 'flow-token', cx: x, cy: y, rx: 11 - lag * 16, ry: 11 - lag * 16, fill: theme.accent });
        }
      }
      if (l.label) {
        const [x, y] = pointAlong(all, 0.46);
        const w = textWidth(l.label, 28, 600) + 44;
        children.push(
          rect(x - w / 2, y - 30, w, 60, 26, theme.background, { stroke: tones.amber.base, strokeWidth: 4 }),
          { kind: 'text', x, y: y + 10, lines: [l.label], fontSize: 28, fontWeight: 600, align: 'middle', fill: theme.ink },
        );
      }
      return { kind: 'group', id: linkId(l), children };
    };

    return {
      kind: 'group',
      children: [
        ...(params.title ? [{ kind: 'group', id: 'title', children: [{ kind: 'text', x: area.x + area.width / 2, y: area.y + 96, lines: [params.title], fontSize: 56, fontWeight: 600, align: 'middle', fill: theme.ink }] } as DisplayNode] : []),
        ...params.links.map(drawLink),
        ...params.items.map(drawItem),
      ],
    };
  },
});
