import { ACTION_PRESETS, defineComponent, sinceAppeared, z, type DisplayNode } from 'etoki';

const Params = z.object({ line: z.string().min(1).default('Always on the way').describe('What is written under the name') }).strict();

/** When each piece lands, in seconds: on the notes of sounds/signature.wav (make-sounds.mjs). */
const LANDS = [0.06, 0.18, 0.36, 0.66];
const COLOURS = ['#f2a516', '#f0603f', '#0f9d8a'];
/** How long a piece falls. Each is on its way before its note, except the first, which the note begins. */
const FALL = 0.18;

const between = (x: number) => Math.min(1, Math.max(0, x));
/** How high above its place a piece is, so many seconds after it landed: it falls faster and faster, and bounces once. */
const height = (after: number) => (after < 0 ? 1 - between(1 + after / FALL) ** 2 : after < 0.16 ? 0.12 * Math.sin((after / 0.16) * Math.PI) : 0);

/** Three parcels that stack up, one on each note, and the name on the last one. */
export const logo = defineComponent<z.infer<typeof Params>>({
  type: 'logo',
  params: Params,
  actions: ACTION_PRESETS.instance,
  // As long as the signature, so that a Presentation does not go on before it has been heard.
  cueLength: ({ action }) => (action === 'appear' ? 3 : undefined),
  draw(context) {
    const { area, params, theme } = context;
    const since = sinceAppeared(context);
    const unit = Math.min(area.width / 1920, area.height / 918);
    const [cx, top] = [area.x + area.width / 2, area.y + area.height * 0.2];
    const side = 150 * unit;
    const places = [[-side * 0.53, side * 1.06], [side * 0.53, side * 1.06], [0, 0]] as const;
    const parcels = places.flatMap(([x, y], i): DisplayNode[] => {
      const after = since - LANDS[i]!;
      if (after <= -FALL) return [];
      const at = { x: cx + x - side / 2, y: top + y - height(after) * 130 * unit };
      const box = { kind: 'rect', plain: true, width: side, radius: 16 * unit } as const;
      return [{ kind: 'group', opacity: between((after + FALL) / 0.08), children: [
        { ...box, ...at, height: side, fill: COLOURS[i]! },
        { ...box, x: at.x + side * 0.4, y: at.y, width: side * 0.2, height: side * 0.42, radius: 0, fill: '#ffffff', opacity: 0.85 },
      ] }];
    });
    const named = between((since - LANDS[3]!) / 0.35);
    const size = 150 * unit;
    const words: DisplayNode[] = named === 0 ? [] : [
      { kind: 'text', x: cx, y: top + side * 2.06 + size * 1.2 + (1 - named) * 24 * unit, lines: ['Acme'], fontSize: size, fontWeight: 600, align: 'middle', fill: theme.ink, opacity: named },
      { kind: 'text', x: cx, y: top + side * 2.06 + size * 1.75, lines: [params.line], fontSize: 44 * unit, align: 'middle', fill: theme.ink, opacity: between((since - LANDS[3]! - 0.35) / 0.5) },
    ];
    return { kind: 'group', id: context.id, children: [...parcels, ...words] };
  },
});
