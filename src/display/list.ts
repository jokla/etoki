/**
 * The display list: the only thing Components return. A small tree of drawing
 * primitives in stage coordinates (pixels of the frame). It serialises to SVG for
 * frames and Snapshots, and later to Excalidraw elements, so every Component is
 * exportable without knowing about either format.
 *
 * Besides shapes it holds things said by what they are: an emblem, a link, a box or figure
 * with a tone. The engine turns those into shapes, plainly or in the project's Style
 * (src/styles/dress.ts, ADR 0009), before anything is written.
 */
import { pathPoints } from './path.ts';

/** Style shared by every primitive. Colours are CSS colour strings. */
export interface Paint {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  /** Dash pattern in pixels, e.g. [14, 10]. */
  dash?: number[];
  /** 0..1, multiplied with every ancestor's opacity. */
  opacity?: number;
}

interface Base extends Paint {
  /**
   * Readable Etoki id (an instance id or an element id the Component exposes).
   * Nodes with an id are addressable by Cues and carry their state as data attributes.
   */
  id?: string;
  /**
   * What an unaddressable node is for (e.g. "flow-token"), written as `data-etoki-role`
   * so tests and exporters can find it. Not a Cue target.
   */
  role?: string;
  /**
   * What it is among the things of its element, such as "label", for a drawing whose things come and
   * go: a Style then leaves the same to chance in every frame. Without one, its place in the order counts.
   */
  part?: string;
}

export interface Rect extends Base {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Corner radius. */
  radius?: number;
  /** Its colour by number, which the Style decides; comes before `fill` and `stroke`. */
  tone?: number;
  /** 0..1: how far a Style shows it highlighted. Without one, `stroke` and `strokeWidth` do. */
  highlight?: number;
  /** 0..1: how far its tone has faded to grey. */
  grey?: number;
  /** Keep this rect as plain geometry even in a Style (e.g. code highlight bands and gutter bars). */
  plain?: true;
}

export interface Ellipse extends Base {
  kind: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** A straight line or polyline; set `arrow` for an arrowhead at the last point. */
export interface Line extends Base {
  kind: 'line';
  points: [number, number][];
  arrow?: 'end' | 'both';
}

/** One styled run within a single-line `Text` node (used for syntax-highlighted code). */
export interface TextSpan {
  text: string;
  fill?: string;
  fontWeight?: 400 | 600;
}

export interface Text extends Base {
  kind: 'text';
  /** Anchor point; `y` is the baseline of the first line. */
  x: number;
  y: number;
  /** One entry per line. */
  lines: string[];
  fontSize: number;
  fontWeight?: 400 | 600;
  /** Line height in pixels; defaults to 1.25 × fontSize. */
  lineHeight?: number;
  align?: 'start' | 'middle' | 'end';
  /** A figure worth a colour: its tone, readable on the background. */
  tone?: number;
  /** The tone of the box it stands on, which decides between dark and light letters. */
  on?: number;
  /** How wide it may get, in pixels; what `textWidth` says when absent. In a Style whose letters are wider it is drawn smaller. */
  room?: number;
  /** Letters get a rim in the colour of the background, as on maps, so a line may pass behind them. */
  rim?: true;
  /** Marks a title: seconds since it appeared. Some Styles underline it. */
  title?: number;
  /** Degrees, clockwise, turned about its anchor point. */
  turn?: number;
  /** Monospace text (embedded JetBrains Mono): preserves whitespace and bypasses Style casing, tilt, and size scaling. */
  mono?: true;
  /** Optional inline styled runs for a single-line `Text` node. When present, concatenated span texts should equal `lines[0]`. */
  spans?: readonly TextSpan[];
  /** A number that counts: digits of equal width where the font has them, so what stands beside them keeps still. */
  tabular?: true;
  /** Decorative text (e.g. miniature icon art or Style halos/shadows) excluded from settled-frame readability checks (`smallText`, `contrast`, `overlap`, `outOfFrame`), while still counting as drawn artwork and keeping id uniqueness checks. */
  decorative?: true;
}

/** A curved line or shape, as the `d` of an SVG path: an icon's, mostly. */
export interface Path extends Base {
  kind: 'path';
  d: string;
  /** Where the path's own origin goes, and how much larger it is drawn; its stroke keeps its width in pixels. */
  at?: { x: number; y: number; scale: number };
}

/** What something is, by its icon, on whatever the project's Style puts icons on. */
export interface EmblemNode extends Omit<Base, keyof Paint> {
  kind: 'emblem';
  opacity?: number;
  cx: number;
  cy: number;
  /** Its width and height. */
  size: number;
  /** The name of an icon, as a Script gives it. */
  icon?: string;
  tone: number;
  highlight?: number;
  /** 0..1: how far its tone has faded to grey. */
  grey?: number;
  /** Seconds since it appeared (`Kit.since`), for Styles where things arrive; Infinity or absent when it was always there. */
  since?: number;
  /** For Styles that draw connections as the lines of a network: how many call here, side by side. */
  lines?: number;
  /** Those lines run from top to bottom. */
  down?: boolean;
}

/** A connection between two places, whose way there is the Style's to choose. */
export interface LinkNode extends Omit<Base, keyof Paint> {
  kind: 'link';
  opacity?: number;
  /** Where it starts and ends, and what it passes through on the way. */
  stops: [number, number][];
  /** For one that goes back: how far up it goes before it crosses (how far left, when it runs down). */
  over?: number;
  /** It runs from top to bottom, not from left to right. */
  down?: boolean;
  /** Of what it leaves and what it reaches. */
  tones: [number, number];
  /** 0..1: how much of it is there; all of it when absent. */
  drawn?: number;
  highlight?: number;
  /** 0..1: how far something travelling along it is. */
  flow?: number;
  strokeWidth: number;
  /** The lines of a network that run along it, by their place side by side, of how many places. */
  routes?: { slot: number; tone: number }[];
  slots?: number;
}

/** Finished SVG in a Style's material. Only the engine makes it: what a Component draws has to work in every Style. */
export interface Art {
  kind: 'art';
  id?: undefined;
  role?: undefined;
  part?: undefined;
  opacity?: number;
  svg: string;
  box: Box;
  /** Background fill colour carried for settled-frame contrast/overlap checks when a Style replaces a box or emblem with SVG art. Never serialised to SVG. */
  ground?: string;
}

export interface Group extends Base {
  kind: 'group';
  children: DisplayNode[];
  /** Applied as translate, then scale about the origin. */
  transform?: { x?: number; y?: number; scale?: number };
  /** The place it counts as taking up, for a camera that follows it, where that is not simply what is drawn. */
  place?: Box;
  /** Decorative group whose descendant text is excluded from settled-frame readability checks (`smallText`, `contrast`, `overlap`, `outOfFrame`), while still counting as drawn artwork and keeping id uniqueness checks. */
  decorative?: true;
  /** Marks an intentionally dimmed group (e.g. unnamed code context lines) so contrast advice is skipped. */
  dimmed?: true;
}

export type DisplayNode = Rect | Ellipse | Line | Text | Path | Group | EmblemNode | LinkNode | Art;

/** Axis-aligned box in stage coordinates. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Average advance width of Inter as a fraction of the font size. Text is measured
 * by this estimate (not by a font engine) so layout is identical in Node and every browser.
 */
const AVERAGE_ADVANCE = 0.55;

/** Fixed advance width of embedded JetBrains Mono as a fraction of font size. */
export const MONO_ADVANCE = 0.6;

/** CSS font-family name used for embedded JetBrains Mono (capitalised so it can never collide with `etoki-*` theme/style font names). */
export const MONO_FONT = 'EtokiMono';

/** Whether a Unicode code point renders full-width (~1 em) in CJK / East Asian / emoji fallback fonts. */
export function isWideCodePoint(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0x303e) || // CJK Radicals, Kangxi, Symbols/Punctuation
    (cp >= 0x3040 && cp <= 0x33ff) || // Hiragana, Katakana, Bopomofo, Hangul Compat, Enclosed CJK
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Unified Ideographs Ext A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified Ideographs
    (cp >= 0xa000 && cp <= 0xa4cf) || // Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul Syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK Compatibility Ideographs
    (cp >= 0xfe10 && cp <= 0xfe6f) || // CJK Compatibility Forms / Small Forms
    (cp >= 0xff01 && cp <= 0xff60) || // Fullwidth Forms
    (cp >= 0xffe0 && cp <= 0xffe6) || // Fullwidth Signs
    (cp >= 0x1f300 && cp <= 0x1faff) || // Emoji blocks
    (cp >= 0x20000 && cp <= 0x3fffd) // CJK Ext B..I
  );
}

/** Width of monospace text accounting for full-width CJK/emoji fallback glyphs (~1.0 em). */
export function monoTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) {
    em += isWideCodePoint(ch.codePointAt(0)!) ? 1.0 : MONO_ADVANCE;
  }
  return em * fontSize;
}

export function textWidth(text: string, fontSize: number, fontWeight: 400 | 600 = 400): number {
  return text.length * fontSize * AVERAGE_ADVANCE * (fontWeight === 600 ? 1.04 : 1);
}

/** Break text into lines no wider than `maxWidth`, at spaces. */
export function wrapText(text: string, maxWidth: number, fontSize: number, fontWeight: 400 | 600 = 400): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (current !== '' && textWidth(candidate, fontSize, fontWeight) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current !== '') lines.push(current);
  return lines;
}

/** Bounding box of a node in its parent's coordinates (stroke ignored), or undefined if empty. */
export function bounds(node: DisplayNode): Box | undefined {
  switch (node.kind) {
    case 'rect':
      return { x: node.x, y: node.y, width: node.width, height: node.height };
    case 'ellipse':
      return { x: node.cx - node.rx, y: node.cy - node.ry, width: 2 * node.rx, height: 2 * node.ry };
    case 'line':
      return around(node.points);
    case 'path': {
      const { x, y, scale } = node.at ?? { x: 0, y: 0, scale: 1 };
      return around(pathPoints(node.d).flatMap((line) => line.map((p): [number, number] => [x + p[0] * scale, y + p[1] * scale])));
    }
    case 'emblem':
      return { x: node.cx - node.size / 2, y: node.cy - node.size / 2, width: node.size, height: node.size };
    case 'link': {
      const [across, up] = node.down === true ? [node.over, undefined] : [undefined, node.over];
      return around(node.over === undefined ? node.stops : [...node.stops, ...node.stops.map(([x, y]): [number, number] => [across ?? x, up ?? y])]);
    }
    case 'art':
      return node.box;
    case 'text': {
      const lineHeight = node.lineHeight ?? node.fontSize * 1.25;
      const width =
        node.room ??
        Math.max(
          0,
          ...node.lines.map((l) => (node.mono === true ? monoTextWidth(l, node.fontSize) : textWidth(l, node.fontSize, node.fontWeight))),
        );
      const align = node.align ?? 'start';
      const x = align === 'middle' ? node.x - width / 2 : align === 'end' ? node.x - width : node.x;
      // Ascent of about 0.8 em above the first baseline, descent of about 0.25 em below the last.
      const top = node.y - node.fontSize * 0.8;
      const height = node.fontSize * 1.05 + lineHeight * (node.lines.length - 1);
      return { x, y: top, width, height };
    }
    case 'group': {
      const boxes = node.place !== undefined ? [node.place] : node.children.map(bounds).filter((b): b is Box => b !== undefined);
      if (boxes.length === 0) return undefined;
      const x0 = Math.min(...boxes.map((b) => b.x));
      const y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.width));
      const y1 = Math.max(...boxes.map((b) => b.y + b.height));
      const t = node.transform ?? {};
      const s = t.scale ?? 1;
      return { x: (t.x ?? 0) + x0 * s, y: (t.y ?? 0) + y0 * s, width: (x1 - x0) * s, height: (y1 - y0) * s };
    }
  }
}

function around(points: readonly [number, number][]): Box | undefined {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  if (xs.length === 0) return undefined;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * Mix two colours: `t` = 0 gives `from`, 1 gives `to`. Six-digit hex colours are blended;
 * any other CSS colour switches over halfway.
 */
export function mixColour(from: string, to: string, t: number): string {
  const hex = /^#[0-9a-f]{6}$/i;
  if (!hex.test(from) || !hex.test(to)) return t < 0.5 ? from : to;
  if (t <= 0) return from;
  if (t >= 1) return to;
  const channel = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mixed = [0, 1, 2].map((i) => Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * t));
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** The point `fraction` (0..1) of the way along a polyline, by length. */
export function pointAlong(points: readonly [number, number][], fraction: number): [number, number] {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]));
  let remaining = Math.min(1, Math.max(0, fraction)) * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (remaining <= length && length > 0) {
      const [x0, y0] = points[i]!;
      const [x1, y1] = points[i + 1]!;
      return [x0 + ((x1 - x0) * remaining) / length, y0 + ((y1 - y0) * remaining) / length];
    }
    remaining -= length;
  }
  return points[points.length - 1]!;
}

/** Extra attributes written onto an addressable node, keyed by Etoki id (e.g. its state). */
export type Annotate = (id: string) => Record<string, string> | undefined;

/** SVG marker id for an arrow filled with `colour` (WebKit ignores `context-stroke` inside `<marker>`). */
export const arrowMarkerId = (colour: string): string => `etoki-arrow-${colour.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

/**
 * Serialise a display list to SVG markup (no surrounding <svg>). Numbers are written
 * with fixed precision so output is byte-identical across platforms.
 */
export function toSvg(node: DisplayNode, annotate?: Annotate, arrows?: Set<string>): string {
  return write(node, annotate, arrows);
}

function write(node: DisplayNode, annotate: Annotate | undefined, arrows: Set<string> | undefined, inheritedStroke?: string, hidden = false): string {
  if (node.kind === 'art') return (node.opacity ?? 1) === 1 ? node.svg : `<g opacity="${num(node.opacity!)}">${node.svg}</g>`;
  if (node.kind === 'emblem' || node.kind === 'link') throw new Error('the engine has to turn an emblem or link into shapes (dress) before it can be written');
  const stroke = node.stroke ?? inheritedStroke;
  const nowHidden = hidden || node.opacity === 0;
  const attrs = paintAttrs(node);
  if (node.role !== undefined) attrs.unshift(['data-etoki-role', node.role]);
  if (node.id !== undefined) {
    attrs.unshift(['data-etoki-id', node.id]);
    for (const [key, value] of Object.entries(annotate?.(node.id) ?? {})) attrs.push([key, value]);
  }
  switch (node.kind) {
    case 'rect':
      return tag('rect', [['x', num(node.x)], ['y', num(node.y)], ['width', num(node.width)], ['height', num(node.height)], ...(node.radius ? [['rx', num(node.radius)] as Attr] : []), ...attrs]);
    case 'ellipse':
      return tag('ellipse', [['cx', num(node.cx)], ['cy', num(node.cy)], ['rx', num(node.rx)], ['ry', num(node.ry)], ...attrs]);
    case 'line': {
      let markerId = 'etoki-arrow';
      if (node.arrow && arrows !== undefined && stroke !== undefined) {
        if (!nowHidden) arrows.add(stroke);
        markerId = nowHidden ? 'etoki-arrow' : arrowMarkerId(stroke);
      }
      const marker: Attr[] = node.arrow ? [['marker-end', `url(#${markerId})`], ...(node.arrow === 'both' ? [['marker-start', `url(#${markerId})`] as Attr] : [])] : [];
      const fill: Attr[] = node.fill === undefined ? [['fill', 'none']] : [];
      return tag('polyline', [['points', node.points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ')], ...fill, ...marker, ...attrs]);
    }
    case 'path': {
      const { x, y, scale } = node.at ?? { x: 0, y: 0, scale: 1 };
      const placed: Attr[] = node.at === undefined ? [] : [['transform', `translate(${num(x)} ${num(y)}) scale(${num(scale)})`]];
      const width = node.strokeWidth === undefined ? [] : paintAttrs({ strokeWidth: node.strokeWidth / scale });
      const fill: Attr[] = node.fill === undefined ? [['fill', 'none']] : [];
      return tag('path', [['d', node.d], ...placed, ...fill, ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ...width, ...attrs.filter(([key]) => key !== 'stroke-width')]);
    }
    case 'text': {
      const lineHeight = node.lineHeight ?? node.fontSize * 1.25;
      const anchor = node.align ?? 'start';
      const head: Attr[] = [
        ['x', num(node.x)],
        ['y', num(node.y)],
        ['font-size', num(node.fontSize)],
        ...(node.mono === true ? [['font-family', `${MONO_FONT}, monospace`] as Attr, ['xml:space', 'preserve'] as Attr, ['style', 'font-variant-ligatures:none'] as Attr] : []),
        ...(node.tabular === true ? [['style', 'font-variant-numeric:tabular-nums'] as Attr] : []),
        ...(node.fontWeight === 600 ? [['font-weight', '600'] as Attr] : []),
        ...(anchor !== 'start' ? [['text-anchor', anchor] as Attr] : []),
        ...(node.turn ? [['transform', `rotate(${num(node.turn)} ${num(node.x)} ${num(node.y)})`] as Attr] : []),
        ...attrs,
      ];
      const body =
        node.spans !== undefined
          ? node.spans
              .map((span) => {
                const spanAttrs: Attr[] = [];
                if (span.fill !== undefined && span.fill !== node.fill) spanAttrs.push(['fill', span.fill]);
                if (span.fontWeight === 600) spanAttrs.push(['font-weight', '600']);
                return spanAttrs.length > 0 ? `<tspan${attrString(spanAttrs)}>${escape(span.text)}</tspan>` : escape(span.text);
              })
              .join('')
          : node.lines.length === 1
            ? escape(node.lines[0]!)
            : node.lines.map((line, i) => `<tspan x="${num(node.x)}" dy="${i === 0 ? 0 : num(lineHeight)}">${escape(line)}</tspan>`).join('');
      return `<text${attrString(head)}>${body}</text>`;
    }
    case 'group': {
      const t = node.transform;
      const transform: Attr[] = t && (t.x || t.y || (t.scale !== undefined && t.scale !== 1)) ? [['transform', `translate(${num(t.x ?? 0)} ${num(t.y ?? 0)})${t.scale !== undefined && t.scale !== 1 ? ` scale(${num(t.scale)})` : ''}`]] : [];
      return `<g${attrString([...transform, ...attrs])}>${node.children.map((c) => write(c, annotate, arrows, stroke, nowHidden)).join('')}</g>`;
    }
  }
}

type Attr = [string, string];

function paintAttrs(p: Paint): Attr[] {
  const attrs: Attr[] = [];
  if (p.fill !== undefined) attrs.push(['fill', p.fill]);
  if (p.stroke !== undefined) attrs.push(['stroke', p.stroke]);
  if (p.strokeWidth !== undefined) attrs.push(['stroke-width', num(p.strokeWidth)]);
  if (p.dash !== undefined && p.dash.length > 0) attrs.push(['stroke-dasharray', p.dash.map(num).join(' ')]);
  if (p.opacity !== undefined && p.opacity !== 1) attrs.push(['opacity', num(p.opacity)]);
  return attrs;
}

function tag(name: string, attrs: Attr[]): string {
  return `<${name}${attrString(attrs)}/>`;
}

function attrString(attrs: Attr[]): string {
  return attrs.map(([k, v]) => ` ${k}="${escape(v)}"`).join('');
}

/** Four decimals, trailing zeros dropped: stable and compact. */
export function num(n: number): string {
  // Snap values that would print as "-0" to zero.
  return (Math.abs(n) < 0.00005 ? 0 : n).toFixed(4).replace(/\.?0+$/, '');
}

export function escape(text: string): string {
  // Strip XML 1.0 forbidden control characters (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F, 0x7F)
  // so no Component can emit malformed SVG that fails browser decoding.
  return text
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
