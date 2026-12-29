import { z } from 'zod';
import { mixColour, type Box, type DisplayNode, type Text } from '../display/list.ts';
import { Id } from '../script/schema.ts';
import { ACTION_PRESETS, type CoreAction } from '../stage/state.ts';
import { TONES, toneOf } from '../styles/look.ts';
import { smooth } from '../styles/shapes.ts';
import { kitOf, type Kit } from '../styles/style.ts';
import { defineComponent, sinceAppeared, type DrawContext, type ElementDecl } from './component.ts';
import { formatNumber, numberFormat, widestNumber } from './numbers.ts';
import { changeAt, changeFindings, changeLength, changeProblem, everyVersion, numberAt, versionedProblem, versionNameProblems, versionNames, type Change, type Changing } from './versions.ts';

export const INFOGRAPHIC_LAYOUTS = ['steps', 'cards', 'list', 'figures', 'compare', 'switches'] as const;
type LayoutName = (typeof INFOGRAPHIC_LAYOUTS)[number];
/** The most items each layout keeps readable. */
const MOST: Record<LayoutName, number> = { steps: 6, cards: 9, list: 6, figures: 5, compare: 10, switches: 6 };

const NO_VALUE = 'write a number, one for each Version such as { before: 2.08, after: 1.32 }, or a text';

const ItemSchema = z
  .object({
    id: Id,
    /** A few words. */
    label: z.string().min(1),
    /** One short sentence. */
    text: z.string().min(1).optional(),
    /** For `figures`: a number, which can count; one for each Version, such as `{ before: 2.08, after: 1.32 }`; or a text that stands still, such as "23 ms". */
    value: z.union([z.string().min(1), z.number(), z.record(Id, z.number())], { error: ({ input }) => versionedProblem(input, NO_VALUE) }).optional(),
    /** Written before and after a number, exactly as given: "$", "%" or " ms". */
    prefix: z.string().min(1).optional(),
    suffix: z.string().min(1).optional(),
    /** Digits after the point of a number; by default as many as its most precise Version has. */
    decimals: z.number().int().min(0).max(6).optional(),
    /** What it is, by the name of an icon: `camera`, one of the project's own, or `tabler:<name>`. */
    icon: z.string().min(1).optional(),
    /** Its colour by number, 1 to 5, which the Style decides; in turn by default. */
    tone: z.number().int().min(1).max(TONES).optional(),
    /** For `switches`: whether it is on at the start; off by default. Its Versions are `on` and `off`. */
    on: z.boolean().optional(),
    /** For `compare`: the side it is on. */
    side: z.enum(['left', 'right']).optional(),
  })
  .strict();

const Params = z
  .object({
    /** `steps` in a row, joined; `cards` in a grid; a `list`, one under the other; `figures`, large numbers; `compare`, two sides; `switches`, what is on or off. */
    layout: z.enum(INFOGRAPHIC_LAYOUTS),
    title: z.string().min(1).optional(),
    /** For `compare`: what each side is called. */
    left: z.string().min(1).optional(),
    right: z.string().min(1).optional(),
    /** For `figures`: false leaves out where a figure started ("from 2.08") once it is in another Version. */
    trace: z.boolean().optional(),
    items: z.array(ItemSchema).min(1, 'an infographic needs at least one item'),
  })
  .strict()
  .superRefine(({ layout, left, right, trace, items }, ctx) => {
    const wrong = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const ids = new Set<string>();
    items.forEach(({ id, value, side, on, ...item }, i) => {
      if (ids.has(id)) wrong(['items', i, 'id'], `item id "${id}" is used twice`);
      ids.add(id);
      if (layout === 'figures' && value === undefined) wrong(['items', i, 'value'], `"${id}" has no value; in "figures" every item is a number, such as value: "23 ms"`);
      if (layout !== 'figures' && value !== undefined) wrong(['items', i, 'value'], `only the layout "figures" shows values; put it in the label or text of "${id}"`);
      if (layout !== 'switches' && on !== undefined) wrong(['items', i, 'on'], 'only the layout "switches" has items that are on or off');
      for (const field of ['prefix', 'suffix', 'decimals'] as const) {
        if (item[field] === undefined || (layout === 'figures' && value === undefined)) continue;
        if (layout !== 'figures') wrong(['items', i, field], 'only the layout "figures" shows values');
        else if (typeof value === 'string') wrong(['items', i, field], `"${id}" has a text for its value, which is shown as it is; write the value as a number, or all of it in the text`);
      }
      if (layout === 'compare' && side === undefined) wrong(['items', i, 'side'], `in "compare" every item is on a side; give "${id}" side: left or side: right`);
      if (layout !== 'compare' && side !== undefined) wrong(['items', i, 'side'], 'only the layout "compare" has sides');
    });
    if (layout === 'figures') for (const { index, problem } of versionNameProblems(items.map(({ id, value }) => ({ id, value })))) wrong(['items', index, 'value'], problem);
    if (layout !== 'figures' && trace !== undefined) wrong(['trace'], 'only the layout "figures" shows where a value started');
    if (items.length > MOST[layout]) wrong(['items'], `${items.length} items are too many to read in "${layout}" (at most ${MOST[layout]}); show fewer, or split them over two infographics`);
    if (layout === 'compare') for (const side of ['left', 'right'] as const) if (!items.some((item) => item.side === side)) wrong(['items'], `nothing is on the ${side} side`);
    if (layout !== 'compare' && (left !== undefined || right !== undefined)) wrong([left !== undefined ? 'left' : 'right'], 'only the layout "compare" has sides');
  });

type InfographicParams = z.infer<typeof Params>;
type Item = InfographicParams['items'][number] & { tone: number };

export const INFOGRAPHIC_ACTIONS = {
  instance: [...ACTION_PRESETS.instance, 'show', 'reveal'],
  item: ACTION_PRESETS.part,
  figure: [...ACTION_PRESETS.part, 'show', 'reveal'],
  switch: [...ACTION_PRESETS.part, 'show'],
} as const satisfies Record<string, readonly CoreAction[]>;

/** The items whose value Cues change. */
function changing({ layout, items }: InfographicParams): Changing[] {
  if (layout === 'switches') return items.map(({ id, on }) => ({ id, versions: on === true ? ['on', 'off'] : ['off', 'on'], grows: false }));
  if (layout !== 'figures') return [];
  const versions = versionNames(items.map(({ value }) => value));
  return items.map(({ id, value }) => ({ id, versions: typeof value === 'object' ? versions : [], grows: typeof value !== 'string' }));
}

/** What to do instead where a Cue finds nothing to change. */
const INSTEAD = {
  show: 'write the value of a figure as a number for each, e.g. value: { before: 2.08, after: 1.32 }',
  reveal: 'write the value of a figure as a number, with "prefix" and "suffix", to let it count, or use "appear"',
};

/** Sizes on a stage of 1920 by 918, which other areas scale. */
const STAGE = { width: 1920, height: 918 };
const MARGIN = 80;
const TITLE = 92;
const LEADING = 1.14;
/** Space between items: joined steps, and all others. */
const GAP = { joined: 24, apart: 40 };

/** Text of an item, broken into lines. */
interface Words {
  label: string[];
  text: string[];
}

/** The figure of an item, and where it started. */
interface Figure {
  written: string;
  /** Its width at a size of 1, with room for all that it counts through. */
  width: number;
  trace?: { written: string; opacity: number };
}

/** One attempt to lay out at a scale; what does not fit is tried again smaller. */
class Layout {
  readonly nodes: DisplayNode[] = [];
  fits = true;
  /** The size of the smallest text. */
  smallest = Infinity;
  private readonly kit: Kit;
  private readonly panels: boolean;
  private readonly items: Item[];

  constructor(
    private readonly context: DrawContext<InfographicParams>,
    private readonly k: number,
  ) {
    this.kit = kitOf(context);
    this.panels = this.kit.material.panels === true;
    this.items = context.params.items.map((item, i) => ({ ...item, tone: item.tone ?? (i % TONES) + 1 }));
    const inside = this.title();
    const { layout } = context.params;
    if (layout === 'steps') this.steps(inside);
    else if (layout === 'figures') this.figures(inside);
    else if (layout === 'compare') this.compare(inside);
    else if (layout === 'switches') this.switches(inside);
    else this.cards(inside, layout === 'list');
  }

  private text(x: number, y: number, lines: string[], fontSize: number, weight: 400 | 600, more: Partial<Text> = {}): Text[] {
    if (lines.length === 0) return [];
    this.smallest = Math.min(this.smallest, fontSize);
    const room = Math.max(...lines.map((line) => this.kit.width(line, fontSize, weight)));
    return [{ kind: 'text', x, y, lines, fontSize, lineHeight: fontSize * LEADING, fontWeight: weight, fill: this.kit.look.ink, room, ...more }];
  }

  private words(item: Item, room: number, label: number, text: number): Words {
    // A word wider than its room cannot be broken, so it has to be smaller.
    const lines = { label: this.kit.wrap(item.label, room, label, 600), text: item.text === undefined ? [] : this.kit.wrap(item.text, room, text) };
    if ([...lines.label.map((line) => this.kit.width(line, label, 600)), ...lines.text.map((line) => this.kit.width(line, text))].some((width) => width > room)) this.fits = false;
    return lines;
  }

  /** The title, and what is left for the items. */
  private title(): Box {
    const { k, context: { area, params } } = this;
    const [margin, bottom] = [MARGIN * k, area.y + area.height - 44 * k];
    let top = area.y + 60 * k;
    if (params.title !== undefined) {
      const room = area.width - 2 * margin;
      const size = TITLE * k * Math.min(1, room / this.kit.width(params.title, TITLE * k, 600));
      this.nodes.push(...this.text(area.x + margin, top + TITLE * k * 0.74, [params.title], size, 600, { title: sinceAppeared(this.context) }));
      top += TITLE * k * 0.74 + 56 * k;
    }
    return { x: area.x + margin, y: top, width: area.width - 2 * margin, height: bottom - top };
  }

  /** Where an item is between its Versions, and which it started in. */
  private change(id: string): { change: Change; first: string | undefined } {
    const item = changing(this.context.params).find((c) => c.id === id)!;
    return { change: changeAt(this.context, item), first: item.versions[0] };
  }

  /** An item's group: its box, in Styles where items stand on one, then what `draw` puts in it. */
  private item(item: Item, cell: Box, panel: boolean, draw: (emblem: (cx: number, cy: number, size: number) => DisplayNode[], lit: number) => DisplayNode[]): void {
    const { highlight, pulse } = this.context.state(item.id);
    const lit = Math.max(highlight, pulse);
    const since = sinceAppeared(this.context, item.id);
    const emblem = (cx: number, cy: number, size: number): DisplayNode[] => {
      if (item.icon === undefined) return [];
      if (size < 84 * this.k) this.fits = false;
      return [{ kind: 'emblem', cx, cy, size: Math.max(1, size), icon: item.icon, tone: item.tone, highlight: panel ? 0 : lit, since: panel ? since - 0.12 : since, ...(this.kit.material.network === true && this.context.params.layout === 'steps' ? { lines: 1 } : {}) }];
    };
    const slab: DisplayNode = { kind: 'rect', ...cell, radius: 26 * this.k, tone: item.tone, highlight: lit };
    // By itself, so that Excalidraw does not take all texts of a figure that counts for the one label of its box.
    const box: DisplayNode[] = !panel ? [] : typeof item.value === 'number' || typeof item.value === 'object' ? [{ kind: 'group', children: [slab] }] : [slab];
    this.nodes.push({ kind: 'group', id: item.id, children: [...box, ...draw(emblem, lit)] });
  }

  private steps(inside: Box): void {
    const { k, kit, items, panels, context } = this;
    const gap = (panels ? GAP.apart : GAP.joined) * k;
    const width = (inside.width - gap * (items.length - 1)) / items.length;
    const [label, text, pad] = [60 * k, 38 * k, (panels ? 40 : 0) * k];
    const room = width - 2 * Math.max(pad, 14 * k);
    const words = items.map((item) => this.words(item, room, label, text));
    const tall = Math.max(...words.map((w) => w.label.length)) * label * LEADING + Math.max(...words.map((w) => w.text.length)) * text * LEADING + 40 * k;
    const { reach, foot = 0, network } = kit.material;
    const size = Math.min(panels ? room * 0.9 : (width + gap - 96 * k) / (2 * Math.max(0.45, reach) + 0.02), inside.height - tall - 2 * pad, 400 * k);
    if (tall > inside.height) this.fits = false;
    const y = inside.y + (inside.height - tall - size) / 2;
    const centre = (i: number) => inside.x + i * (width + gap) + width / 2;
    // Joined by links, unless each stands on a box of its own.
    if (!panels) {
      items.slice(1).forEach((item, i) => {
        const off = network === true ? 0 : reach * size + 10 * k;
        const at = y + size / 2 + foot * size;
        const { opacity } = context.state(item.id);
        this.nodes.push({ kind: 'link', role: 'step', opacity, stops: [[centre(i) + off, at], [centre(i + 1) - off, at]], tones: [items[i]!.tone, item.tone], drawn: smooth(sinceAppeared(context, item.id) / 0.4), strokeWidth: 7 * k, routes: [{ slot: 0, tone: items[0]!.tone }], slots: 1 });
      });
    }
    items.forEach((item, i) => {
      const [cx, { label: lines, text: body }] = [centre(i), words[i]!];
      this.item(item, { x: cx - width / 2, y: inside.y, width, height: inside.height }, panels, (emblem) => [
        ...emblem(cx, y + size / 2, size),
        ...this.text(cx, y + size + 40 * k + label * 0.76, lines, label, 600, { align: 'middle' }),
        ...this.text(cx, y + size + 40 * k + lines.length * label * LEADING + text * 0.86, body, text, 400, { align: 'middle', ...this.quiet(panels) }),
      ]);
    });
  }

  private figure({ id, value, ...given }: Item): Figure {
    const { kit, context } = this;
    const width = (text: string) => kit.width(text, 1, 600);
    if (typeof value === 'string') return { written: value, width: width(value) };
    const numbers = everyVersion<number>(value!);
    const format = numberFormat(numbers, given);
    const { change, first } = this.change(id);
    return {
      written: formatNumber(numberAt(value!, change), format),
      // It may grow from zero.
      width: widestNumber([0, ...numbers], format, width),
      ...(typeof value === 'object' && context.params.trace !== false ? { trace: { written: `from ${formatNumber(value[first!]!, format)}`, opacity: change.away } } : {}),
    };
  }

  private figures(inside: Box): void {
    const { k, kit, items, panels } = this;
    const gap = GAP.apart * k;
    const width = (inside.width - gap * (items.length - 1)) / items.length;
    const [label, text, pad] = [60 * k, 38 * k, (panels ? 40 : 0) * k];
    const room = width - 2 * pad;
    const words = items.map((item) => this.words(item, room, label, text));
    // All figures are of one size, or the longest would look the least. They keep apart where no box
    // is around them; and without a Style, the widths of letters are only estimates.
    const fill = !kit.styled || !panels ? 0.9 : 0.98;
    const figures = items.map((item) => this.figure(item));
    const figure = Math.min(230 * k, inside.height * 0.42, ...figures.map((f) => (fill * room) / f.width));
    // The line for where figures started is there from the start, so nothing moves when it is needed.
    const trace = figures.some((f) => f.trace !== undefined) ? (44 * k) / Math.min(1, kit.look.size) : 0;
    if (trace > 0) this.smallest = Math.min(this.smallest, trace);
    if (figures.some((f) => f.trace !== undefined && kit.width(f.trace.written, trace) > room)) this.fits = false;
    // Commas and currencies reach below a figure.
    const started = trace > 0 ? trace * 0.76 + figure * 0.2 * Math.max(1, kit.look.headingSize) + 8 * k : 0;
    const tall = figure * 0.76 + started + 34 * k + Math.max(...words.map((w) => w.label.length)) * label * LEADING + Math.max(...words.map((w) => w.text.length)) * text * LEADING;
    const pictured = items.some((item) => item.icon !== undefined);
    const size = pictured ? Math.min(width * 0.66, 360 * k, inside.height - 2 * Math.max(pad, 10 * k) - 40 * k - tall) : 0;
    const all = tall + (pictured ? size + 40 * k : 0);
    if (all > inside.height || figure < label) this.fits = false;
    const top = inside.y + (inside.height - all) / 2;
    items.forEach((item, i) => {
      const cell: Box = { x: inside.x + i * (width + gap), y: inside.y, width, height: inside.height };
      const x = cell.x + pad;
      const base = top + (pictured ? size + 40 * k : 0) + figure * 0.74;
      const under = base + started + 34 * k + label * 0.7;
      const { label: lines, text: body } = words[i]!;
      const { written, width: wide, trace: from } = figures[i]!;
      this.item(item, cell, panels, (emblem) => [
        ...emblem(x + size / 2, top + size / 2, size),
        ...this.text(x - figure * 0.04, base, [written], figure, 600, { tone: item.tone, role: 'figure', ...(typeof item.value === 'string' ? {} : { room: wide * figure, tabular: true }) }),
        ...(from === undefined || from.opacity === 0 ? [] : this.text(x, base + started, [from.written], trace, 400, { role: 'trace', opacity: from.opacity, ...this.quiet(panels) })),
        ...this.text(x, under, lines, label, 600),
        ...this.text(x, under + (lines.length - 1) * label * LEADING + text * 1.24, body, text, 400, this.quiet(panels)),
      ]);
    });
  }

  private cards(inside: Box, list: boolean): void {
    const { k, items, panels } = this;
    // Rows of two or three, the shorter row first: an uneven grid leads the eye, a leftover card looks like a mistake.
    const rows: number[] = list ? items.map(() => 1) : [];
    for (let left = list ? 0 : items.length; left > 0; ) {
      const take = left <= 3 ? left : left === 4 ? 2 : 3;
      rows.unshift(take);
      left -= take;
    }
    const gap = 36 * k;
    const height = (inside.height - gap * (rows.length - 1)) / rows.length;
    let next = 0;
    rows.forEach((count, row) => {
      const width = (inside.width - gap * (count - 1)) / count;
      for (let i = 0; i < count; i++) this.beside(items[next++]!, { x: inside.x + i * (width + gap), y: inside.y + row * (height + gap), width, height }, panels);
    });
  }

  /** One under the other, each with its switch before its words. */
  private switches(inside: Box): void {
    const { k, kit, items, panels } = this;
    const gap = (panels ? 28 : 36) * k;
    const height = Math.min((inside.height - gap * (items.length - 1)) / items.length, 200 * k);
    const pad = (panels ? 40 : 0) * k;
    // Switches mostly stand in a half of the stage, where smaller text would be hard to read.
    const [label, text] = [60 * k, (42 * k) / Math.min(1, kit.look.size)];
    const track = Math.min(height * 0.6, 100 * k);
    const size = items.some((item) => item.icon !== undefined) ? Math.min(height * 0.86, 160 * k) : 0;
    const left = inside.x + pad + track * 1.9 + 44 * k;
    // As in a list, a highlight goes around an emblem and must not touch the words.
    const x = left + (size > 0 ? size * 1.13 + 26 * k : 0);
    const top = inside.y + (inside.height - height * items.length - gap * (items.length - 1)) / 2;
    items.forEach((item, i) => {
      const cell: Box = { x: inside.x, y: top + i * (height + gap), width: inside.width, height };
      const middle = cell.y + height / 2;
      const { label: lines, text: body } = this.words(item, cell.x + cell.width - pad - x, label, text);
      const tall = lines.length * label * LEADING + (body.length > 0 ? body.length * text * LEADING + 8 * k : 0);
      if (tall > height - pad / 2) this.fits = false;
      // Letters sit high in their lines, which shows beside a switch.
      const y = middle - tall / 2 + label * 0.1;
      const on = numberAt({ off: 0, on: 1 }, this.change(item.id).change);
      this.item(item, cell, panels, (emblem, lit) => [
        // A highlight is on the box or the icon, and on the switch where there is neither.
        ...this.toggle(cell.x + pad, middle - track / 2, track, item.tone, on, panels || item.icon !== undefined ? 0 : lit),
        ...emblem(left + size / 2, middle, size),
        ...this.text(x, y + label * 0.8, lines, label, 600),
        ...this.text(x, y + lines.length * label * LEADING + 8 * k + text * 0.8, body, text, 400, this.quiet(panels)),
      ]);
    });
  }

  /** A switch, `on` from 0 to 1. Its knob is to the right when it is on, and light instead of dark: it can be read without its colour. */
  private toggle(x: number, y: number, height: number, tone: number, on: number, lit: number): DisplayNode[] {
    const { look } = this.kit;
    const width = height * 1.9;
    const r = height * 0.36;
    const cx = x + height / 2 + on * (width - height);
    const track = { kind: 'rect', x, y, width, height, radius: height / 2, highlight: lit, ...(lit > 0 ? { stroke: look.accent, strokeWidth: lit * height * 0.08 } : {}) } as const;
    return [
      { ...track, role: 'switch', fill: mixColour(look.ink, look.paper, 0.72) },
      ...(on > 0 ? [{ ...track, fill: toneOf(look, tone), opacity: on }] : []),
      { kind: 'ellipse', role: 'knob', cx, cy: y + height / 2, rx: r, ry: r, fill: mixColour(look.ink, look.paper, on) },
    ];
  }

  private compare(inside: Box): void {
    const { k, kit, items, panels, context } = this;
    const gap = 60 * k;
    const width = (inside.width - gap) / 2;
    const pad = (panels ? 64 : 0) * k;
    const heading = 72 * k;
    (['left', 'right'] as const).forEach((side, i) => {
      const own = items.filter((item) => item.side === side);
      const x = inside.x + i * (width + gap);
      if (panels) this.nodes.push({ kind: 'rect', x, y: inside.y, width, height: inside.height, radius: 34 * k, tone: own[0]!.tone });
      else if (i === 1) this.nodes.push({ kind: 'line', points: [[x - gap / 2, inside.y], [x - gap / 2, inside.y + inside.height]], stroke: kit.look.ink, strokeWidth: 2 * k, dash: [2 * k, 12 * k], opacity: 0.5 });
      const name = context.params[side] ?? side;
      const room = width - 2 * pad;
      this.nodes.push(...this.text(x + pad, inside.y + (panels ? 100 : 60) * k, [name], heading * Math.min(1, room / kit.width(name, heading, 600)), 600));
      const top = inside.y + (panels ? 136 : 100) * k;
      const height = (inside.y + inside.height - top - (panels ? 36 * k : 0)) / own.length;
      own.forEach((item, j) => this.beside(item, { x: x + pad, y: top + j * height, width: room, height }, false));
    });
  }

  /** An item with its words beside its emblem. */
  private beside(item: Item, cell: Box, panel: boolean): void {
    const { k } = this;
    const roomy = cell.width > 700 * k;
    const [label, text] = roomy ? [56 * k, 38 * k] : [52 * k, 35 * k];
    const pad = (panel ? 40 : 0) * k;
    const size = item.icon === undefined ? 0 : Math.min(cell.height * (panel ? 0.72 : 0.86), cell.width * (roomy ? 0.36 : 0.33), 290 * k);
    // What marks an item as highlighted goes around its emblem, and must not touch its words.
    const x = cell.x + pad + (size > 0 ? size * 1.13 + 26 * k : 0);
    const { label: lines, text: body } = this.words(item, cell.x + cell.width - pad - x, label, text);
    const tall = lines.length * label * LEADING + (body.length > 0 ? body.length * text * LEADING + 8 * k : 0);
    if (tall > cell.height - pad) this.fits = false;
    const y = cell.y + (cell.height - tall) / 2;
    this.item(item, cell, panel, (emblem) => [
      ...emblem(cell.x + pad + size / 2, cell.y + cell.height / 2, size),
      ...this.text(x, y + label * 0.8, lines, label, 600),
      ...this.text(x, y + lines.length * label * LEADING + 8 * k + text * 0.8, body, text, 400, this.quiet(panel)),
    ]);
  }

  /** On a box, all text is in ink. */
  private quiet = (panel: boolean): Partial<Text> => (panel ? {} : { fill: this.kit.quiet });
}

/** The scale at which an instance's items fit, by what decides it. */
const scales = new WeakMap<Kit, WeakMap<object, Map<string, number>>>();
/** Below this share of its usual size, text on a video is hard to read, however well it fits. */
const SMALLEST = 0.5;
/** On a frame 1080 high: what can be read at all, and with ease. */
const LEGIBLE = 24;
const READABLE = 28;

function layoutOf(context: DrawContext<InfographicParams>): Layout {
  const { area, params } = context;
  const kit = kitOf(context);
  let byParams = scales.get(kit);
  if (byParams === undefined) scales.set(kit, (byParams = new WeakMap()));
  let byArea = byParams.get(params);
  if (byArea === undefined) byParams.set(params, (byArea = new Map()));
  const key = [area.x, area.y, area.width, area.height].join(' ');
  const known = byArea.get(key);
  if (known !== undefined) return new Layout(context, known);
  const [w, h] = [area.width / STAGE.width, area.height / STAGE.height];
  const usual = Math.min(Math.sqrt(w * h), 2 * w, 2 * h);
  let scale = usual;
  let layout = new Layout(context, scale);
  while (!layout.fits && scale > usual * SMALLEST) layout = new Layout(context, (scale *= 0.95));
  byArea.set(key, scale);
  return layout;
}

/**
 * An infographic: a few things said with an icon, a label and a sentence each, or with a large
 * number. It lays itself out in its area and draws text smaller where there is much of it.
 * Figures count between their Versions and switches flip, on `show`. Elements: each item id.
 */
export const infographic = defineComponent<InfographicParams>({
  type: 'infographic',
  params: Params,
  actions: INFOGRAPHIC_ACTIONS.instance,
  elements: ({ params }): ElementDecl[] => params.items.map(({ id }) => ({ id, actions: INFOGRAPHIC_ACTIONS[params.layout === 'figures' ? 'figure' : params.layout === 'switches' ? 'switch' : 'item'] })),
  checkCue: ({ params, ...cue }) => changeProblem(cue, changing(params), INSTEAD),
  cueLength: changeLength,
  icons: ({ params }) => params.items.flatMap(({ icon }) => icon ?? []),
  check({ params, output, beats, at }) {
    const shown = beats[0];
    if (shown === undefined) return [];
    const changes = changeFindings({ beats, at }, changing(params));
    const ctx = at(shown.settled);
    const kit = kitOf(ctx);
    const { fits, smallest } = layoutOf(ctx);
    const fix = 'shorten the texts, show fewer items, or give it a larger "area"';
    const size = (smallest * Math.min(1, kit.look.size) * 1080) / Math.min(output.width, output.height);
    if (!fits || size < LEGIBLE) return [...changes, { problem: `what is in it does not fit its area even with small text; ${fix}` }];
    return size < READABLE ? [...changes, { advice: `its text is only ${Math.round(size)} pixels high on a frame of 1080, which is hard to read on a phone; ${fix}` }] : changes;
  },
  draw: (context) => ({ kind: 'group', children: layoutOf(context).nodes }),
});
