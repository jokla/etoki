/** Every icon is drawn from plain shapes in a 100 x 100 box, so it scales and exports like any other shape. */
import { mixColour, type DisplayNode, type Theme } from 'etoki';

export interface Tone { base: string; soft: string; deep: string }
export type ToneName = 'blue' | 'coral' | 'violet' | 'teal' | 'amber' | 'grey';
/** The colours of a project, by the names the scenes give them; `ink` is for what is dark in any tone. */
export type Tones = Record<ToneName, Tone> & { ink: string; paper: string };

/** In a project without a Style. */
const OWN: Record<ToneName, string> = { blue: '#2457d6', teal: '#0f9d8a', amber: '#f2a516', coral: '#f0603f', violet: '#7c4ddb', grey: '#8a94aa' };
/** Which of a Style's five tones each name stands for. */
const BY_NUMBER: ToneName[] = ['blue', 'teal', 'amber', 'coral', 'violet'];

/** What the names mean here: the Style's tones, if the project has one. */
export function tonesOf({ ink, background: paper }: Theme, styled: readonly string[] | undefined): Tones {
  const tone = (base: string): Tone => ({ base, soft: mixColour(base, paper, 0.84), deep: mixColour(base, ink, 0.4) });
  const named = Object.fromEntries(Object.entries(OWN).map(([name, colour]) => [name, tone(styled?.[BY_NUMBER.indexOf(name as ToneName)] ?? (styled ? mixColour(ink, paper, 0.5) : colour))])) as Record<ToneName, Tone>;
  return { ...named, ink, paper };
}

const WHITE = '#ffffff';
/** Lines of text too small to read. */
const LINES = '#c3cbdc';
const SKIN = '#f6c7a3';
type Pt = [number, number];

/** Its outline is a shape of its own: a Style draws a filled box its own way, without one. */
export function rect(x: number, y: number, width: number, height: number, radius: number, fill: string, { opacity, ...line }: { stroke?: string; strokeWidth?: number; opacity?: number } = {}): DisplayNode {
  const box = { kind: 'rect', x, y, width, height, radius } as const;
  if (line.stroke === undefined) return { ...box, fill, ...(opacity !== undefined ? { opacity } : {}) };
  return { kind: 'group', children: [{ ...box, fill }, { ...box, fill: 'none', ...line }], ...(opacity !== undefined ? { opacity } : {}) };
}
const dot = (cx: number, cy: number, r: number, fill: string, more: object = {}): DisplayNode => ({ kind: 'ellipse', cx, cy, rx: r, ry: r, fill, ...more });
const line = (points: Pt[], stroke: string, strokeWidth: number): DisplayNode => ({ kind: 'line', points, stroke, strokeWidth });
const shape = (points: Pt[], fill: string): DisplayNode => ({ kind: 'line', points: [...points, points[0]!], fill });
const words = (x: number, y: number, text: string, fontSize: number, fill: string, align: 'start' | 'middle' = 'middle'): DisplayNode => ({ kind: 'text', x, y, lines: [text], fontSize, fontWeight: 600, align, fill });
const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 24): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const part = (p: number, from: number, to: number) => Math.min(1, Math.max(0, (p - from) / (to - from)));

function playMark(cx: number, cy: number, r: number, tone: Tone): DisplayNode[] {
  return [dot(cx, cy, r, tone.base), shape([[cx - r * 0.32, cy - r * 0.48], [cx - r * 0.32, cy + r * 0.48], [cx + r * 0.52, cy]], WHITE)];
}

/** A small picture of a diagram, as an explainer shows one. */
function miniDiagram(x: number, y: number, w: number, h: number, all: Tones): DisplayNode[] {
  const b = w * 0.26, bh = h * 0.42, my = y + h / 2;
  return [
    line([[x + b, my], [x + w - b, my]], all.ink, 2),
    rect(x, my - bh / 2, b, bh, 2.5, all.blue.base),
    rect(x + (w - b) / 2, my - bh / 2, b, bh, 2.5, all.amber.base),
    rect(x + w - b, my - bh / 2, b, bh, 2.5, all.teal.base),
  ];
}

function gear(cx: number, cy: number, r: number, turn: number, fill: string, hole: string): DisplayNode[] {
  const points: Pt[] = [];
  const teeth = 8;
  for (let i = 0; i < teeth; i++) {
    for (const [at, radius] of [[-0.3, 0.76], [-0.2, 1], [0.2, 1], [0.3, 0.76]] as const) {
      const a = ((i + at) / teeth) * 2 * Math.PI + turn;
      points.push([cx + r * radius * Math.cos(a), cy + r * radius * Math.sin(a)]);
    }
  }
  return [shape(points, fill), dot(cx, cy, r * 0.34, hole)];
}

/** `p` is how far a `play` Cue has got (0 to 1), undefined before any. */
type Icon = (tone: Tone, p: number | undefined, all: Tones) => DisplayNode[];

function page(tone: Tone): DisplayNode[] {
  return [rect(17, 6, 70, 92, 7, tone.base, { opacity: 0.12 }), rect(14, 3, 70, 92, 7, WHITE, { stroke: tone.base, strokeWidth: 2.5 })];
}

const codeRows = [[0, 26], [6, 40], [6, 32], [0, 22], [6, 44], [12, 30], [12, 36]] as const;

export const ICONS = {
  pipeline: (t) => [
    line([[14, 50], [86, 50]], t.deep, 5),
    ...[14, 50, 86].flatMap((x, i) => [dot(x, 50, 12, i === 1 ? WHITE : t.base, { stroke: t.base, strokeWidth: 5 }), dot(x, 50, 4, i === 1 ? t.base : WHITE)]),
  ],
  /** Steps that branch; `play` sends one down each way, and it arrives. */
  workflow: (t, p = 1) => {
    const down = part(p, 0.1, 0.65);
    const at = (side: number): Pt => (down < 0.3 ? [50, 32 + 16 * (down / 0.3)] : down < 0.75 ? [50 + side * 30 * ((down - 0.3) / 0.45), 48] : [50 + side * 30, 48 + 20 * ((down - 0.75) / 0.25)]);
    const arrived = Math.sin(Math.PI * part(p, 0.6, 1));
    const grow = 3 * arrived, top = 3 * Math.sin(Math.PI * part(p, 0, 0.2));
    return [
      line([[50, 26], [50, 48], [20, 48], [20, 72]], t.deep, 4.5), line([[50, 48], [80, 48], [80, 72]], t.deep, 4.5),
      ...(down > 0 && down < 1 ? [dot(...at(-1), 5.5, t.base), dot(...at(1), 5.5, t.base)] : []),
      rect(33 - top, 8 - top, 34 + 2 * top, 24 + 2 * top, 6, t.base),
      ...[5, 65].flatMap((x) => [rect(x - grow, 68 - grow, 30 + 2 * grow, 24 + 2 * grow, 6, WHITE, { stroke: t.base, strokeWidth: 4.5 }), ...(arrived > 0 ? [rect(x - grow, 68 - grow, 30 + 2 * grow, 24 + 2 * grow, 6, t.base, { opacity: 0.7 * arrived })] : [])]),
    ];
  },
  /** `play` opens the brackets and closes them again, and blinks a cursor. */
  code: (t, p = 1, all) => {
    const open = 6 * Math.sin(Math.PI * part(p, 0, 0.7));
    return [
      rect(4, 14, 92, 72, 9, all.ink), dot(14, 24, 3, all.coral.base), dot(23, 24, 3, all.amber.base), dot(32, 24, 3, all.teal.base),
      line([[34 - open, 43], [20 - open, 57], [34 - open, 71]], t.base, 6), line([[66 + open, 43], [80 + open, 57], [66 + open, 71]], t.base, 6), line([[56, 39], [44, 75]], WHITE, 5),
      ...(p > 0 && p < 1 && Math.floor(p * 6) % 2 === 0 ? [rect(43, 77, 14, 3.5, 1, all.coral.base)] : []),
    ];
  },
  /** A project: a folder with a Script in it. `play` puts it in. */
  folder: (t, p = 1) => {
    const y = -26 * (1 - part(p, 0, 0.7));
    return [
      shape([[6, 20], [38, 20], [46, 30], [94, 30], [94, 86], [6, 86]], t.deep),
      rect(24, 12 + y, 52, 60, 4, WHITE, { stroke: t.deep, strokeWidth: 2 }), ...[22, 31, 40].map((row, i) => rect(32, row + y, [30, 36, 24][i]!, 4, 2, i === 0 ? t.base : LINES)),
      rect(3, 44, 94, 46, 7, t.base),
    ];
  },
  /** Versions, one after another, with a branch; `play` adds them. */
  history: (t, p = 1, all) => {
    const [a, b, c, d] = [part(p, 0, 0.2), part(p, 0.2, 0.45), part(p, 0.4, 0.65), part(p, 0.65, 0.95)];
    const at = (y: number, x: number, share: number, colour: string) => (share > 0 ? [dot(x, y, 10 * share, colour), dot(x, y, 4.5 * share, WHITE)] : []);
    return [
      ...(b > 0 ? [line([[34, 88], [34, 88 - 38 * b]], t.base, 6)] : []), ...(d > 0 ? [line([[34, 50], [34, 50 - 38 * d]], t.base, 6)] : []),
      ...(c > 0 ? [line([[34, 80], [34 + 38 * c, 80 - 34 * c]], all.amber.base, 6)] : []), ...(d > 0 ? [line([[72, 46], [72 - 38 * d, 46 - 30 * d]], all.amber.base, 6)] : []),
      ...at(88, 34, a, t.base), ...at(50, 34, b, t.base), ...at(46, 72, c, all.amber.base), ...at(12, 34, d, all.coral.base),
    ];
  },
  document: (t) => [
    ...page(t), rect(24, 14, 34, 6, 3, t.base),
    ...[28, 37, 46].map((y, i) => rect(24, y, [50, 44, 48][i]!, 3.6, 1.8, LINES)),
    rect(24, 56, 50, 28, 4, t.soft), line([[29, 79], [42, 66], [51, 74], [60, 62], [69, 72]], t.base, 3),
  ],
  /** The Script; `play` writes its lines. */
  script: (t, p, all) => [
    ...page(t), rect(14, 3, 70, 13, 6, t.base), words(49, 12.6, 'script.yaml', 8, WHITE),
    ...codeRows.flatMap(([indent, w], i) => {
      const grown = part(p ?? 1, i / codeRows.length, (i + 1) / codeRows.length);
      const y = 24 + i * 9.6;
      return grown === 0 ? [] : [rect(22 + indent, y, 10 * Math.min(1, grown * 2), 4, 2, i % 3 === 0 ? all.coral.base : t.base), ...(grown > 0.5 ? [rect(35 + indent, y, Math.max(3, (w - 14) * (grown * 2 - 1)), 4, 2, LINES)] : [])];
    }),
  ],
  /** The Script with one line that `play` changes. */
  edit: (t, p = 0, all) => {
    const typed = '+ cache'.slice(0, Math.round(part(p, 0.35, 1) * 7));
    return [
      ...page(t), rect(14, 3, 70, 13, 6, t.base), words(49, 12.6, 'script.yaml', 8, WHITE),
      ...[24, 33, 64, 73, 82].flatMap((y, i) => [rect(22 + (i % 2) * 6, y, 12, 4, 2, t.base), rect(37 + (i % 2) * 6, y, [28, 20, 32, 24, 30][i]!, 4, 2, LINES)]),
      rect(19, 42, 60, 16, 4, p > 0 ? all.amber.soft : '#eef1f8', { stroke: p > 0 ? all.amber.base : '#d5dbe9', strokeWidth: 1.4 }),
      ...(p < 0.35 ? [rect(24, 48, 44 * (1 - part(p, 0, 0.35)), 4, 2, '#9aa5bd')] : [words(24, 53.4, typed, 9.5, all.amber.deep, 'start')]),
      ...(p > 0 && p < 1 ? [rect(25 + typed.length * 5.4, 45, 1.3, 10, 0, all.ink)] : []),
    ];
  },
  blank: (t) => [{ kind: 'rect', x: 14, y: 3, width: 70, height: 92, radius: 7, fill: WHITE, stroke: t.base, strokeWidth: 2.5, dash: [6, 5] }, rect(26, 18, 1.8, 13, 0, t.base)],
  robot: (t, _p, all) => [
    line([[50, 20], [50, 8]], t.deep, 4), dot(50, 8, 5, all.amber.base),
    rect(5, 42, 10, 22, 4, t.deep), rect(85, 42, 10, 22, 4, t.deep), rect(12, 20, 76, 62, 17, t.base),
    rect(22, 33, 56, 32, 13, WHITE), dot(38, 47, 5.5, all.ink), dot(62, 47, 5.5, all.ink), line(arc(50, 50, 9, 35, 145), all.ink, 3),
    rect(38, 84, 24, 9, 4, t.deep),
  ],
  person: (t, _p, all) => [
    shape([[12, 95], ...arc(50, 93, 38, 180, 360), [88, 95]], t.base), dot(50, 31, 21, SKIN),
    shape(arc(50, 28, 22, 175, 365), t.deep), dot(43, 34, 2.4, all.ink), dot(57, 34, 2.4, all.ink), line(arc(50, 36, 7, 35, 145), all.ink, 2.4),
  ],
  /** Rendering; `play` turns the gears. */
  gears: (t, p = 0) => [...gear(39, 41, 32, p * Math.PI, t.base, t.soft), ...gear(76, 75, 20, -p * Math.PI * 1.6 + 0.35, t.deep, t.soft)],
  /** A finished explainer; `play` moves its progress bar. */
  video: (t, p = 0.35, all) => [
    rect(3, 16, 100, 72, 8, t.base, { opacity: 0.12 }), rect(0, 12, 100, 72, 8, WHITE, { stroke: all.ink, strokeWidth: 2.5 }),
    ...miniDiagram(14, 18, 72, 28, all), ...playMark(50, 57, 10, t),
    rect(9, 73, 82, 4, 2, '#d5dbe9'), rect(9, 73, Math.max(4, 82 * p), 4, 2, t.base), dot(9 + 82 * p, 75, 3.6, t.base),
  ],
  /** The narration; `play` makes the sound wave move. */
  voice: (t, p) => [
    rect(20, 6, 22, 44, 11, t.base), line(arc(31, 36, 20, 0, 180), t.deep, 4.5), line([[31, 56], [31, 74]], t.deep, 4.5), line([[19, 75], [43, 75]], t.deep, 4.5),
    ...[0, 1, 2, 3, 4].map((i) => {
      const quiet = [14, 32, 48, 26, 12][i]!;
      const h = p === undefined || p >= 1 ? quiet : quiet * (0.65 + 0.45 * Math.sin(p * 40 + i * 1.7));
      return rect(58 + i * 9, 40 - h / 2, 5, h, 2.5, i % 2 ? t.deep : t.base);
    }),
  ],
  /** Wide: sized by its height; others can be placed on its screen. */
  laptop: (t, _p, all) => [
    rect(-32, 2, 164, 84, 6, all.ink), rect(-28, 6, 156, 76, 3, WHITE),
    shape([[-46, 88], [146, 88], [138, 97], [-38, 97]], t.base), rect(36, 88, 28, 3, 1.5, t.deep),
  ],
  /** A video in a page of documentation. */
  docs: (t, _p, all) => [
    ...page(t), rect(24, 12, 30, 5, 2.5, t.base), rect(24, 22, 50, 3.4, 1.7, LINES), rect(24, 29, 40, 3.4, 1.7, LINES),
    rect(24, 38, 50, 34, 4, all.ink), ...playMark(49, 55, 9, t), rect(24, 79, 48, 3.4, 1.7, LINES), rect(24, 86, 34, 3.4, 1.7, LINES),
  ],
  /** Clips on a stack of slides. */
  slides: (t, _p, all) => [
    rect(18, 10, 78, 54, 5, t.soft, { stroke: t.base, strokeWidth: 2 }), rect(10, 20, 78, 54, 5, t.soft, { stroke: t.base, strokeWidth: 2 }),
    rect(2, 30, 78, 54, 5, WHITE, { stroke: t.base, strokeWidth: 2.5 }), rect(9, 37, 26, 5, 2.5, t.base),
    rect(9, 48, 22, 3.4, 1.7, LINES), rect(9, 56, 18, 3.4, 1.7, LINES), rect(37, 45, 36, 30, 4, all.ink), ...playMark(55, 60, 8, t),
  ],
  /** Someone presenting beside a screen. */
  presenter: (t, _p, all) => [
    rect(24, 6, 74, 54, 5, WHITE, { stroke: all.ink, strokeWidth: 2.5 }), ...miniDiagram(34, 16, 54, 34, all), line([[61, 60], [61, 90]], all.ink, 3), line([[46, 92], [61, 78], [76, 92]], all.ink, 3),
    dot(14, 46, 9, SKIN), shape([[1, 94], [1, 70], ...arc(14, 70, 13, 180, 360), [27, 94]], t.base), line([[22, 66], [37, 48]], t.base, 6),
  ],
  /** A still image in a page. */
  picture: (t, _p, all) => [
    rect(6, 12, 88, 74, 7, WHITE, { stroke: t.base, strokeWidth: 3 }), rect(13, 19, 74, 60, 3, t.soft),
    dot(70, 34, 7, all.amber.base), shape([[13, 79], [38, 42], [56, 66], [66, 54], [87, 79]], t.base),
  ],
  scissors: (t) => [
    line([[25, 10], [66, 68]], t.deep, 7), line([[75, 10], [34, 68]], t.deep, 7),
    dot(28, 78, 12, 'none', { stroke: t.base, strokeWidth: 7 }), dot(72, 78, 12, 'none', { stroke: t.base, strokeWidth: 7 }),
  ],
  recorder: (t, _p, all) => [
    rect(4, 34, 64, 46, 8, t.base), shape([[72, 52], [96, 38], [96, 76], [72, 62]], t.deep), dot(22, 22, 12, t.deep), dot(50, 20, 14, t.deep), dot(20, 48, 5, all.coral.base),
  ],
  pencil: (t, _p, all) => [
    shape([[18, 68], [66, 20], [82, 36], [34, 84]], t.base), shape([[70, 16], [78, 8], [94, 24], [86, 32]], all.coral.base), shape([[18, 68], [34, 84], [10, 92]], SKIN), shape([[13, 83], [19, 89], [10, 92]], all.ink),
  ],
  /** Steps that come round again; `play` sends them round once. */
  process: (t, p = 0) => [0, 1, 2].flatMap((i) => {
    const from = i * 120 - 70 + p * 360;
    const [tip, to] = [from + 92, from + 78];
    const at = (angle: number, r: number): Pt => [50 + r * Math.cos((angle * Math.PI) / 180), 50 + r * Math.sin((angle * Math.PI) / 180)];
    const colour = i === 1 ? t.deep : t.base;
    return [line(arc(50, 50, 35, from, to), colour, 11), shape([at(to, 48), at(tip + 8, 35), at(to, 22)], colour)];
  }),
  /** An arm that lifts something; `play` lifts and lowers it. */
  machine: (t, p = 0, all) => {
    const lift = -13 * Math.sin(Math.PI * Math.min(1, p));
    const [elbow, wrist]: Pt[] = [[36, 24 + lift / 2], [78, 34 + lift]];
    return [
      rect(8, 82, 48, 12, 4, t.deep), rect(22, 68, 20, 16, 4, t.base), line([[32, 70], elbow!], t.base, 11), line([elbow!, wrist!], t.base, 9), dot(32, 68, 8, t.deep), dot(...elbow!, 8, t.deep),
      line([wrist!, [wrist![0], wrist![1] + 10]], t.deep, 5), line([[68, wrist![1] + 22], [68, wrist![1] + 11], [88, wrist![1] + 11], [88, wrist![1] + 22]], t.deep, 5),
      rect(69, wrist![1] + 16, 18, 18, 3, all.amber.base),
    ];
  },
  /** A light bulb; `play` makes it shine. */
  idea: (t, p = 1) => [
    ...[-150, -110, -70, -30, 0, 180].map((a) => line([[50 + 38 * Math.cos((a * Math.PI) / 180), 40 + 38 * Math.sin((a * Math.PI) / 180)], [50 + (38 + 11 * p) * Math.cos((a * Math.PI) / 180), 40 + (38 + 11 * p) * Math.sin((a * Math.PI) / 180)]], t.base, 5)),
    dot(50, 40, 27, t.base), shape([[34, 56], [66, 56], [60, 72], [40, 72]], t.base), line([[42, 42], [50, 50], [58, 42]], WHITE, 4), line([[50, 50], [50, 70]], WHITE, 4),
    rect(39, 74, 22, 7, 3, t.deep), rect(42, 84, 16, 7, 3, t.deep),
  ],
  /** A piece of film: a video somebody already has. */
  film: (t) => [
    rect(4, 18, 92, 64, 6, t.deep), rect(18, 27, 64, 46, 3, t.soft), ...playMark(50, 50, 14, t),
    ...[24, 37, 50, 63, 76].flatMap((y) => [rect(8, y - 3, 6, 6, 1.5, WHITE), rect(86, y - 3, 6, 6, 1.5, WHITE)]),
  ],
} satisfies Record<string, Icon>;
export type IconName = keyof typeof ICONS;
export const drawIcon = (name: IconName, tone: ToneName, p: number | undefined, all: Tones): DisplayNode[] => (ICONS[name] as Icon)(all[tone], p, all);
