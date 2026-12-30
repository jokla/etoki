/** Lays out a chart of amounts drawn as lengths: bars, with limits across, or a gauge, each with a trace of where its values started. */
import { mixColour, type Box, type DisplayNode } from '../display/list.ts';
import { readable } from '../styles/colour.ts';
import { toneOf, toneInTurn } from '../styles/look.ts';
import { lettersOn } from '../styles/style.ts';
import { Chart } from './chart-base.ts';
import { chartData, highest, valuesOf, type ChartParams } from './chart-data.ts';
import { scaleFromZero } from './chart-scale.ts';
import type { DrawContext } from './component.ts';
import { Lines } from './chart-lines.ts';
import { fitted, LEADING } from './fitting.ts';
import { formatNumber, numberFormat, widestNumber } from './numbers.ts';
import { awayBy, byVersion, everyVersion, numberAt, valueIn, type Versioned } from './versions.ts';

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
interface Crossing {
  /** The zero line. */
  base: number;
  limits: readonly number[];
}

/** The bars of a stack stand on each other, so where they started is beside them, not behind: this wide, as a share of them. */
const GHOST = 0.24;
/** How far inside a bar the outline of where it started is, where that was less. */
const INSET = 5;

class Amounts extends Chart {
  /** Whether a number may be wider than its bar, into the room between it and the next. */
  protected get overhangs(): boolean {
    return false;
  }

  constructor(context: DrawContext<ChartParams>, k: number) {
    super(context, k);
    if (this.data.layout === 'gauge') this.gauge(this.inside);
    else this.bars(this.inside);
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
  private restingAmount = ({ id, value }: Piece, side: 'from' | 'to'): number => valueIn(value, this.changes.get(id)![side]);
  private atFirst = ({ value }: Piece): number => valueIn(value, this.first);

  /** How far a piece has left where it started, for its trace: a Version with as much as the first is not away from it. */
  private moved = ({ id, value }: Piece): number => (this.traced && typeof value === 'object' ? awayBy(this.changes.get(id)!, (version) => value[version!] !== value[this.first!]) : 0);

  /** How much of a trace a piece shows by itself: nothing where it started at nothing. */
  private away = (piece: Piece): number => (this.atFirst(piece) > 0 ? this.moved(piece) : 0);

  /**
   * How much of a trace each piece shows where they stand on each other. One that changes moves those
   * after it, and all of them say what they added up to, so they leave their traces together.
   */
  private awayTogether(pieces: readonly Piece[]): number[] {
    const shares = this.present(pieces);
    const most = Math.max(...pieces.map((piece, i) => (shares[i]! > 0 ? this.moved(piece) : 0)));
    return pieces.map((piece) => (this.atFirst(piece) > 0 ? most : 0));
  }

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

  // Bars.

  private bars(inside: Box): void {
    const { k, kit, data } = this;
    const { items = [], series, stacked = false, limits = [] } = data;
    const named = (series ?? []).map((one, i) => ({ ...one, tone: toneInTurn(one.tone, i) }));
    const columns = items.map((item, i): Piece[] => valuesOf(data, item).map((one, j) => ({ ...one, tone: named[j]?.tone ?? toneInTurn(item.tone, i) })));
    const below = series === undefined ? inside : this.key(inside, named);
    const names = this.limitNames(this.column(below));
    const beside = this.beside(below, names);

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
    const fit = (numbers: readonly number[], most: number, within = room) => Math.min(this.size(most, 600), within / widestNumber(numbers, this.format, this.widest));
    // A bar that has its place to itself can have a number wider than itself. In a stack it is lettered on the bar.
    const free = this.overhangs ? Math.max(room, place - 24 * k) : room;
    const [value, total] = [fit([0, ...this.numbers()], stacked ? 46 : 60, count === 1 && !stacked ? free : room), fit([0, tall], 60, free)];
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
    const lines: Crossing = { base, limits: limits.map((limit) => y(limit.value)) };
    items.forEach((item, i) => {
      const middle = plot.x + (i + 0.5) * place;
      const left = middle - group / 2;
      const pieces = columns[i]!;
      if (stacked) this.stackedBar(pieces, { x: left, width }, y, lines, value, total, under ? base + wording + 6 * k + this.reach(total).up : undefined);
      else pieces.forEach((piece, j) => this.bar(piece, { x: left + j * (width + gap), width }, y, lines, value, widestNumber(everyVersion(piece.value), this.format, this.widest) * value > room + 0.01));
      const name = this.text(middle, base + 22 * k + label * kit.look.size * 0.76, words[i]!, label, 400, { align: 'middle', ...(series === undefined ? { fill: this.ink(item.id) } : {}) });
      if (series === undefined) this.drawingsOf(item.id).texts.push(...name);
      else this.nodes.push(...name);
    });
    this.flush();
    this.nodes.push({ kind: 'line', role: 'zero', points: [[plot.x, base], [plot.x + plot.width, base]], stroke: kit.look.ink, strokeWidth: 4 * k });
    this.drawLimits(plot, scale, names);
    this.flush();
  }

  /**
   * One bar with its number, which is above it, or in it where a limit or the trace is in the way.
   * One that is `wider` than the bar stays above, as its letters are those of the bar only on the bar.
   */
  private bar(piece: Piece, { x, width }: { x: number; width: number }, y: (at: number) => number, lines: Crossing, size: number, wider: boolean): void {
    const { kit } = this;
    const [now, first] = [this.now(piece), this.atFirst(piece)];
    const box = (amount: number): Box => ({ x, y: y(amount), width, height: lines.base - y(amount) });
    const { from, to, progress, grown } = this.changes.get(piece.id)!;
    /** What crosses the number where the bar rests in a Version: the limits, and the outline of where it started. */
    const across = (version: string | undefined) => {
      const amount = valueIn(piece.value, version);
      const trace = this.traced && version !== this.first && first > 0 && first !== amount && typeof piece.value === 'object' ? [y(first) + (first < amount ? INSET * this.k : 0)] : [];
      return [y(amount), [...lines.limits, ...trace]] as const;
    };
    // Where one Version needs it in the bar and all have room for it there, it stays in: on the way it would cross the end of the bar.
    const places = byVersion(piece.value).map(([version]) => across(version));
    const stays = !wider && places.some(([end, crossing]) => this.above(end, lines.base, crossing, size) > 0) && places.every(([end, crossing]) => this.inBar(end, lines.base, crossing, size) !== undefined);
    const settled = (version: string | undefined) => {
      const [end, crossing] = across(version);
      return stays ? this.inBar(end, lines.base, crossing, size)! : this.above(end, lines.base, crossing, size, !wider);
    };
    // It moves with the end of the bar, and from one place at it to another.
    const off = settled(from) + (settled(to) - settled(from)) * progress;
    const start = this.above(lines.base, lines.base, [], size);
    // While the bar grows, a number that ends in it waits on the zero line until the bar has room for it.
    const baseline = off > 0 ? Math.min(lines.base + start, y(now) + off) : y(now) + start + (off - start) * grown;
    const within = baseline - this.reach(size).up / 2 > y(now);
    const { shapes, texts } = this.drawingsOf(piece.id);
    shapes.push(...this.inPlace(piece, box(now), box(first), 'bar', now < first));
    texts.push(...this.text(x + width / 2, baseline, [formatNumber(now, this.format)], size, 600, { role: 'value', align: 'middle', tabular: true, fill: within ? this.onTone(piece.tone) : this.ink(piece.id) }));
  }

  /** Whether a number with this baseline would touch any of `lines`, and which. */
  private hit(baseline: number, lines: readonly number[], size: number): number[] {
    const { up, down } = this.reach(size);
    const gap = 13 * this.k;
    return lines.filter((line) => line > baseline - up - gap && line < baseline + down + gap);
  }

  /** How far below the end of a bar the baseline of a number in it is, below whatever crosses it there; undefined where it has no room. */
  private inBar(end: number, base: number, lines: readonly number[], size: number): number | undefined {
    const { up, down } = this.reach(size);
    const gap = 13 * this.k;
    let within = end + gap + up;
    for (let on = this.hit(within, lines, size); on.length > 0; on = this.hit(within, lines, size)) within = Math.max(...on) + gap + up + 0.01;
    return within + down + gap <= base ? within - end : undefined;
  }

  /** How far below the end of a bar the baseline of its number is, clear of all `lines` drawn there. */
  private above(end: number, base: number, lines: readonly number[], size: number, mayBeInside = true): number {
    const { down } = this.reach(size);
    const gap = 13 * this.k;
    const wanted = end - gap - down;
    if (this.hit(wanted, lines, size).length === 0) return wanted - end;
    const within = mayBeInside ? this.inBar(end, base, lines, size) : undefined;
    if (within !== undefined) return within;
    let over = wanted;
    for (let on = this.hit(over, lines, size); on.length > 0; on = this.hit(over, lines, size)) over = Math.min(...on) - gap - down - 0.01;
    return over - end;
  }

  /** The bars of an item on top of each other, with what they add up to above them. */
  private stackedBar(pieces: readonly Piece[], { x, width }: { x: number; width: number }, y: (at: number) => number, lines: Crossing, size: number, totalSize: number, under: number | undefined): void {
    const { k, kit } = this;
    const [spans, before] = [this.stack(pieces, this.now), this.stack(pieces, this.atFirst)];
    const [from, to] = (['from', 'to'] as const).map((side) => this.stack(pieces, (piece) => this.restingAmount(piece, side)));
    // Those that move do so together, or one by one.
    const moving = pieces.map(({ id }) => this.changes.get(id)!.progress).filter((progress) => progress < 1);
    const progress = moving.length > 0 ? Math.min(...moving) : 1;
    const traces = this.awayTogether(pieces);
    pieces.forEach((piece, i) => {
      const span = spans[i]!;
      const bar = this.slice(span, y);
      const { shapes, texts } = this.drawingsOf(piece.id);
      shapes.push({ ...this.filled(piece.id, { x, width, ...bar }, piece.tone, 'bar'), ...(bar.height > 0 ? {} : { opacity: 0 }) });
      const away = traces[i]!;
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
    const { items = [] } = data;
    const pieces = items.map(({ id, value, tone }, i): Piece => ({ id, tone: toneInTurn(tone, i), value: value! }));
    const one = pieces.length === 1;
    const place = inside.width / pieces.length;
    const [swatch, label, whole] = [36 * k, this.size(46, 400), this.size(50, 600)];
    const room = place - swatch - 60 * k;
    const words = items.map((item) => this.lines(item.label, room, label, 400));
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
    const traces = this.awayTogether(pieces);
    pieces.forEach((piece, i) => {
      const { shapes, texts } = this.drawingsOf(piece.id);
      const [now, first] = [across(spans[i]!), across(before[i]!)];
      const down = { y: top + inset, height: track - 2 * inset };
      if (one) shapes.push(...this.inPlace(piece, { ...now, ...down }, { ...first, ...down }, 'fill', now.width < first.width));
      else {
        shapes.push({ ...this.filled(piece.id, { ...now, ...down }, piece.tone, 'fill'), ...(now.width > 0 ? {} : { opacity: 0 }) });
        const away = traces[i]!;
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

class WideNumbers extends Amounts {
  protected override get overhangs(): boolean {
    return true;
  }
}

/** By the data, what the scale of its wide numbers is kept under. */
const wide = new WeakMap<object, object>();

export function chartLayout(context: DrawContext<ChartParams>): Chart {
  const data = chartData(context.params, context.model);
  if (data.layout === 'lines') return fitted(context, data, Lines);
  const layout = fitted(context, data, Amounts);
  if (layout.fits) return layout;
  // Only what does not fit otherwise: numbers as wide as their bars are easier to tell apart.
  let key = wide.get(data);
  if (key === undefined) wide.set(data, (key = {}));
  const wider = fitted(context, key, WideNumbers);
  return wider.fits ? wider : layout;
}
