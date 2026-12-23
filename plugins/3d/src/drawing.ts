/**
 * How an Assembly is drawn in a Style: numbers and colours for one shader (src/draw/styled.ts).
 * A Style that Etoki ships has its own here; a style file may change them in its `3d` block.
 */
import { hex, lch, lit, toneOf, z, type DrawContext, type Look, type StyleName } from 'etoki';
import type { PreparedAssembly } from './model.ts';

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'expected a hex colour such as "#2457d6"');
const share = z.number().min(0, 'expected 0 to 1').max(1, 'expected 0 to 1');
const size = z.number().min(0, 'expected 0 or more').max(40, 'expected at most 40');

/** Widths and distances are in pixels of a frame 1080 high. */
const DrawingSchema = z
  .object({
    light: z.tuple([z.number(), z.number().positive('expected more than 0: the light comes from above'), z.number()]).describe('Where the light comes from: right, up, towards the viewer'),
    contrast: z.number().min(0).max(3).describe('How far light and shade are apart'),
    steps: z.number().int().min(0).max(8).describe('How many levels of light there are, as with cut paper; 0 for all of them'),
    range: z.tuple([z.number().min(-1).max(1), z.number().min(-1).max(1)]).describe('How much lighter a tone gets in light, and darker in shade'),
    material: share.describe("How much of a Part's own lightness is left, so that black plastic stays darker than steel"),
    fill: share.describe('How much of a Part its tone fills; the rest is paper'),
    line: z.tuple([size, size]).describe('How wide lines are around Parts, and along their edges'),
    ink: colour.describe('The colour of lines'),
    lineTone: share.describe("How much of the Part's tone is in its lines"),
    wobble: size.describe('How far a hand strays from the line'),
    twice: share.describe('How strongly every line is drawn a second time'),
    hatch: share.describe('Pencil strokes in place of flat colour'),
    dots: share.describe('Printed dots in the shade'),
    dotInk: colour,
    wash: share.describe('Colour that pools like watercolour'),
    glass: share.describe('Coloured glass that gives off light'),
    grain: share,
    drop: size.describe('How far the shadow of one sheet reaches onto the one below'),
    hidden: share.describe('Edges that are out of sight, dashed'),
    offset: z.tuple([z.number().min(-40).max(40), z.number().min(-40).max(40)]).describe('How far colour is printed out of place'),
    floor: z
      .object({
        colour,
        share: share.describe('How dark; 0 for no shadow'),
        /** How blurred the edges of shadows are. */
        soft: size,
        hard: z.boolean(),
        plain: z.boolean().describe("Without the Style's hatching or dots"),
      })
      .partial()
      .strict()
      .describe('The shadow on the floor'),
    arrive: z.number().min(0).max(4).describe('Seconds it takes to be drawn; 0 when it just fades in'),
  })
  .partial()
  .strict();

export type DrawingBlock = z.infer<typeof DrawingSchema>;
export { DrawingSchema };
export interface Drawing extends Required<Omit<DrawingBlock, 'floor'>> {
  floor: Required<NonNullable<DrawingBlock['floor']>>;
}

/** What makes each Style itself. */
const DRAWINGS: Record<StyleName, DrawingBlock> = {
  plain: { range: [0.2, -0.1], contrast: 1.1, material: 0.3, line: [0, 1.1], lineTone: 0.7, floor: { share: 0.12, soft: 5 } },
  sketch: { fill: 0.12, hatch: 0.85, line: [4.2, 2.4], wobble: 6, twice: 0.5, material: 0.3, floor: { share: 0 }, arrive: 1.5 },
  diorama: { steps: 3, range: [0.1, -0.22], material: 0.3, contrast: 1.05, line: [4.5, 3], lineTone: 0.3, floor: { colour: '#5b5890', share: 0.24, soft: 1.6, hard: true } },
  overprint: { range: [0, 0], dots: 1, line: [3.4, 1.8], offset: [5, -6], material: 0.3, floor: { colour: '#77738a', share: 0.17, soft: 4, plain: true } },
  aurora: { glass: 1, range: [0.16, -0.3], material: 0.2, line: [1.6, 1.1], ink: '#ffffff', lineTone: 0.45, floor: { colour: '#000008', share: 0.4, soft: 4 } },
  papercut: { steps: 4, range: [0.13, -0.2], drop: 20, material: 0.4, line: [9, 3.4], ink: '#fffdf8', floor: { colour: '#7a4b3a', share: 0.26, soft: 1 } },
  transit: { steps: 2, range: [0.42, 0], contrast: 1.5, material: 0.5, line: [8, 3], floor: { share: 0.1, soft: 1.6, hard: true } },
  watercolour: { wash: 1, range: [0.05, -0.14], line: [3, 1.8], wobble: 4.5, material: 0.35, floor: { colour: '#6d7fa6', share: 0.26, soft: 5 }, arrive: 1.3 },
  blueprint: { fill: 0.1, range: [0.1, -0.1], line: [2.6, 1.6], lineTone: 0.75, hidden: 0.4, material: 0.1, floor: { colour: '#062548', share: 0.3 }, arrive: 1.2 },
};

export function drawingOf(look: Look): Drawing {
  const shipped = DRAWINGS[look.base];
  const own = (look.plugins?.['3d'] ?? {}) as DrawingBlock;
  return {
    light: [-0.55, 0.85, 0.7],
    contrast: 1,
    steps: 0,
    range: [0.12, -0.2],
    material: 0.35,
    fill: 1,
    line: [0, 0],
    ink: look.ink,
    lineTone: 0,
    wobble: 0,
    twice: 0,
    hatch: 0,
    dots: 0,
    dotInk: look.inks?.[1] ?? look.ink,
    wash: 0,
    glass: 0,
    grain: 0,
    drop: 0,
    hidden: 0,
    offset: [0, 0],
    arrive: 0,
    ...shipped,
    ...own,
    floor: { colour: look.ink, share: 0.3, soft: 1.2, hard: false, plain: false, ...shipped.floor, ...own.floor },
  };
}

/** The colour of a Part that is not talked about: between paper and ink, so that the others stand out. */
function neutral({ paper, ink }: Look): string {
  const [p, i] = [lch(paper), lch(ink)];
  return hex({ l: p.l + (i.l - p.l) * (p.l > i.l ? 0.26 : 0.36), c: Math.min(0.045, p.c + i.c * 0.35), h: i.h });
}

/** What the painter has to know to draw an Assembly in the project's Style. */
export interface Styling {
  drawing: Drawing;
  paper: string;
  /** By Part id: its colour in light, as it is, and in shade. */
  colours: Record<string, [string, string, string]>;
  /** Seconds since it appeared, for Styles that draw it before one's eyes. It stops there, so that a picture which does not change is not drawn again. */
  since: number;
}

/** Undefined where the Assembly keeps its original look: the project has no Style, or it or the Model says so. */
export function stylingOf(context: DrawContext<unknown>): Styling | undefined {
  const { style, model } = context;
  const { parts, look: wanted } = model as PreparedAssembly;
  if (style === undefined || (wanted ?? style.products) === 'original') return undefined;
  const { look } = style;
  const drawing = drawingOf(look);
  // As everywhere in a Style: when nothing is given a tone, everything gets one in turn.
  const given = parts.some(({ tone }) => tone !== undefined);
  const colours = parts.map(({ name, tone }, i): [string, [string, string, string]] => {
    const own = given && tone === undefined ? neutral(look) : toneOf(look, tone ?? i + 1);
    return [name, [lit(own, drawing.range[0]), own, lit(own, drawing.range[1])]];
  });
  return { drawing, paper: look.paper, colours: Object.fromEntries(colours), since: Math.min(drawing.arrive, context.since?.() ?? Infinity) };
}
