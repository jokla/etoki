/** What all layouts of a chart share: its data and how it changes, its Elements, the key and the limits. */
import { mixColour, textWidth, type Box, type DisplayNode } from '../display/list.ts';
import { readable } from '../styles/colour.ts';
import { toneOf } from '../styles/look.ts';
import { amounts, changing, chartData, type ChartData, type ChartParams } from './chart-data.ts';
import type { Scale } from './chart-scale.ts';
import type { DrawContext } from './component.ts';
import { Attempt, LEADING } from './fitting.ts';
import { formatNumber, numberFormat, type NumberFormat } from './numbers.ts';
import { changeAt, everyVersion, type Change } from './versions.ts';

/** The most room between a limit's line and its name: enough to lead from one to the other. */
const LEAD = 22;

export abstract class Chart extends Attempt<ChartParams> {
  protected readonly data: ChartData;
  protected readonly format: NumberFormat;
  protected readonly changes: ReadonlyMap<string, Change>;
  protected readonly first: string | undefined;
  /** Whether any value can leave a trace, for which there is room from the start. */
  protected readonly traced: boolean;
  /** What the title leaves of the area. */
  protected readonly inside: Box;
  /** What belongs to an Element: its shapes, in a group of their own so that no text is taken for the label of one, then its texts. */
  protected readonly elements = new Map<string, { shapes: DisplayNode[]; texts: DisplayNode[] }>();

  constructor(context: DrawContext<ChartParams>, k: number) {
    super(context, k);
    this.data = chartData(context.params, context.model);
    const values = changing(this.data);
    this.changes = new Map(values.map((one) => [one.id, settledFrom(changeAt(context, one))]));
    this.first = values.find(({ versions }) => versions.length > 0)?.versions[0];
    this.traced = this.first !== undefined && this.data.trace !== false;
    this.format = numberFormat(this.numbers(), this.data);
    this.inside = this.title(this.data.title);
  }

  /** Every number a value can be. */
  protected numbers = (): number[] => amounts(this.data).flatMap(({ value }) => everyVersion(value));

  /** A size of text as it is seen, whatever the Style's font does to it. */
  protected size = (size: number, weight: 400 | 600): number => (size * this.k) / Math.min(1, weight === 600 ? this.kit.look.headingSize : this.kit.look.size);

  /** How far letters of weight 600 reach above and below the line they stand on. */
  protected reach(size: number, text = formatNumber(1000, this.format)): { up: number; down: number } {
    const seen = size * this.kit.look.headingSize;
    return { up: seen * 0.74, down: seen * (/[gjpqy,;()|_$]/.test(text) ? 0.2 : 0.04) };
  }

  /** How wide a number gets at a size of 1, in the Style's font and in the plain one of an editable Snapshot, which does not carry the Style. */
  protected widest = (text: string): number => Math.max(this.kit.width(text, 1, 600), textWidth(text, 1, 600));

  protected lit(id: string): number {
    const { highlight, pulse } = this.context.state(id);
    return Math.max(highlight, pulse);
  }

  /** The colour of an Element's words, which show that it is highlighted even where it has nothing else to show. */
  protected ink(id: string, usual = this.kit.look.ink): string {
    const { look } = this.kit;
    return mixColour(usual, readable(look.accent, look.paper, 4.5), this.lit(id));
  }

  protected parts(id: string): { shapes: DisplayNode[]; texts: DisplayNode[] } {
    let parts = this.elements.get(id);
    if (parts === undefined) this.elements.set(id, (parts = { shapes: [], texts: [] }));
    return parts;
  }

  /** Draws what was put into the Elements so far. */
  protected flush(): void {
    for (const [id, { shapes, texts }] of this.elements) this.nodes.push({ kind: 'group', id, children: [...(shapes.length > 0 ? [{ kind: 'group' as const, children: shapes }] : []), ...texts] });
    this.elements.clear();
  }

  /** The names of the series, each beside its colour, in as many rows as they need. Gives what is left below. */
  protected key(inside: Box, series: readonly { id: string; label: string; tone: number }[]): Box {
    const { k, kit } = this;
    const [size, swatch, gap] = [this.size(44, 400), 36 * k, 60 * k];
    let [x, y] = [inside.x, inside.y];
    for (const { id, label, tone } of series) {
      const wide = swatch + 16 * k + kit.width(label, size);
      if (wide > inside.width) this.fits = false;
      if (x > inside.x && x + wide > inside.x + inside.width) [x, y] = [inside.x, y + 62 * k];
      const { shapes, texts } = this.parts(id);
      shapes.push({ kind: 'rect', role: 'key', x, y, width: swatch, height: swatch, radius: 8 * k, fill: toneOf(kit.look, tone) });
      texts.push(...this.text(x + swatch + 16 * k, y + swatch / 2 + size * kit.look.size * 0.36, [label], size, 400, { fill: this.ink(id) }));
      x += wide + gap;
    }
    const used = y + swatch + 44 * k - inside.y;
    return { ...inside, y: inside.y + used, height: inside.height - used };
  }

  // Limits, which any layout with a scale that runs upwards can draw.

  /** Room on the right for the names of the limits; gives what is left for the plot. */
  protected besideLimits(inside: Box): { plot: Box; names: { lines: string[]; value: string; height: number }[] } {
    const { k, kit, data: { limits = [], decimals } } = this;
    if (limits.length === 0) return { plot: inside, names: [] };
    const [name, number] = [this.size(42, 400), this.size(48, 600)];
    const most = Math.max(inside.width * 0.24, 200 * k);
    const names = limits.map((limit) => {
      const lines = this.lines(limit.label, most, name, 400);
      return { lines, value: formatNumber(limit.value, { ...numberFormat([limit.value], this.data), ...(decimals === undefined ? {} : { decimals }) }), height: lines.length * name * LEADING + number * Math.max(1, kit.look.headingSize) * 0.9 };
    });
    const wide = Math.max(...names.flatMap(({ lines, value }) => [...lines.map((line) => kit.width(line, name)), kit.width(value, number, 600)]));
    if (wide > most) this.fits = false;
    return { plot: { ...inside, width: inside.width - wide - (LEAD + 34) * k }, names };
  }

  /** The limits across the plot, each named at its end; names that would touch move apart, and their lines lead to them. */
  protected drawLimits(plot: Box, scale: Scale, names: readonly { lines: string[]; value: string; height: number }[]): void {
    const { k, kit, data: { limits = [] } } = this;
    const [name, number] = [this.size(42, 400), this.size(48, 600)];
    const levels = limits.map(({ value }) => plot.y + plot.height * (1 - scale.at(value)));
    const middles = apart(levels.map((at, i) => ({ at, height: names[i]!.height })), 24 * k, this.context.area.y + 20 * k, plot.y + plot.height + 40 * k);
    if (middles === undefined) this.fits = false;
    const right = plot.x + plot.width;
    limits.forEach(({ id }, i) => {
      const lit = this.lit(id);
      const [y, middle] = [levels[i]!, middles?.[i] ?? levels[i]!];
      const { lines, value, height } = names[i]!;
      const x = right + (LEAD + 34) * k;
      const top = middle - height / 2;
      const { shapes, texts } = this.parts(id);
      const end: [number, number][] = Math.abs(middle - y) < 1 ? [[x - 14 * k, y]] : [[right + 8 * k, y], [x - 14 * k, middle]];
      shapes.push({ kind: 'line', role: 'limit', points: [[plot.x, y], ...end], stroke: this.ink(id), strokeWidth: (4 + 3 * lit) * k });
      texts.push(
        ...this.text(x, top + name * kit.look.size * 0.8, lines, name, 400, { fill: this.ink(id, kit.quiet) }),
        ...this.text(x, top + height - number * kit.look.headingSize * 0.12, [value], number, 600, { fill: this.ink(id) }),
      );
    });
  }
}

/** A change that has ended starts, as far as anything is laid out by it, where it ended. */
const settledFrom = (change: Change): Change => (change.progress >= 1 ? { ...change, from: change.to } : change);

/** Moves things as little as it takes for them not to touch, between `top` and `bottom`; undefined where they have no room. */
function apart(things: readonly { at: number; height: number }[], gap: number, top: number, bottom: number): number[] | undefined {
  const order = things.map((thing, i) => ({ ...thing, i })).sort((a, b) => a.at - b.at || a.i - b.i);
  if (order.reduce((sum, { height }) => sum + height, 0) + gap * (order.length - 1) > bottom - top) return undefined;
  const placed: number[] = [];
  let free = top;
  for (const { at, height, i } of order) free = (placed[i] = Math.max(at, free + height / 2)) + height / 2 + gap;
  free = bottom;
  for (const { height, i } of order.toReversed()) free = (placed[i] = Math.min(placed[i]!, free - height / 2)) - height / 2 - gap;
  return placed;
}
