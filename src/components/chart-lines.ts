/**
 * Lays out the lines of a chart. Measured points stand on axes with numbers and are joined by straight
 * lines, as nobody knows what was between them. Shapes are smooth and stand on two arrows without
 * numbers, so that an illustration is seen to be one (ADR 0015).
 */
import { mixColour, type Box, type DisplayNode } from '../display/list.ts';
import { readable } from '../styles/colour.ts';
import { toneOf, toneInTurn } from '../styles/look.ts';
import { open, smooth } from '../styles/shapes.ts';
import { Chart, LEAD, type Name } from './chart-base.ts';
import { courseOf, endOf, reachOf, sameIn, settledIn, upTo, type Point } from './chart-curves.ts';
import type { ChartData, ChartParams, Series } from './chart-data.ts';
import { scaleAround, scaleWithZero, stepFor, within, type Scale } from './chart-scale.ts';
import type { DrawContext } from './component.ts';
import { LEADING } from './fitting.ts';
import { formatNumber, numberFormat } from './numbers.ts';
import { awayBy, type Change } from './versions.ts';

/** Between two names at the ends of lines. */
const GAP = 20;

type Toned = Series & { tone: number };

/** Lowest and highest of all lines and limits, by the data, as the shapes take a while to measure. */
const reaches = new WeakMap<ChartData, [low: number, high: number]>();
function reachOfAll(data: ChartData): [low: number, high: number] {
  let reach = reaches.get(data);
  if (reach === undefined) {
    const all = [...data.series!.map(reachOf), ...(data.limits ?? []).map(({ value }) => [value, value] as const)];
    reaches.set(data, (reach = [Math.min(...all.map(([low]) => low)), Math.max(...all.map(([, high]) => high))]));
  }
  return reach;
}

export class Lines extends Chart {
  /** Shapes instead of points, and so no numbers anywhere. */
  private readonly illustration: boolean;
  private readonly series: Toned[];
  /** Where each line goes now, by its id: it is asked for often, and a shape takes a while to measure. */
  private readonly courses = new Map<string, Point[]>();

  constructor(context: DrawContext<ChartParams>, k: number) {
    super(context, k);
    const { limits = [], series = [] } = this.data;
    this.series = series.map((line, i) => ({ ...line, tone: toneInTurn(line.tone, i) }));
    this.illustration = series.some(({ shape }) => shape !== undefined);
    // What comes first lies lowest: the lines go over the limits.
    for (const { id } of limits) this.drawingsOf(id);
    const right = this.atEnds(this.inside);
    if (right !== undefined) this.plot(this.inside, right);
    else this.plot(this.key(this.inside, this.series, (x, y, side, tone) => ({ kind: 'rect', role: 'key', x, y: y + side / 2 - 5 * k, width: side, height: 10 * k, radius: 5 * k, fill: this.colour(tone) })), undefined);
    this.flush();
  }

  /** The colour of a line, which is thinner than a bar and so has to stand out more. */
  private colour = (tone: number): string => readable(toneOf(this.kit.look, tone), this.kit.look.paper, 3);

  /** How wide a number is. Without a Style, letters are taken to be of one width, which digits are wider than. */
  private wide = (text: string, size: number): number => this.kit.width(text, size) * (this.kit.styled ? 1 : 1.12);

  private changeOf = (line: Toned): Change => this.changes.get(line.id)!;

  private course(line: Toned): Point[] {
    let course = this.courses.get(line.id);
    if (course === undefined) this.courses.set(line.id, (course = courseOf(line, this.changeOf(line))));
    return course;
  }

  private end = (line: Toned): number => this.course(line).at(-1)![1];

  /** The names of the series as they are written at the ends of their lines; undefined where they have no room there. */
  private atEnds(inside: Box): Name[] | undefined {
    const { k, kit, series } = this;
    const [size, most] = [this.size(44, 600), this.column(inside)];
    const names = series.map(({ label }): Name => {
      const lines = kit.wrap(label, most, size, 600);
      return { lines, width: Math.max(...lines.map((line) => kit.width(line, size, 600))), height: lines.length * size * LEADING * Math.max(1, kit.look.headingSize) };
    });
    const { low, high } = this.across();
    const reached = series.every((line) => this.course(line).at(-1)![0] === high && high > low);
    const all = [...names, ...this.limitNames(most, !this.illustration)];
    const tall = all.reduce((sum, { height }) => sum + height, 0) + (all.length - 1) * GAP * k;
    return reached && names.every(({ width }) => width <= most) && tall <= inside.height * 0.72 ? names : undefined;
  }

  /** The first and last x of all lines. */
  private across(): { low: number; high: number } {
    const ends = this.series.map((line) => this.course(line)).map((course) => [course[0]![0], course.at(-1)![0]] as const);
    return { low: Math.min(...ends.map(([first]) => first)), high: Math.max(...ends.map(([, last]) => last)) };
  }

  /** The axes with the lines and limits on them, and `names` at their ends. */
  private plot(inside: Box, names: Name[] | undefined): void {
    const { k, kit, data } = this;
    const size = this.size(42, 400);
    const most = this.column(inside);
    const limits = this.limitNames(most, !this.illustration);
    const [across, upwards] = [data.x, data.y].map((name) => this.lines(name, inside.width - (names === undefined && limits.length === 0 ? 0 : most), size, 400)) as [string[], string[]];

    // Down: the name of the upward axis, the plot, the numbers across, the name of that axis.
    const row = size * kit.look.size * 0.76;
    const head = upwards.length > 0 ? upwards.length * size * LEADING + 44 * k : 20 * k;
    const numbers = this.illustration ? 0 : 30 * k + row;
    const foot = numbers + (across.length > 0 ? 24 * k + across.length * size * LEADING : 0) + 8 * k;
    const [top, height] = [inside.y + head, inside.height - head - foot];
    if (height < 200 * k) this.fits = false;

    const [low, high] = reachOfAll(data);
    const scale = this.illustration ? scaleWithZero(low, high, data) : scaleAround(low, high, { ...data, most: Math.max(2, Math.min(6, Math.floor(height / (90 * k)))), finest: data.decimals === undefined ? undefined : 10 ** -data.decimals });
    const levels = 'numbers' in scale ? (scale.numbers as number[]) : [];
    const format = numberFormat(levels, data);
    const written = levels.map((level) => formatNumber(level, format));
    const side = this.illustration ? 10 * k : Math.max(...written.map((text) => this.wide(text, size))) + 20 * k;
    const beside = this.beside(inside, [...(names ?? []), ...limits]);
    const plot: Box = { x: beside.x + side, y: top, width: beside.width - side, height };
    if (plot.width < 320 * k) this.fits = false;
    const base = top + height;
    const y = (value: number) => base - height * scale.at(value);
    const { low: first, high: last } = this.across();
    const x = (value: number) => plot.x + (plot.width * (value - first)) / (last - first);

    this.nodes.push(...this.text(inside.x, top - head + size * kit.look.size * 0.78, upwards, size, 400, { role: 'name-up', fill: kit.quiet }));
    this.nodes.push(...this.text(plot.x + plot.width, base + numbers + 24 * k + row, across, size, 400, { role: 'name-across', align: 'end', fill: kit.quiet }));
    if (this.illustration) this.arrows(plot, y(0));
    else {
      levels.forEach((level, i) => {
        const zero = level === 0;
        this.nodes.push({ kind: 'line', role: zero ? 'zero' : 'grid', points: [[plot.x, y(level)], [plot.x + plot.width, y(level)]], stroke: zero ? kit.look.ink : mixColour(kit.look.ink, kit.look.paper, 0.8), strokeWidth: (zero ? 4 : 2) * k });
        this.nodes.push(...this.text(plot.x - 20 * k, y(level) + size * kit.look.size * 0.36, [written[i]!], size, 400, { role: 'number-up', align: 'end', fill: kit.quiet }));
      });
      for (const { value, text } of this.numbersAcross(first, last, x, size)) this.nodes.push(...this.text(x(value), base + numbers, [text], size, 400, { role: 'number-across', align: 'middle', fill: kit.quiet }));
    }

    const placed = this.placed(plot, y, names, limits);
    this.drawLimits(plot, scale, limits, names === undefined ? undefined : placed.slice(this.series.length));
    const dotted = !this.illustration && this.series.every((line) => this.course(line).every(([at], i, course) => i === 0 || x(at) - x(course[i - 1]![0]) > 60 * k));
    this.series.forEach((line, i) => {
      this.line(line, x, y, dotted);
      if (names !== undefined) this.nameLine(line, names[i]!, plot, y(this.end(line)), placed[i]!, this.clear(i, placed, [...names, ...limits]));
    });
  }

  /** The axes of an illustration: two arrows, that across at zero. */
  private arrows({ x, y, width, height }: Box, zero: number): void {
    const { k, kit } = this;
    const paint = { stroke: kit.look.ink, strokeWidth: 4 * k, arrow: 'end' } as const;
    this.nodes.push({ kind: 'line', role: 'axis', points: [[x, y + height], [x, y - 10 * k]], ...paint }, { kind: 'line', role: 'axis', points: [[x, zero], [x + width + 30 * k, zero]], ...paint });
  }

  /** The numbers across: those that were measured, or round ones where these have no room. */
  private numbersAcross(low: number, high: number, x: (value: number) => number, size: number): { value: number; text: string }[] {
    const measured = [...new Set(this.series.flatMap((line) => this.course(line).map(([at]) => at)))].sort((a, b) => a - b);
    const written = (values: number[]) => {
      const format = numberFormat(values, {});
      // Years have no comma, so none of these have one unless some are longer.
      const short = values.every((value) => Math.abs(value) < 10000);
      return values.map((value) => ({ value, text: short ? formatNumber(value, format).replace(',', '') : formatNumber(value, format) }));
    };
    const room = (numbers: { value: number; text: string }[]) =>
      numbers.every(({ value, text }, i) => i === 0 || x(value) - x(numbers[i - 1]!.value) >= (this.wide(text, size) + this.wide(numbers[i - 1]!.text, size)) / 2 + 26 * this.k);
    const finest = measured.every(Number.isInteger) ? 1 : 0;
    for (const values of [measured, ...[10, 8, 6, 5, 4, 3, 2].map((most) => within(stepFor(low, high, most, finest), low, high))]) if (room(written(values))) return written(values);
    this.fits = false;
    return [];
  }

  /**
   * How high the names at the ends stand, of the series and then of the limits: each at its line, or
   * as near as the others let it. This is worked out for where the lines stand still, and names glide
   * from the one place to the other, as they would jump when lines cross.
   */
  private placed(plot: Box, y: (value: number) => number, names: readonly Name[] | undefined, limits: readonly Name[]): number[] {
    if (names === undefined) return [];
    const { k, series } = this;
    const levels = (this.data.limits ?? []).map(({ value }) => y(value));
    const heights = [...names, ...limits].map(({ height }) => height);
    const moving = series.filter((line) => this.changeOf(line).progress < 1);
    const off = heights.map(() => 0);
    const restingOn = moving.map((line) => ({ from: y(endOf(line, settledIn(this.changeOf(line).from))), to: y(endOf(line, settledIn(this.changeOf(line).to))) }));
    const now = series.map((line) => y(this.end(line)));
    // Lines may move at different times, so every mix of where each comes from and goes to counts by how near it is.
    for (let mix = 0; mix < 2 ** moving.length; mix++) {
      const there = (line: Toned) => (mix >> moving.indexOf(line)) & 1;
      const share = moving.reduce((product, line) => product * (there(line) ? this.changeOf(line).progress : 1 - this.changeOf(line).progress), 1);
      const ends = [...series.map((line, i) => (moving.includes(line) ? restingOn[moving.indexOf(line)]![there(line) ? 'to' : 'from'] : now[i]!)), ...levels];
      const middles = gathered(ends.map((at, i) => ({ at, height: heights[i]! })), GAP * k, plot.y - 20 * k, plot.y + plot.height + 16 * k);
      if (middles === undefined) this.fits = false;
      else middles.forEach((middle, i) => (off[i]! += share * (middle - ends[i]!)));
    }
    const ends = [...now, ...levels];
    return ends.map((end, i) => end + off[i]!);
  }

  /** How much of the name of a line is seen: it fades while it glides past another one, which it never does where lines stand still. */
  private clear(i: number, middles: readonly number[], names: readonly Name[]): number {
    if (this.changeOf(this.series[i]!).progress >= 1) return 1;
    const others = [...this.series, ...(this.data.limits ?? [])];
    const gaps = middles.flatMap((middle, j) => (j === i || this.context.state(others[j]!.id).opacity <= 0 ? [] : [Math.abs(middle - middles[i]!) - (names[i]!.height + names[j]!.height) / 2]));
    return smooth((Math.min(Infinity, ...gaps) + 8 * this.k) / (16 * this.k));
  }

  /** One line, as far as it has grown, over the trace of where it was at first. */
  private line(line: Toned, x: (value: number) => number, y: (value: number) => number, dotted: boolean): void {
    const { k, kit } = this;
    const change = this.changeOf(line);
    if (change.grown <= 0) return;
    const { shapes } = this.drawingsOf(line.id);
    const [colour, lit] = [this.colour(line.tone), this.lit(line.id)];
    const course = this.course(line);
    const [first, last] = [course[0]![0], course.at(-1)![0]];
    const front = first + (last - first) * change.grown;
    const drawn = (points: readonly Point[]) => open((change.grown < 1 ? upTo(points, front) : points).map(([at, value]) => [x(at), y(value)]));
    const path = (role: string, points: readonly Point[], stroke: string, strokeWidth: number, opacity = 1): DisplayNode => ({ kind: 'path', role, d: drawn(points), stroke, strokeWidth, ...(opacity < 1 ? { opacity } : {}) });

    const away = this.traced ? awayBy(change, (version) => !sameIn(line, this.first, version)) : 0;
    if (away > 0) shapes.push(path('trace', courseOf(line, settledIn(this.first)), colour, 5 * k, 0.45 * away));
    if (lit > 0) shapes.push(path('light', course, kit.look.accent, 24 * k, 0.3 * lit));
    shapes.push(path('line', course, colour, (8 + 2 * lit) * k));
    if (!dotted) return;
    for (const [at, value] of course) {
      // Each point comes as the line reaches it; at the end all of them are there.
      const size = 11 * k * Math.min(1, (x(front) - x(at)) / (16 * k) + change.grown);
      if (size > 0) shapes.push({ kind: 'ellipse', role: 'point', cx: x(at), cy: y(value), rx: size, ry: size, fill: colour });
    }
  }

  /** The name of a line at its end, with a thin line leading to it where others pushed it away. It comes when the line gets there. */
  private nameLine(line: Toned, { lines, height }: Name, plot: Box, end: number, middle: number, clear: number): void {
    const { k, kit } = this;
    const size = this.size(44, 600);
    const there = clear * smooth((this.changeOf(line).grown - 0.85) / 0.15);
    const { shapes, texts } = this.drawingsOf(line.id);
    const [right, x] = [plot.x + plot.width, plot.x + plot.width + (LEAD + 34) * k];
    const led = there * smooth((Math.abs(middle - end) - 8 * k) / (16 * k));
    if (led > 0) shapes.push({ kind: 'line', role: 'leader', points: [[right + 8 * k, end], [x - 12 * k, middle]], stroke: this.colour(line.tone), strokeWidth: 3 * k, ...(led < 1 ? { opacity: led } : {}) });
    const colour = this.ink(line.id, readable(toneOf(kit.look, line.tone), kit.look.paper, 4.5));
    const first = middle - height / 2 + size * kit.look.headingSize * 0.82;
    texts.push(...this.text(x, first, lines, size, 600, { role: 'name', fill: colour, ...(there < 1 ? { opacity: there } : {}) }));
  }
}

/**
 * Puts names as near as they can be to where they belong without touching: those that would form a
 * group, whose middle is where it belongs. Gives their middles, between `top` and `bottom`; undefined
 * where they have no room.
 */
function gathered(names: readonly { at: number; height: number }[], gap: number, top: number, bottom: number): number[] | undefined {
  if (names.reduce((sum, { height }) => sum + height, 0) + gap * (names.length - 1) > bottom - top) return undefined;
  // Each group with where its members would have it start, all of them together.
  const groups: { members: number[]; height: number; wanted: number }[] = [];
  const start = ({ members, height, wanted }: (typeof groups)[number]) => Math.min(bottom - height, Math.max(top, wanted / members.length));
  for (const i of names.map((_, i) => i).sort((a, b) => names[a]!.at - names[b]!.at || a - b)) {
    const { at, height } = names[i]!;
    let last = { members: [i], height, wanted: at - height / 2 };
    for (let before = groups.at(-1); before !== undefined && start(before) + before.height + gap > start(last); before = groups.at(-1)) {
      groups.pop();
      const down = before.height + gap;
      last = { members: [...before.members, ...last.members], height: down + last.height, wanted: before.wanted + last.wanted - down * last.members.length };
    }
    groups.push(last);
  }
  const middles: number[] = [];
  for (const group of groups) {
    let y = start(group);
    for (const i of group.members) {
      middles[i] = y + names[i]!.height / 2;
      y += names[i]!.height + gap;
    }
  }
  return middles;
}
