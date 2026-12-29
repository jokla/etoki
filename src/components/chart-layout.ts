/** Lays out a chart in its area: bars or a gauge, with limits across and a trace of where values started. */
import { mixColour, textWidth, type Box, type DisplayNode } from '../display/list.ts';
import { readable } from '../styles/colour.ts';
import { TONES, toneOf } from '../styles/look.ts';
import { lettersOn } from '../styles/style.ts';
import { amounts, changing, chartData, highest, valuesOf, type ChartData, type ChartParams } from './chart-data.ts';
import { scaleFromZero, type Scale } from './chart-scale.ts';
import type { DrawContext } from './component.ts';
import { Attempt, fitted, LEADING } from './fitting.ts';
import { formatNumber, numberFormat, widestNumber, type NumberFormat } from './numbers.ts';
import { changeAt, everyVersion, numberAt, type Change, type Versioned } from './versions.ts';

/** An amount drawn as a length: the part of a bar or of a gauge that one Element has. */
interface Piece {
  id: string;
  tone: number;
  value: Versioned<number>;
}

/** Where a piece lies on the scale, from `start` to `end`. */
interface Span {
  start: number;
  end: number;
}

/** What a number written at a bar has to keep clear of, by its height. */
interface Lines {
  /** The zero line. */
  base: number;
  limits: readonly number[];
}

/** The most room between a limit's line and its name: enough to lead from one to the other. */
const LEAD = 22;

/** The bars of a stack stand on each other, so where they started is beside them, not behind: this wide, as a share of them. */
const GHOST = 0.24;
/** How far inside a bar the outline of where it started is, where that was less. */
const INSET = 5;

class Chart extends Attempt<ChartParams> {
  private readonly data: ChartData;
  private readonly format: NumberFormat;
  private readonly changes: ReadonlyMap<string, Change>;
  private readonly first: string | undefined;
  /** Whether any value can leave a trace, for which there is room from the start. */
  private readonly traced: boolean;
  /** What belongs to an Element: its shapes, in a group of their own so that no text is taken for the label of one, then its texts. */
  private readonly elements = new Map<string, { shapes: DisplayNode[]; texts: DisplayNode[] }>();

  constructor(context: DrawContext<ChartParams>, k: number) {
    super(context, k);
    this.data = chartData(context.params, context.model);
    const values = changing(this.data);
    this.changes = new Map(values.map((one) => [one.id, settledFrom(changeAt(context, one))]));
    this.first = values.find(({ versions }) => versions.length > 0)?.versions[0];
    this.traced = this.first !== undefined && this.data.trace !== false;
    this.format = numberFormat(this.numbers(), this.data);
    const inside = this.title(this.data.title);
    if (this.data.layout === 'gauge') this.gauge(inside);
    else this.bars(inside);
  }

  // What all layouts share.

  /** Every number a value can be. */
  private numbers = (): number[] => amounts(this.data).flatMap(({ value }) => everyVersion(value));

  /** A size of text as it is seen, whatever the Style's font does to it. */
  private size = (size: number, weight: 400 | 600): number => (size * this.k) / Math.min(1, weight === 600 ? this.kit.look.headingSize : this.kit.look.size);

  /** How far letters of weight 600 reach above and below the line they stand on. */
  private reach(size: number, text = formatNumber(1000, this.format)): { up: number; down: number } {
    const seen = size * this.kit.look.headingSize;
    return { up: seen * 0.74, down: seen * (/[gjpqy,;()|_$]/.test(text) ? 0.2 : 0.04) };
  }

  /** How wide a number gets at a size of 1, in the Style's font and in the plain one of an editable Snapshot, which does not carry the Style. */
  private widest = (text: string): number => Math.max(this.kit.width(text, 1, 600), textWidth(text, 1, 600));

  private lit(id: string): number {
    const { highlight, pulse } = this.context.state(id);
    return Math.max(highlight, pulse);
  }

  /** The colour of an Element's words, which show that it is highlighted even where it has nothing else to show. */
  private ink(id: string, usual = this.kit.look.ink): string {
    const { look } = this.kit;
    return mixColour(usual, readable(look.accent, look.paper, 4.5), this.lit(id));
  }

  private parts(id: string): { shapes: DisplayNode[]; texts: DisplayNode[] } {
    let parts = this.elements.get(id);
    if (parts === undefined) this.elements.set(id, (parts = { shapes: [], texts: [] }));
    return parts;
  }

  /** Draws what was put into the Elements so far. */
  private flush(): void {
    for (const [id, { shapes, texts }] of this.elements) this.nodes.push({ kind: 'group', id, children: [...(shapes.length > 0 ? [{ kind: 'group' as const, children: shapes }] : []), ...texts] });
    this.elements.clear();
  }

  /**
   * How much of each piece counts where they stand on each other: one that is not there yet takes no
   * room. When all of them come together, as with the whole chart, all of them count.
   */
  private present(pieces: readonly { id: string }[]): number[] {
    const seen = pieces.map(({ id }) => this.context.state(id).opacity);
    const most = Math.max(...seen);
    return seen.map((opacity) => (most > 0 ? opacity / most : 1));
  }

  /** Pieces one after the other, each with what `amount` says. */
  private stack(pieces: readonly Piece[], amount: (piece: Piece) => number): Span[] {
    const shares = this.present(pieces);
    let at = 0;
    return pieces.map((piece, i) => ({ start: at, end: (at += amount(piece) * shares[i]!) }));
  }

  private now = ({ id, value }: Piece): number => numberAt(value, this.changes.get(id)!);
  /** What a value was, and will be again, where nothing moves: `side` of the change it is in. */
  private still = ({ id, value }: Piece, side: 'from' | 'to'): number => (typeof value === 'object' ? value[this.changes.get(id)![side]!]! : value);
  private atFirst = ({ value }: Piece): number => (typeof value === 'object' ? value[this.first!]! : value);

  /** How much of a trace a piece shows: nothing where it is as much as it was at first. */
  private away = (piece: Piece): number => (this.traced && typeof piece.value === 'object' && this.atFirst(piece) > 0 && (this.still(piece, 'to') !== this.atFirst(piece) || this.still(piece, 'from') !== this.atFirst(piece)) ? this.changes.get(piece.id)!.away : 0);

  /** The filled part of an Element. */
  private filled(id: string, box: Box, tone: number, role: string): DisplayNode {
    const { look } = this.kit;
    const lit = this.lit(id);
    return { kind: 'rect', role, ...box, radius: Math.min(12 * this.k, box.width / 4, box.height / 4), fill: toneOf(look, tone), highlight: lit, ...(lit > 0 ? { stroke: look.accent, strokeWidth: 6 * this.k * lit } : {}) };
  }

  /** The dashed outline of where an Element started. */
  private outline(box: Box, stroke: string, opacity: number): DisplayNode {
    const { k } = this;
    // Within the box, or it would be larger than the amount it stands for.
    const inset = Math.min(2 * k, box.width / 4, box.height / 4);
    return { kind: 'rect', role: 'trace', x: box.x + inset, y: box.y + inset, width: box.width - 2 * inset, height: box.height - 2 * inset, radius: 8 * k, fill: 'none', stroke, strokeWidth: 4 * k, dash: [14 * k, 10 * k], opacity };
  }

  /** The colour a piece is seen in, for what is written or drawn on it. */
  private onTone(tone: number): string {
    const { look, material } = this.kit;
    const colour = toneOf(look, tone);
    return lettersOn(look, material.ground?.(look, colour, false) ?? colour);
  }

  /** A piece with its trace in the same place: behind it where it was more, over it where it was less. */
  private inPlace(piece: Piece, now: Box, first: Box, role: string, less: boolean): DisplayNode[] {
    const away = this.away(piece);
    const bar = now.width > 0 && now.height > 0 ? [this.filled(piece.id, now, piece.tone, role)] : [{ ...this.filled(piece.id, now, piece.tone, role), opacity: 0 }];
    if (away === 0) return bar;
    if (less) return [this.outline(first, this.kit.quiet, away), ...bar];
    const inset = INSET * this.k;
    return [...bar, this.outline({ x: first.x + inset, y: first.y + inset, width: first.width - 2 * inset, height: first.height - 2 * inset }, this.onTone(piece.tone), away)];
  }

  /** The names of the series, each beside its colour, in as many rows as they need. Gives what is left below. */
  private key(inside: Box, series: readonly { id: string; label: string; tone: number }[]): Box {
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
  private besideLimits(inside: Box): { plot: Box; names: { lines: string[]; value: string; height: number }[] } {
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
  private drawLimits(plot: Box, scale: Scale, names: readonly { lines: string[]; value: string; height: number }[]): void {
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

  // Bars.

  private bars(inside: Box): void {
    const { k, kit, data } = this;
    const { items, series, stacked = false, limits = [] } = data;
    const named = (series ?? []).map((one, i) => ({ ...one, tone: one.tone ?? (i % TONES) + 1 }));
    const columns = items.map((item, i): Piece[] => valuesOf(data, item).map((one, j) => ({ ...one, tone: named[j]?.tone ?? item.tone ?? (i % TONES) + 1 })));
    const { plot: beside, names } = this.besideLimits(series === undefined ? inside : this.key(inside, named));

    // Across: a place for every item, with one bar in it or several.
    const place = beside.width / items.length;
    const count = stacked ? 1 : columns[0]!.length;
    const gap = 10 * k;
    const width = Math.min((place * (count > 1 ? 0.84 : 0.76) - (count - 1) * gap) / (stacked && this.traced ? 1 + 2 * GHOST : count), 230 * k);
    const group = count * width + (count - 1) * gap;

    // Down: the numbers above the highest bar, the bars, the names below.
    const [label, tall] = [this.size(42, 400), Math.max(...items.map((item) => highest(data, item)))];
    const scale = scaleFromZero([tall, ...limits.map(({ value }) => value)], data.max);
    const words = items.map((item) => this.lines(item.label, place - 24 * k, label, 400));
    const room = width - 2 * (stacked ? 8 : this.traced ? 19 : 6) * k;
    const fit = (numbers: readonly number[], most: number) => Math.min(this.size(most, 600), room / widestNumber(numbers, this.format, this.widest));
    const [value, total] = [fit([0, ...this.numbers()], stacked ? 46 : 60), fit([0, tall], 60)];
    if (Math.min(value, stacked ? total : value) < this.size(40, 600)) this.fits = false;
    // What a stack adds up to is above it, or under its name where limits could come between the two.
    const under = stacked && limits.length > 0;
    const above = stacked ? total : value;
    const head = under ? 20 * k : this.reach(above).up + this.reach(above).down + 26 * k;
    const wording = 22 * k + Math.max(...words.map((lines) => lines.length)) * label * LEADING;
    const foot = wording + (under ? this.reach(total).up + this.reach(total).down + 14 * k : 0);
    const plot: Box = { ...beside, y: beside.y + head, height: beside.height - head - foot };
    if (plot.height < 220 * k) this.fits = false;

    const base = plot.y + plot.height;
    const y = (at: number) => base - plot.height * scale.at(at);
    const lines: Lines = { base, limits: limits.map((limit) => y(limit.value)) };
    items.forEach((item, i) => {
      const middle = plot.x + (i + 0.5) * place;
      const left = middle - group / 2;
      const pieces = columns[i]!;
      if (stacked) this.stackedBar(pieces, { x: left, width }, y, lines, value, total, under ? base + wording + 6 * k + this.reach(total).up : undefined);
      else pieces.forEach((piece, j) => this.bar(piece, { x: left + j * (width + gap), width }, y, lines, value));
      const name = this.text(middle, base + 22 * k + label * kit.look.size * 0.76, words[i]!, label, 400, { align: 'middle', ...(series === undefined ? { fill: this.ink(item.id) } : {}) });
      if (series === undefined) this.parts(item.id).texts.push(...name);
      else this.nodes.push(...name);
    });
    this.flush();
    this.nodes.push({ kind: 'line', role: 'zero', points: [[plot.x, base], [plot.x + plot.width, base]], stroke: kit.look.ink, strokeWidth: 4 * k });
    this.drawLimits(plot, scale, names);
    this.flush();
  }

  /** One bar with its number, which is above it, or in it where a limit or the trace is in the way. */
  private bar(piece: Piece, { x, width }: { x: number; width: number }, y: (at: number) => number, lines: Lines, size: number): void {
    const { kit } = this;
    const [now, first] = [this.now(piece), this.atFirst(piece)];
    const box = (amount: number): Box => ({ x, y: y(amount), width, height: lines.base - y(amount) });
    const { from, to, progress, grown } = this.changes.get(piece.id)!;
    const settled = (side: 'from' | 'to', version: string | undefined) => {
      const amount = this.still(piece, side);
      const trace = this.traced && version !== this.first && first > 0 && first !== amount && typeof piece.value === 'object' ? [y(first) + (first < amount ? INSET * this.k : 0)] : [];
      return this.above(y(amount), lines.base, [...lines.limits, ...trace], size);
    };
    // It moves with the end of the bar, and from one place at it to another.
    const off = settled('from', from) + (settled('to', to) - settled('from', from)) * progress;
    const start = this.above(lines.base, lines.base, [], size);
    const baseline = y(now) + start + (off - start) * grown;
    const within = baseline - this.reach(size).up / 2 > y(now);
    const { shapes, texts } = this.parts(piece.id);
    shapes.push(...this.inPlace(piece, box(now), box(first), 'bar', now < first));
    texts.push(...this.text(x + width / 2, baseline, [formatNumber(now, this.format)], size, 600, { role: 'value', align: 'middle', tabular: true, fill: within ? this.onTone(piece.tone) : this.ink(piece.id) }));
  }

  /** How far below the end of a bar the baseline of its number is, clear of all `lines` drawn there. */
  private above(end: number, base: number, lines: readonly number[], size: number): number {
    const { up, down } = this.reach(size);
    const gap = 13 * this.k;
    const hit = (baseline: number) => lines.filter((line) => line > baseline - up - gap && line < baseline + down + gap);
    const wanted = end - gap - down;
    if (hit(wanted).length === 0) return wanted - end;
    // In the bar, below whatever crosses it there.
    let within = end + gap + up;
    for (let on = hit(within); on.length > 0; on = hit(within)) within = Math.max(...on) + gap + up + 0.01;
    if (within + down + gap <= base) return within - end;
    let over = wanted;
    for (let on = hit(over); on.length > 0; on = hit(over)) over = Math.min(...on) - gap - down - 0.01;
    return over - end;
  }

  /** The bars of an item on top of each other, with what they add up to above them. */
  private stackedBar(pieces: readonly Piece[], { x, width }: { x: number; width: number }, y: (at: number) => number, lines: Lines, size: number, totalSize: number, under: number | undefined): void {
    const { k, kit } = this;
    const [spans, before] = [this.stack(pieces, this.now), this.stack(pieces, this.atFirst)];
    const [from, to] = (['from', 'to'] as const).map((side) => this.stack(pieces, (piece) => this.still(piece, side)));
    // Those that move do so together, or one by one.
    const moving = pieces.map(({ id }) => this.changes.get(id)!.progress).filter((progress) => progress < 1);
    const progress = moving.length > 0 ? Math.min(...moving) : 1;
    pieces.forEach((piece, i) => {
      const span = spans[i]!;
      const bar = this.slice(span, y);
      const { shapes, texts } = this.parts(piece.id);
      shapes.push({ ...this.filled(piece.id, { x, width, ...bar }, piece.tone, 'bar'), ...(bar.height > 0 ? {} : { opacity: 0 }) });
      const away = this.away(piece);
      if (away > 0) shapes.push(this.outline({ x: x - GHOST * width, width: GHOST * width - 10 * k, ...this.slice(before[i]!, y) }, readable(toneOf(kit.look, piece.tone), kit.look.paper, 3), away));
      // Its number stands in the middle of it, out of the way of limits; where it is too thin for one, the total has to do.
      const [start, end] = [this.within(this.slice(from![i]!, y), lines.limits, size), this.within(this.slice(to![i]!, y), lines.limits, size)];
      const { up, down } = this.reach(size);
      const shown = (start === undefined ? 0 : 1) + ((end === undefined ? 0 : 1) - (start === undefined ? 0 : 1)) * progress;
      const opacity = shown * Math.min(1, Math.max(0, (bar.height / (up + down) - 0.8) / 0.4));
      if (opacity <= 0) return;
      const off = (start ?? end!) + ((end ?? start!) - (start ?? end!)) * progress;
      texts.push(...this.text(x + width / 2, bar.y + bar.height / 2 + (up - down) / 2 + off, [formatNumber(this.now(piece), this.format)], size, 600, { role: 'value', align: 'middle', tabular: true, fill: this.onTone(piece.tone), ...(opacity < 1 ? { opacity } : {}) }));
    });
    const top = y(spans.at(-1)!.end);
    const seen = Math.max(...pieces.map(({ id }) => this.context.state(id).opacity));
    this.nodes.push(...this.text(x + width / 2, under ?? top + this.above(top, lines.base, [], totalSize), [formatNumber(spans.at(-1)!.end, this.format)], totalSize, 600, { role: 'total', align: 'middle', tabular: true, ...(seen < 1 ? { opacity: seen } : {}) }));
  }

  /** The part of a stack from one height to another, a little apart from what stands on it. */
  private slice({ start, end }: Span, y: (at: number) => number): { y: number; height: number } {
    const height = y(start) - y(end);
    const gap = start > 0 ? Math.min(5 * this.k, height / 3) : 0;
    return { y: y(end), height: height - gap };
  }

  /** How far from its middle a number has to stand in a part of a stack to be clear of the limits; undefined where it has no room. */
  private within({ y, height }: { y: number; height: number }, limits: readonly number[], size: number): number | undefined {
    const { up, down } = this.reach(size);
    const [half, gap] = [(up + down) / 2, 11 * this.k];
    const [top, bottom] = [y + half + gap, y + height - half - gap];
    if (bottom < top - 0.01) return undefined;
    const middle = y + height / 2;
    const free = [middle, top, bottom, ...limits.flatMap((line) => [line - half - gap, line + half + gap])]
      .filter((at) => at >= top - 0.01 && at <= bottom + 0.01 && limits.every((line) => Math.abs(line - at) >= half + gap - 0.01))
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
    return free[0] === undefined ? undefined : free[0] - middle;
  }

  // The gauge.

  private gauge(inside: Box): void {
    const { k, kit, data } = this;
    const pieces = data.items.map(({ id, value, tone }, i): Piece => ({ id, tone: tone ?? (i % TONES) + 1, value: value! }));
    const one = pieces.length === 1;
    const place = inside.width / pieces.length;
    const [swatch, label, whole] = [36 * k, this.size(46, 400), this.size(50, 600)];
    const room = place - swatch - 60 * k;
    const words = data.items.map((item) => this.lines(item.label, room, label, 400));
    const value = Math.min(this.size(96, 600), room / widestNumber([0, ...this.numbers()], this.format, this.widest));
    if (value < this.size(46, 600)) this.fits = false;

    const seen = Math.max(1, kit.look.headingSize);
    const head = whole * seen * 0.74 + 24 * k;
    const track = Math.min(150 * k, inside.height * 0.3);
    // Where several share the track, where they started is under it, not between them.
    const ghost = this.traced && !one ? 44 * k : 0;
    const foot = 60 * k + value * seen * 0.74 + 20 * k + Math.max(...words.map((lines) => lines.length)) * label * LEADING;
    const all = head + track + ghost + foot;
    if (all > inside.height) this.fits = false;
    const top = inside.y + Math.max(0, (inside.height - all) / 2) + head;

    this.nodes.push(...this.text(inside.x + inside.width, top - 24 * k, [`of ${formatNumber(data.total!, { ...this.format, decimals: numberFormat([data.total!], data).decimals })}`], whole, 600, { align: 'end', role: 'whole', fill: kit.quiet }));
    this.nodes.push({ kind: 'group', children: [{ kind: 'rect', role: 'track', x: inside.x, y: top, width: inside.width, height: track, radius: 20 * k, fill: mixColour(kit.look.ink, kit.look.paper, 0.84) }] });

    const inset = 14 * k;
    const scale = scaleFromZero([], data.total);
    const x = (at: number) => inside.x + inset + (inside.width - 2 * inset) * scale.at(at);
    const across = ({ start, end }: Span): { x: number; width: number } => ({ x: x(start), width: Math.max(0, x(end) - x(start) - (end < data.total! && !one ? Math.min(6 * k, (x(end) - x(start)) / 3) : 0)) });
    const [spans, before] = [this.stack(pieces, this.now), this.stack(pieces, this.atFirst)];
    pieces.forEach((piece, i) => {
      const { shapes, texts } = this.parts(piece.id);
      const [now, first] = [across(spans[i]!), across(before[i]!)];
      const down = { y: top + inset, height: track - 2 * inset };
      if (one) shapes.push(...this.inPlace(piece, { ...now, ...down }, { ...first, ...down }, 'fill', now.width < first.width));
      else {
        shapes.push({ ...this.filled(piece.id, { ...now, ...down }, piece.tone, 'fill'), ...(now.width > 0 ? {} : { opacity: 0 }) });
        const away = this.away(piece);
        if (away > 0) shapes.push(this.outline({ ...first, y: top + track + 10 * k, height: ghost - 10 * k }, readable(toneOf(kit.look, piece.tone), kit.look.paper, 3), away));
      }
      const left = inside.x + i * place;
      const baseline = top + track + ghost + 60 * k + value * seen * 0.74;
      shapes.push({ kind: 'rect', role: 'key', x: left, y: baseline - value * kit.look.headingSize * 0.36 - swatch / 2, width: swatch, height: swatch, radius: 8 * k, fill: toneOf(kit.look, piece.tone) });
      texts.push(
        ...this.text(left + swatch + 20 * k, baseline, [formatNumber(this.now(piece), this.format)], value, 600, { role: 'value', tabular: true, fill: this.ink(piece.id) }),
        ...this.text(left + swatch + 20 * k, baseline + 20 * k + label * kit.look.size * 0.8, words[i]!, label, 400, { fill: this.ink(piece.id, kit.quiet) }),
      );
    });
    this.flush();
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

export const chartLayout = (context: DrawContext<ChartParams>): Chart => fitted(context, chartData(context.params, context.model), Chart);
