/**
 * Settled-frame readability checks run by `etoki check` (and before every render).
 * Inspects the drawn display list at each Beat's settled frame in Node—no browser needed—and
 * reports small text, low contrast, overlapping text/Elements, out-of-frame text, empty Stages,
 * and duplicate Element ids.
 */
import { readFileSync } from 'node:fs';
import { MONO_ADVANCE, bounds, isWideCodePoint, mixColour, textWidth, type Box, type DisplayNode, type Text } from '../display/list.ts';
import { drawContext, drawStage, movedTransform, pictureAt } from '../frame/frame.ts';
import { settledTime, stageArea, type Scene } from '../frame/scene.ts';
import { DEFAULT_FONT, interFontFile, monoFontFile } from '../render/fonts.ts';
import type { ResolvedInstance, Stage } from '../stage/stage.ts';
import { seenOpacity } from '../stage/state.ts';
import { contrast } from '../styles/colour.ts';
import { lettersOf } from '../styles/font.ts';
import { kitOf } from '../styles/style.ts';

export interface ReadabilityResult {
  /** Exact faults that stop `check`, `render`, `snapshot`, and `preview`. */
  problems: string[];
  /** Heuristic findings (contrast, overlap) printed as suggestions by `etoki check` without blocking renders. */
  advice: string[];
}

export interface ReadabilityOptions {
  /** Element or instance keys already reported by `bandProblems` for crossing into the caption band. */
  bandReported?: ReadonlySet<string>;
  /** Instance pairs (`a\0b`, sorted) already reported by `areaProblems`. */
  areaReported?: ReadonlySet<string>;
  /** Absolute path to a custom theme font file when the project sets `theme.font` without a Style. */
  fontFile?: string;
}

interface CollectedText {
  instId: string;
  elKey: string;
  preview: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  fills: string[];
  fontSize: number;
  homeFontSize: number;
  opacity: number;
  paintOrder: number;
  hasRim: boolean;
  dimmed: boolean;
  optOutSmallText: boolean;
  optOutContrast: boolean;
  optOutOverlap: boolean;
  optOutOutOfFrame: boolean;
  isMovedShrunk: boolean;
}

interface CollectedShape {
  instId: string;
  elKey: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ground: string | undefined;
  opacity: number;
  paintOrder: number;
  /** True when the shape's bounds exactly match its painted region (`rect`, `ellipse`, `art`). False for `path`/`line` where bbox may overestimate fill. */
  exact: boolean;
  /** True when the shape is effectively opaque (`alpha * opacity >= 0.99`). */
  opaque: boolean;
  optOutOverlap: boolean;
}

interface CollectedPicture {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  paintOrder: number;
}

const MIN_FONT_1080 = 24;
const MIN_CONTRAST = 3.0;
const OVERLAP_TOL = 4;
const EDGE_TOL = 2;
const UNKNOWN_LETTER = 0.6;

/** All 148 standard CSS Color Level 4 named colours (lowercase -> 6-digit hex). */
const NAMED_COLOURS: Readonly<Record<string, string>> = {
  aliceblue: '#f0f8ff',
  antiquewhite: '#faebd7',
  aqua: '#00ffff',
  aquamarine: '#7fffd4',
  azure: '#f0ffff',
  beige: '#f5f5dc',
  bisque: '#ffe4c4',
  black: '#000000',
  blanchedalmond: '#ffebcd',
  blue: '#0000ff',
  blueviolet: '#8a2be2',
  brown: '#a52a2a',
  burlywood: '#deb887',
  cadetblue: '#5f9ea0',
  chartreuse: '#7fff00',
  chocolate: '#d2691e',
  coral: '#ff7f50',
  cornflowerblue: '#6495ed',
  cornsilk: '#fff8dc',
  crimson: '#dc143c',
  cyan: '#00ffff',
  darkblue: '#00008b',
  darkcyan: '#008b8b',
  darkgoldenrod: '#b8860b',
  darkgray: '#a9a9a9',
  darkgreen: '#006400',
  darkgrey: '#a9a9a9',
  darkkhaki: '#bdb76b',
  darkmagenta: '#8b008b',
  darkolivegreen: '#556b2f',
  darkorange: '#ff8c00',
  darkorchid: '#9932cc',
  darkred: '#8b0000',
  darksalmon: '#e9967a',
  darkseagreen: '#8fbc8f',
  darkslateblue: '#483d8b',
  darkslategray: '#2f4f4f',
  darkslategrey: '#2f4f4f',
  darkturquoise: '#00ced1',
  darkviolet: '#9400d3',
  deeppink: '#ff1493',
  deepskyblue: '#00bfff',
  dimgray: '#696969',
  dimgrey: '#696969',
  dodgerblue: '#1e90ff',
  firebrick: '#b22222',
  floralwhite: '#fffaf0',
  forestgreen: '#228b22',
  fuchsia: '#ff00ff',
  gainsboro: '#dcdcdc',
  ghostwhite: '#f8f8ff',
  gold: '#ffd700',
  goldenrod: '#daa520',
  gray: '#808080',
  green: '#008000',
  greenyellow: '#adff2f',
  grey: '#808080',
  honeydew: '#f0fff0',
  hotpink: '#ff69b4',
  indianred: '#cd5c5c',
  indigo: '#4b0082',
  ivory: '#fffff0',
  khaki: '#f0e68c',
  lavender: '#e6e6fa',
  lavenderblush: '#fff0f5',
  lawngreen: '#7cfc00',
  lemonchiffon: '#fffacd',
  lightblue: '#add8e6',
  lightcoral: '#f08080',
  lightcyan: '#e0ffff',
  lightgoldenrodyellow: '#fafad2',
  lightgray: '#d3d3d3',
  lightgreen: '#90ee90',
  lightgrey: '#d3d3d3',
  lightpink: '#ffb6c1',
  lightsalmon: '#ffa07a',
  lightseagreen: '#20b2aa',
  lightskyblue: '#87cefa',
  lightslategray: '#778899',
  lightslategrey: '#778899',
  lightsteelblue: '#b0c4de',
  lightyellow: '#ffffe0',
  lime: '#00ff00',
  limegreen: '#32cd32',
  linen: '#faf0e6',
  magenta: '#ff00ff',
  maroon: '#800000',
  mediumaquamarine: '#66cdaa',
  mediumblue: '#0000cd',
  mediumorchid: '#ba55d3',
  mediumpurple: '#9370db',
  mediumseagreen: '#3cb371',
  mediumslateblue: '#7b68ee',
  mediumspringgreen: '#00fa9a',
  mediumturquoise: '#48d1cc',
  mediumvioletred: '#c71585',
  midnightblue: '#191970',
  mintcream: '#f5fffa',
  mistyrose: '#ffe4e1',
  moccasin: '#ffe4b5',
  navajowhite: '#ffdead',
  navy: '#000080',
  oldlace: '#fdf5e6',
  olive: '#808000',
  olivedrab: '#6b8e23',
  orange: '#ffa500',
  orangered: '#ff4500',
  orchid: '#da70d6',
  palegoldenrod: '#eee8aa',
  palegreen: '#98fb98',
  paleturquoise: '#afeeee',
  palevioletred: '#db7093',
  papayawhip: '#ffefd5',
  peachpuff: '#ffdab9',
  peru: '#cd853f',
  pink: '#ffc0cb',
  plum: '#dda0dd',
  powderblue: '#b0e0e6',
  purple: '#800080',
  rebeccapurple: '#663399',
  red: '#ff0000',
  rosybrown: '#bc8f8f',
  royalblue: '#4169e1',
  saddlebrown: '#8b4513',
  salmon: '#fa8072',
  sandybrown: '#f4a460',
  seagreen: '#2e8b57',
  seashell: '#fff5ee',
  sienna: '#a0522d',
  silver: '#c0c0c0',
  skyblue: '#87ceeb',
  slateblue: '#6a5acd',
  slategray: '#708090',
  slategrey: '#708090',
  snow: '#fffafa',
  springgreen: '#00ff7f',
  steelblue: '#4682b4',
  tan: '#d2b48c',
  teal: '#008080',
  thistle: '#d8bfd8',
  tomato: '#ff6347',
  turquoise: '#40e0d0',
  violet: '#ee82ee',
  wheat: '#f5deb3',
  white: '#ffffff',
  whitesmoke: '#f5f5f5',
  yellow: '#ffff00',
  yellowgreen: '#9acd32',
};

const toHexByte = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');

function hslToHex(hDeg: number, sPct: number, lPct: number): string {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.min(1, Math.max(0, sPct / 100));
  const l = Math.min(1, Math.max(0, lPct / 100));
  if (s === 0) {
    const b = toHexByte(l * 255);
    return `#${b}${b}${b}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return `#${toHexByte(hue2rgb(h + 1 / 3) * 255)}${toHexByte(hue2rgb(h) * 255)}${toHexByte(hue2rgb(h - 1 / 3) * 255)}`;
}

/** Parse a CSS colour string into 6-digit `#rrggbb` + alpha (0..1), or undefined for `none`/gradients/unknown. */
function parseColour(raw: string): { hex: string; alpha: number } | undefined {
  const s = raw.trim().toLowerCase();
  if (s === '' || s === 'none' || s.startsWith('url(')) return undefined;
  if (s === 'transparent') return { hex: '#000000', alpha: 0 };
  if (s in NAMED_COLOURS) return { hex: NAMED_COLOURS[s]!, alpha: 1 };
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return { hex: `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`, alpha: 1 };
  }
  if (/^#[0-9a-f]{4}$/.test(s)) {
    return { hex: `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`, alpha: parseInt(`${s[4]}${s[4]}`, 16) / 255 };
  }
  if (/^#[0-9a-f]{6}$/.test(s)) {
    return { hex: s, alpha: 1 };
  }
  if (/^#[0-9a-f]{8}$/.test(s)) {
    return { hex: s.slice(0, 7), alpha: parseInt(s.slice(7, 9), 16) / 255 };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(s);
  if (rgb) {
    const hex = `#${toHexByte(Number(rgb[1]))}${toHexByte(Number(rgb[2]))}${toHexByte(Number(rgb[3]))}`;
    const alpha = rgb[4] === undefined ? 1 : Math.min(1, Math.max(0, Number(rgb[4]) / (rgb[5] === '%' ? 100 : 1)));
    return { hex, alpha };
  }
  const hsl = /^hsla?\(\s*(-?[\d.]+)(deg|rad|grad|turn)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(s);
  if (hsl) {
    const angle = Number(hsl[1]);
    const unit = hsl[2] ?? 'deg';
    const deg = unit === 'rad' ? (angle * 180) / Math.PI : unit === 'grad' ? angle * 0.9 : unit === 'turn' ? angle * 360 : angle;
    const hex = hslToHex(deg, Number(hsl[3]), Number(hsl[4]));
    const alpha = hsl[5] === undefined ? 1 : Math.min(1, Math.max(0, Number(hsl[5]) / (hsl[6] === '%' ? 100 : 1)));
    return { hex, alpha };
  }
  return undefined;
}

const ASCII_PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '·–—’“”…';
const fontCache = new Map<string, { buf: Buffer; widths: Map<string, number> } | null>();

function fontAdvances(filePath: string, text: string): Map<string, number> | undefined {
  let entry = fontCache.get(filePath);
  if (entry === undefined) {
    try {
      const buf = readFileSync(filePath);
      const initial = lettersOf(buf, ASCII_PRINTABLE);
      entry = { buf, widths: new Map(Object.entries(initial)) };
    } catch {
      entry = null;
    }
    fontCache.set(filePath, entry);
  }
  if (entry === null) return undefined;
  const missing: string[] = [];
  for (const ch of text) {
    if (!entry.widths.has(ch)) missing.push(ch);
  }
  if (missing.length > 0) {
    try {
      const extra = lettersOf(entry.buf, missing);
      for (const ch of missing) entry.widths.set(ch, extra[ch] ?? UNKNOWN_LETTER);
    } catch {
      for (const ch of missing) entry.widths.set(ch, UNKNOWN_LETTER);
    }
  }
  return entry.widths;
}

function previewText(lines: readonly string[]): string {
  const joined = lines.map((l) => l.trim()).filter(Boolean).join(' ');
  return joined.length <= 40 ? joined : `${joined.slice(0, 37)}...`;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

function intersects(x0: number, y0: number, x1: number, y1: number, box: Box): boolean {
  return x1 >= box.x && x0 <= box.x + box.width && y1 >= box.y && y0 <= box.y + box.height;
}

function covers(shape: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): boolean {
  return x >= shape.x0 && x <= shape.x1 && y >= shape.y0 && y <= shape.y1;
}

function transformBox(box: Box, tx: number, ty: number, scale: number) {
  return {
    x0: tx + box.x * scale,
    y0: ty + box.y * scale,
    x1: tx + (box.x + box.width) * scale,
    y1: ty + (box.y + box.height) * scale,
  };
}

/**
 * Width of one already-dressed line of text. In a Style, `dress()` has already applied
 * casing, fit-scaling, and `look.size`/`look.headingSize` to `node.fontSize`, so we sum
 * the font's letter fractions times `node.fontSize` directly. Without a Style, we use
 * the real Inter (or custom `fontFile`) glyph advances instead of the flat 0.55 em estimate.
 */
function sumAdvances(line: string, lookup: (ch: string) => number): number {
  let sum = 0;
  for (const ch of line) sum += lookup(ch);
  return sum;
}

function dressedLineWidth(line: string, node: Text, scene: Scene, fontFile?: string): number {
  if (node.mono === true) {
    const advances = fontAdvances(monoFontFile(node.fontWeight === 600 ? 700 : 400), line);
    const fallback = (ch: string) => (isWideCodePoint(ch.codePointAt(0)!) ? 1.0 : MONO_ADVANCE);
    return sumAdvances(line, (ch) => advances?.get(ch) ?? fallback(ch)) * node.fontSize;
  }
  const style = scene.style;
  if (style !== undefined) {
    const letters = node.fontWeight === 600 ? style.letters.heading : style.letters.body;
    return sumAdvances(line, (ch) => letters[ch] ?? UNKNOWN_LETTER) * node.fontSize;
  }
  const weight: 400 | 600 = node.fontWeight === 600 ? 600 : 400;
  const path = scene.theme.font !== DEFAULT_FONT && fontFile !== undefined ? fontFile : interFontFile(weight);
  const advances = fontAdvances(path, line);
  if (advances === undefined) return textWidth(line, node.fontSize, node.fontWeight);
  return sumAdvances(line, (ch) => advances.get(ch) ?? UNKNOWN_LETTER) * node.fontSize;
}

/** Ink-tight bounding box of a dressed `Text` node in Stage coordinates. */
function textInkBox(node: Text, scene: Scene, tx: number, ty: number, scale: number, fontFile?: string) {
  const w = Math.max(0, ...node.lines.map((line) => dressedLineWidth(line, node, scene, fontFile)));
  const align = node.align ?? 'start';
  const lx0 = align === 'middle' ? node.x - w / 2 : align === 'end' ? node.x - w : node.x;
  const lineHeight = node.lineHeight ?? node.fontSize * 1.25;
  const top = node.y - node.fontSize * 0.72;
  const last = node.lines.at(-1) ?? '';
  const descent = /[gjpqy,;()[\]{}|_]/.test(last) ? node.fontSize * 0.2 : node.fontSize * 0.04;
  const bottom = node.y + lineHeight * (node.lines.length - 1) + descent;
  let x0 = lx0;
  let y0 = top;
  let x1 = lx0 + w;
  let y1 = bottom;
  if (node.turn) {
    const rad = (node.turn * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const corners: [number, number][] = [
      [lx0, top],
      [lx0 + w, top],
      [lx0 + w, bottom],
      [lx0, bottom],
    ];
    const rotated = corners.map(([px, py]) => {
      const dx = px - node.x;
      const dy = py - node.y;
      return [node.x + dx * cos - dy * sin, node.y + dx * sin + dy * cos] as const;
    });
    x0 = Math.min(...rotated.map((p) => p[0]));
    y0 = Math.min(...rotated.map((p) => p[1]));
    x1 = Math.max(...rotated.map((p) => p[0]));
    y1 = Math.max(...rotated.map((p) => p[1]));
  }
  return transformBox({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, tx, ty, scale);
}

/** Count declared Element `node.id` occurrences in a Component's raw display list, skipping completely invisible branches. */
function countRawIds(node: DisplayNode, declared: ReadonlySet<string>, counts: Map<string, number>): void {
  if (node.opacity === 0) return;
  if (node.id !== undefined && declared.has(node.id)) counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
  if (node.kind === 'group') {
    for (const child of node.children) countRawIds(child, declared, counts);
  }
}

function isRimPair(prev: DisplayNode | undefined, cur: Text): boolean {
  return (
    prev?.kind === 'text' &&
    prev.decorative === true &&
    prev.stroke !== undefined &&
    prev.x === cur.x &&
    prev.y === cur.y &&
    prev.lines.length === cur.lines.length &&
    prev.lines.every((line, i) => line === cur.lines[i])
  );
}

/** Inspect every Beat's settled frame and return readability problems (errors) and advice (suggestions). */
export function readabilityProblems(scene: Scene, stage: Stage, options: ReadabilityOptions = {}): ReadabilityResult {
  const problems: string[] = [];
  const advice: string[] = [];
  const reportedDup = new Set<string>();
  const reportedSmall = new Set<string>();
  const reportedContrast = new Set<string>();
  const reportedOutOfFrame = new Set<string>();
  const reportedOverlap = new Set<string>();
  const bandReported = options.bandReported;
  const areaReported = options.areaReported;
  const fontFile = options.fontFile;

  // 1. Static duplicate Element declarations (cannot be opted out).
  for (const inst of stage.instances) {
    const counts = new Map<string, number>();
    for (const el of inst.elements) counts.set(el.id, (counts.get(el.id) ?? 0) + 1);
    for (const [id, count] of counts) {
      if (count > 1) {
        problems.push(`stage "${inst.id}": Element id "${id}" is declared ${count} times by Component "${inst.component.type}"; every Element id must be unique`);
      }
    }
  }

  const area = stageArea(scene.output);
  const kit = kitOf(scene);
  const frameScale = Math.min(scene.output.width, scene.output.height) / 1080;
  const minFont = MIN_FONT_1080 * frameScale;
  const overlapTol = OVERLAP_TOL * frameScale;
  const edgeTol = EDGE_TOL * frameScale;

  for (const chapter of scene.timeline.chapters) {
    for (const beat of chapter.beats) {
      const time = settledTime(beat, scene.output.fps);
      const boxes = new Map<string, Box>();
      const dressedNodes = drawStage(scene, stage, time, boxes);
      const view = stage.cameraAt(time, area, (key) => boxes.get(key));
      const focusTarget = stage.focusAt(time);
      const cameraScale = area.width / Math.max(view.width, 1e-6);
      const cameraZoomed =
        Math.abs(view.x - area.x) > 0.5 ||
        Math.abs(view.y - area.y) > 0.5 ||
        Math.abs(view.width - area.width) > 0.5 ||
        Math.abs(view.height - area.height) > 0.5;

      let hasVisibleDrawing = false;
      let paintOrder = 0;
      const texts: CollectedText[] = [];
      const shapes: CollectedShape[] = [];
      const pictures: CollectedPicture[] = [];

      const checkRuntimeDuplicates = (inst: ResolvedInstance) => {
        const declared = new Set(inst.elements.map((e) => e.id));
        if (declared.size === 0) return;
        const raw = inst.component.draw(drawContext(scene, stage, inst, time));
        const counts = new Map<string, number>();
        countRawIds(raw, declared, counts);
        for (const [id, count] of counts) {
          if (count <= 1) continue;
          const dupKey = `${inst.id}:${id}`;
          if (reportedDup.has(dupKey)) continue;
          reportedDup.add(dupKey);
          problems.push(`beat "${beat.id}": "${inst.id}" draws Element id "${id}" ${count} times; every Element id in a Component must be unique`);
        }
      };

      stage.instances.forEach((inst, i) => {
        const instState = stage.stateAt(inst.id, time);
        const instOpacity = seenOpacity(instState);
        if (instOpacity <= 0) return;

        // Surface instances live on their host's picture, not on the Stage directly,
        // but we still check them for duplicate Element ids.
        checkRuntimeDuplicates(inst);
        if (inst.on !== undefined) return;

        const moved = movedTransform(scene, stage, inst, time);
        const isMovedShrunk = moved !== undefined && moved.scale < 1;
        const moveScale = moved?.scale ?? 1;
        const unchecked = new Set(inst.component.unchecked ?? []);
        const optOutSmallText = unchecked.has('smallText');
        const optOutContrast = unchecked.has('contrast');
        const optOutOverlap = unchecked.has('overlap');
        const optOutOutOfFrame = unchecked.has('outOfFrame');

        const pic = pictureAt(scene, stage, inst, time);
        if (pic !== undefined) {
          const picBox = moved === undefined ? pic.box : { x: moved.x + pic.box.x * moved.scale, y: moved.y + pic.box.y * moved.scale, width: pic.box.width * moved.scale, height: pic.box.height * moved.scale };
          const tbox = transformBox(picBox, 0, 0, 1);
          if (intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
          pictures.push({ ...tbox, paintOrder: paintOrder++ });
        }

        const walk = (
          node: DisplayNode,
          elKey: string,
          parentOpacity: number,
          inheritedFill: string | undefined,
          inheritedStroke: string | undefined,
          tx: number,
          ty: number,
          scale: number,
          decorative: boolean,
          parentDimmed: boolean,
          hasRim: boolean,
        ) => {
          const op = parentOpacity * (node.opacity ?? 1);
          if (op <= 0) return;

          const curKey = node.id ?? elKey;
          const dimmed = node.id !== undefined ? stage.stateAt(node.id, time).dim > 0 : parentDimmed;

          if (node.kind === 'group') {
            const t = node.transform;
            const ns = scale * (t?.scale ?? 1);
            const nx = tx + (t?.x ?? 0) * scale;
            const ny = ty + (t?.y ?? 0) * scale;
            const isDec = decorative || node.decorative === true;
            const nextFill = node.fill ?? inheritedFill;
            const nextStroke = node.stroke ?? inheritedStroke;
            const groupDimmed = dimmed || node.dimmed === true;
            node.children.forEach((child, idx) => {
              const rim = child.kind === 'text' && isRimPair(node.children[idx - 1], child);
              walk(child, curKey, op, nextFill, nextStroke, nx, ny, ns, isDec, groupDimmed, rim);
            });
            return;
          }

          const order = paintOrder++;

          if (node.kind === 'text') {
            const blank = node.lines.every((l) => l.trim() === '');
            if (blank) return;
            const effectiveFill = node.fill ?? inheritedFill ?? '#000000';
            const effectiveStroke = node.stroke ?? inheritedStroke;
            const parsedFill = parseColour(effectiveFill);
            const hasVisibleFill = effectiveFill !== 'none' && (parsedFill === undefined || parsedFill.alpha > 0);
            const hasVisibleStroke = effectiveStroke !== undefined && effectiveStroke !== 'none';
            if (!hasVisibleFill && !hasVisibleStroke) return;
            const box = textInkBox(node, scene, tx, ty, scale, fontFile);
            if (intersects(box.x0, box.y0, box.x1, box.y1, view)) hasVisibleDrawing = true;
            if (decorative || node.decorative === true) return;
            const drawnSize = node.fontSize * scale;
            const fills: string[] = [];
            if (node.spans !== undefined && node.spans.length > 0) {
              for (const span of node.spans) {
                if (span.text.trim() === '') continue;
                const spanFill = span.fill ?? effectiveFill;
                if (spanFill !== 'none' && !fills.includes(spanFill)) fills.push(spanFill);
              }
            } else if (effectiveFill !== 'none') {
              fills.push(effectiveFill);
            }
            texts.push({
              instId: inst.id,
              elKey: curKey,
              preview: previewText(node.lines),
              ...box,
              fills,
              fontSize: drawnSize,
              homeFontSize: drawnSize / moveScale,
              opacity: op,
              paintOrder: order,
              hasRim,
              dimmed,
              optOutSmallText,
              optOutContrast,
              optOutOverlap,
              optOutOutOfFrame,
              isMovedShrunk,
            });
            return;
          }

          if (node.kind === 'art') {
            if (node.svg === '') return;
            const tbox = transformBox(node.box, tx, ty, scale);
            if (intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) hasVisibleDrawing = true;
            if (node.ground !== undefined && tbox.x1 > tbox.x0 && tbox.y1 > tbox.y0) {
              const parsed = parseColour(node.ground);
              const effOp = (parsed?.alpha ?? 1) * op;
              if (effOp > 0.1) {
                shapes.push({
                  instId: inst.id,
                  elKey: curKey,
                  ...tbox,
                  ground: node.ground,
                  opacity: op,
                  paintOrder: order,
                  exact: true,
                  opaque: parsed !== undefined && effOp >= 0.99,
                  optOutOverlap,
                });
              }
            }
            return;
          }

          const rawBox = bounds(node);
          if (rawBox === undefined) return;
          const tbox = transformBox(rawBox, tx, ty, scale);

          if (node.kind === 'line' || node.kind === 'path') {
            const hasGeometry = node.kind === 'line' ? node.points.length >= 2 : node.d.trim() !== '';
            if (!hasGeometry) return;
            // `toSvg()` explicitly writes `fill="none"` on lines and paths when `node.fill` is undefined.
            const effectiveFill = node.fill ?? 'none';
            const effectiveStroke = node.stroke ?? inheritedStroke;
            const hasFill = effectiveFill !== 'none';
            const hasStroke = effectiveStroke !== undefined && effectiveStroke !== 'none';
            const parsed = hasFill ? parseColour(effectiveFill) : undefined;
            const effOp = hasFill ? (parsed?.alpha ?? 1) * op : 0;
            if (((hasFill && (parsed === undefined || effOp > 0)) || hasStroke) && intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) {
              hasVisibleDrawing = true;
            }
            if (hasFill && tbox.x1 > tbox.x0 && tbox.y1 > tbox.y0 && (parsed === undefined || effOp > 0.1)) {
              shapes.push({
                instId: inst.id,
                elKey: curKey,
                ...tbox,
                ground: effectiveFill,
                opacity: op,
                paintOrder: order,
                exact: false,
                opaque: false,
                optOutOverlap,
              });
            }
            return;
          }

          if (node.kind === 'rect' || node.kind === 'ellipse') {
            // `toSvg()` does not default `fill` to `none` on rect/ellipse, so SVG defaults to black when uninherited.
            const effectiveFill = node.fill ?? inheritedFill ?? '#000000';
            const effectiveStroke = node.stroke ?? inheritedStroke;
            const hasFill = effectiveFill !== 'none';
            const hasStroke = effectiveStroke !== undefined && effectiveStroke !== 'none';
            const parsed = hasFill ? parseColour(effectiveFill) : undefined;
            const effOp = hasFill ? (parsed?.alpha ?? 1) * op : 0;
            if (((hasFill && (parsed === undefined || effOp > 0)) || hasStroke) && intersects(tbox.x0, tbox.y0, tbox.x1, tbox.y1, view)) {
              hasVisibleDrawing = true;
            }
            if (hasFill && tbox.x1 > tbox.x0 && tbox.y1 > tbox.y0 && (parsed === undefined || effOp > 0.1)) {
              shapes.push({
                instId: inst.id,
                elKey: curKey,
                ...tbox,
                ground: effectiveFill,
                opacity: op,
                paintOrder: order,
                exact: true,
                opaque: parsed !== undefined && effOp >= 0.99,
                optOutOverlap,
              });
            }
          }
        };

        const root = dressedNodes[i]!;
        walk(root, inst.id, 1, undefined, undefined, 0, 0, 1, false, false, false);
      });

      // 2. Empty Stage check.
      if (!hasVisibleDrawing) {
        problems.push(
          `beat "${beat.id}": the Stage is empty at the end of the Beat; show a Component or Element (set visible: true or add an appear Cue) so the viewer does not pause on a blank frame`,
        );
        continue;
      }

      // 3. Small text, low contrast, and out-of-frame checks.
      const defaultBg = parseColour(scene.theme.background)?.hex ?? '#ffffff';
      for (const tx of texts) {
        const inView = intersects(tx.x0, tx.y0, tx.x1, tx.y1, view);

        if (inView && !tx.optOutSmallText) {
          const effectiveSize = tx.isMovedShrunk ? tx.homeFontSize : tx.fontSize * cameraScale;
          if (effectiveSize < minFont - 0.05) {
            const key = `${tx.elKey}:${tx.preview}`;
            if (!reportedSmall.has(key)) {
              reportedSmall.add(key);
              problems.push(
                `beat "${beat.id}": "${tx.elKey}" draws text "${tx.preview}" at ${effectiveSize.toFixed(1)} px (minimum readable size is ${Math.round(minFont)} px for ${scene.output.width}×${scene.output.height}); use fewer items, shorter labels, or a larger "area" (or increase fontSize in the Component)`,
              );
            }
          }
        }

        if (inView && !tx.optOutContrast && !tx.dimmed && tx.fills.length > 0) {
          let behind = defaultBg;
          let skipContrast = false;
          if (tx.hasRim) {
            behind = parseColour(kit.look.paper)?.hex ?? defaultBg;
          } else {
            const cx = (tx.x0 + tx.x1) / 2;
            const cy = (tx.y0 + tx.y1) / 2;
            let unknownBackingOrder = -1;
            let knownOpaqueOrder = -1;
            for (const pic of pictures) {
              if (pic.paintOrder < tx.paintOrder && covers(pic, cx, cy) && pic.paintOrder > unknownBackingOrder) {
                unknownBackingOrder = pic.paintOrder;
              }
            }
            for (const sh of shapes) {
              if (sh.paintOrder >= tx.paintOrder || sh.ground === undefined || !covers(sh, cx, cy)) continue;
              if (!sh.exact) {
                unknownBackingOrder = Math.max(unknownBackingOrder, sh.paintOrder);
                continue;
              }
              const parsedBg = parseColour(sh.ground);
              if (parsedBg === undefined) {
                unknownBackingOrder = Math.max(unknownBackingOrder, sh.paintOrder);
                continue;
              }
              const eff = parsedBg.alpha * sh.opacity;
              behind = mixColour(behind, parsedBg.hex, eff);
              if (eff >= 0.99) knownOpaqueOrder = sh.paintOrder;
            }
            skipContrast = unknownBackingOrder > knownOpaqueOrder;
          }
          if (!skipContrast) {
            let worstRatio = Infinity;
            for (const fillColour of tx.fills) {
              const parsedFg = parseColour(fillColour);
              if (parsedFg === undefined) continue;
              const fg = mixColour(behind, parsedFg.hex, parsedFg.alpha * tx.opacity);
              const ratio = contrast(fg, behind);
              if (ratio < worstRatio) worstRatio = ratio;
            }
            if (worstRatio < MIN_CONTRAST - 0.01) {
              const key = `${tx.elKey}:${tx.preview}`;
              if (!reportedContrast.has(key)) {
                reportedContrast.add(key);
                advice.push(
                  `beat "${beat.id}": "${tx.elKey}" draws text "${tx.preview}" with low contrast (${worstRatio.toFixed(2)}:1 against ${behind}, minimum is ${MIN_CONTRAST.toFixed(1)}:1); change the project theme or Style colours (or use a higher-contrast fill or backing in the Component)`,
                );
              }
            }
          }
        }

        if (!tx.optOutOutOfFrame) {
          if (!cameraZoomed) {
            const edges: [string, number][] = [
              ['left', area.x - tx.x0],
              ['top', area.y - tx.y0],
              ['right', tx.x1 - (area.x + area.width)],
              ['bottom', bandReported?.has(tx.elKey) || bandReported?.has(tx.instId) ? 0 : tx.y1 - (area.y + area.height)],
            ];
            const [edge, overshoot] = edges.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
            if (overshoot > edgeTol) {
              const key = `${tx.elKey}:${tx.preview}:${edge}`;
              if (!reportedOutOfFrame.has(key)) {
                reportedOutOfFrame.add(key);
                problems.push(
                  `beat "${beat.id}": "${tx.elKey}" draws text "${tx.preview}" outside the Stage (${Math.round(overshoot)} px past the ${edge} edge); shorten the text, give the Component a larger "area", or adjust its position`,
                );
              }
            }
          } else if (inView && focusTarget !== undefined && (tx.elKey === focusTarget || tx.elKey.startsWith(`${focusTarget}.`))) {
            const bottomAlreadyReported = (bandReported?.has(tx.elKey) || bandReported?.has(tx.instId)) && Math.abs(view.y + view.height - (area.y + area.height)) < 1;
            const edges: [string, number][] = [
              ['left', (view.x - tx.x0) * cameraScale],
              ['top', (view.y - tx.y0) * cameraScale],
              ['right', (tx.x1 - (view.x + view.width)) * cameraScale],
              ['bottom', bottomAlreadyReported ? 0 : (tx.y1 - (view.y + view.height)) * cameraScale],
            ];
            const [edge, overshoot] = edges.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
            if (overshoot > edgeTol) {
              const key = `${tx.elKey}:${tx.preview}:cam:${edge}`;
              if (!reportedOutOfFrame.has(key)) {
                reportedOutOfFrame.add(key);
                problems.push(
                  `beat "${beat.id}": "${tx.elKey}" draws text "${tx.preview}" cut off by the camera (${Math.round(overshoot)} px past the ${edge} edge of the focused view); focus on a wider target or shorten the text`,
                );
              }
            }
          }
        }
      }

      // 4. Text-vs-text overlaps.
      for (let i = 0; i < texts.length; i++) {
        const a = texts[i]!;
        if (a.optOutOverlap || !intersects(a.x0, a.y0, a.x1, a.y1, view)) continue;
        for (let j = i + 1; j < texts.length; j++) {
          const b = texts[j]!;
          if (b.optOutOverlap || !intersects(b.x0, b.y0, b.x1, b.y1, view)) continue;
          if (a.instId !== b.instId && areaReported?.has(pairKey(a.instId, b.instId))) continue;
          const ix0 = Math.max(a.x0, b.x0);
          const iy0 = Math.max(a.y0, b.y0);
          const ix1 = Math.min(a.x1, b.x1);
          const iy1 = Math.min(a.y1, b.y1);
          const ox = (ix1 - ix0) * cameraScale;
          const oy = (iy1 - iy0) * cameraScale;
          if (ox <= overlapTol || oy <= overlapTol) continue;
          const [lo, hi] = a.paintOrder < b.paintOrder ? [a.paintOrder, b.paintOrder] : [b.paintOrder, a.paintOrder];
          const occluded = shapes.some(
            (sh) =>
              sh.exact &&
              sh.opaque &&
              lo < sh.paintOrder &&
              sh.paintOrder < hi &&
              sh.x0 <= ix0 + 1 &&
              sh.y0 <= iy0 + 1 &&
              sh.x1 >= ix1 - 1 &&
              sh.y1 >= iy1 - 1,
          );
          if (occluded) continue;
          const pair = [`${a.elKey}:${a.preview}`, `${b.elKey}:${b.preview}`].sort().join('||');
          if (reportedOverlap.has(pair)) continue;
          reportedOverlap.add(pair);
          advice.push(
            `beat "${beat.id}": text "${a.preview}" (in "${a.elKey}") overlaps text "${b.preview}" (in "${b.elKey}") by ${Math.round(ox)}×${Math.round(oy)} px; use shorter labels, fewer items, or a larger "area" (or adjust positions in the Component)`,
          );
        }
      }

      // 5. Text-vs-shape overlaps.
      for (const tx of texts) {
        if (tx.optOutOverlap || !intersects(tx.x0, tx.y0, tx.x1, tx.y1, view)) continue;
        for (const sh of shapes) {
          if (tx.instId !== sh.instId && areaReported?.has(pairKey(tx.instId, sh.instId))) continue;
          // Allow same-Element shapes behind the text, but flag shapes painted over it.
          if ((tx.elKey === sh.elKey && sh.paintOrder < tx.paintOrder) || sh.optOutOverlap) continue;
          // A shape drawn behind the text that completely encloses it is a background container (e.g. a lane band).
          const encloses = sh.paintOrder < tx.paintOrder && sh.x0 <= tx.x0 + 2 && sh.y0 <= tx.y0 + 2 && sh.x1 >= tx.x1 - 2 && sh.y1 >= tx.y1 - 2;
          if (encloses) continue;
          const ox = (Math.min(tx.x1, sh.x1) - Math.max(tx.x0, sh.x0)) * cameraScale;
          const oy = (Math.min(tx.y1, sh.y1) - Math.max(tx.y0, sh.y0)) * cameraScale;
          if (ox <= overlapTol || oy <= overlapTol) continue;
          const key = `sh::${tx.elKey}:${tx.preview}::${sh.elKey}`;
          if (reportedOverlap.has(key)) continue;
          reportedOverlap.add(key);
          advice.push(
            `beat "${beat.id}": text "${tx.preview}" (in "${tx.elKey}") overlaps Element "${sh.elKey}" by ${Math.round(ox)}×${Math.round(oy)} px; use shorter labels or give each Element more room`,
          );
        }
      }
    }
  }

  return { problems, advice };
}
