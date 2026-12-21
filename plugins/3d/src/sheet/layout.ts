/** Where everything goes on the sheet's pages: an overview with numbered badges, then a tile per entry, enlarged. Plain drawing instructions, so it can be tested without a browser. */
import { figure, type SheetEntry } from './entries.ts';
import { centres, rasterise, type Raster } from './raster.ts';

export type Draw =
  | { kind: 'image'; x: number; y: number; width: number; height: number; rgba: Uint8ClampedArray }
  | { kind: 'text'; x: number; y: number; text: string; size: number; bold?: true; colour: string }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; colour: string }
  | { kind: 'badge'; x: number; y: number; radius: number; text: string }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; fill?: string; stroke?: string };

export interface Page {
  width: number;
  height: number;
  draw: Draw[];
}

const WIDTH = 1600;
const OVERVIEW = { height: 800, margin: 24 };
const TILE = { width: 320, picture: 230, caption: 98, columns: 5 };
const HEADER = 56;
const BACKGROUND = '#f3f3f0';
/** Tiles on the first page, after the overview, and on each page after it. */
const FIRST_TILES = 10;
const PAGE_TILES = 20;

/** A colour for each number, far apart from its neighbours. */
function colourOf(number: number): [number, number, number] {
  const hue = ((number * 137.508) % 360) / 60;
  const [s, l] = [0.55, 0.58];
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((hue % 2) - 1));
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(hue) % 6]! as [number, number, number];
  return [Math.round((r + l - c / 2) * 255), Math.round((g + l - c / 2) * 255), Math.round((b + l - c / 2) * 255)];
}

const BACKDROP: [number, number, number] = [0xf3, 0xf3, 0xf0];

/** Pixels of a raster: each entry in its colour, shaded, with a dark line where one thing ends and another begins. `only` greys out everything else. */
function colour(raster: Raster): Uint8ClampedArray {
  const { width, height, id, light } = raster;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      const own = id[at]!;
      const [r, g, b] = own < 0 ? BACKDROP : colourOf(own + 1).map((v) => v * light[at]!) as [number, number, number];
      const edge = own >= 0 && ((x + 1 < width && id[at + 1] !== own) || (y + 1 < height && id[at + width] !== own) || (x > 0 && id[at - 1] !== own && id[at - 1] === -1) || (y > 0 && id[at - width] === -1));
      rgba.set(edge ? [40, 40, 44, 255] : [r, g, b, 255], at * 4);
    }
  }
  return rgba;
}

const LOCATOR = { width: 84, height: 63 };

/** A small picture of where an entry is: everything grey, the entry in its own colour and a little thicker than it is, so that a small one shows. */
function locator(whole: Raster, entry: number): Uint8ClampedArray {
  const { width, height, id } = whole;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const own = colourOf(entry + 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let near = false;
      for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1) && !near; v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) if (id[v * width + u] === entry) near = true;
      }
      const state = id[y * width + x] === entry ? 2 : near ? 2 : id[y * width + x]! >= 0 ? 1 : 0;
      rgba.set(state === 2 ? [...own, 255] : state === 1 ? [200, 200, 200, 255] : [...BACKDROP, 255], (y * width + x) * 4);
    }
  }
  return rgba;
}

/** A name in at most two lines of about `chars` letters, broken after a "/" where it can be; what is cut is the beginning of the second, as the end tells shapes apart. */
function wrap(text: string, chars: number): string[] {
  if (text.length <= chars) return [text];
  const cut = text.lastIndexOf('/', chars);
  const [first, rest] = cut > 0 ? [text.slice(0, cut + 1), text.slice(cut + 1)] : [text.slice(0, chars), text.slice(chars)];
  return [first, rest.length <= chars ? rest : `…${rest.slice(rest.length - chars + 1)}`];
}

/** The pages of a sheet. `unit` is how the file's lengths are called, `title` what the sheet is of. */
/** About as many characters as fit after "Not visible from this side" across the page, at 16 pixels. */
const HIDDEN_CHARACTERS = 140;

/** Numbers in order as text, runs of three or more as "4-9", cut off with "and N more" where it would get longer than `room`. */
export function numbers(list: readonly number[], room: number): string {
  const runs: string[] = [];
  const counts: number[] = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j]! + 1) j++;
    if (j - i >= 2) {
      runs.push(`${list[i]}-${list[j]}`);
      counts.push(j - i + 1);
    } else for (let k = i; k <= j; k++) runs.push(String(list[k])), counts.push(1);
    i = j + 1;
  }
  let shown = runs.length;
  const text = (n: number) => runs.slice(0, n).join(', ') + (n < runs.length ? `, and ${counts.slice(n).reduce((a, b) => a + b, 0)} more` : '');
  while (shown > 1 && text(shown).length > room) shown--;
  return text(shown);
}

export function layoutSheet(entries: readonly SheetEntry[], title: string, unit: string): Page[] {
  const items = entries.map((entry) => ({ id: entry.number - 1, shapes: entry.shapes }));
  const overviewHeight = OVERVIEW.height;
  const overview = rasterise(items, WIDTH, overviewHeight, OVERVIEW.margin);
  const seen = centres(overview);
  const whole = rasterise(items, LOCATOR.width, LOCATOR.height, 4);

  const triangles = entries.reduce((sum, entry) => sum + entry.triangles, 0);
  const head = (page: number, pages: number): Draw[] => [
    { kind: 'rect', x: 0, y: 0, width: WIDTH, height: HEADER, fill: '#22252b' },
    { kind: 'text', x: 20, y: 36, text: `${title}: ${entries.length} entries, ${triangles} triangles`, size: 24, bold: true, colour: '#ffffff' },
    { kind: 'text', x: WIDTH - 20, y: 36, text: `page ${page} of ${pages}`, size: 18, colour: '#c8ccd4' },
  ];

  const tiles = entries.map((entry) => {
    const alone = rasterise([{ id: entry.number - 1, shapes: entry.shapes }], TILE.width, TILE.picture, 14);
    return { entry, picture: colour(alone) };
  });
  const [firstTiles, ...later] = [tiles.slice(0, FIRST_TILES), ...chunks(tiles.slice(FIRST_TILES), PAGE_TILES)];
  const pages = [firstTiles!, ...later];

  const overviewDraw = (): Draw[] => {
    const draw: Draw[] = [{ kind: 'image', x: 0, y: HEADER, width: WIDTH, height: overviewHeight, rgba: colour(overview) }];
    const badges = entries.flatMap((entry) => {
      const where = seen.get(entry.number - 1);
      return where === undefined ? [] : [{ number: entry.number, ax: where.x, ay: where.y, x: where.x, y: where.y, radius: 11 + 4 * (String(entry.number).length - 1) }];
    });
    // Small Parts sit close to others: push the badges apart, then draw a line to what each belongs to.
    for (let round = 0; round < 60; round++) {
      for (const [i, a] of badges.entries()) {
        for (const b of badges.slice(i + 1)) {
          const [dx, dy] = [b.x - a.x || 0.01, b.y - a.y];
          const gap = Math.hypot(dx, dy);
          const need = a.radius + b.radius + 3;
          if (gap >= need) continue;
          const push = (need - gap) / 2 / gap;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
      for (const badge of badges) {
        badge.x = Math.min(WIDTH - badge.radius - 2, Math.max(badge.radius + 2, badge.x));
        badge.y = Math.min(overviewHeight - badge.radius - 2, Math.max(badge.radius + 2, badge.y));
      }
    }
    for (const badge of badges) {
      if (Math.hypot(badge.x - badge.ax, badge.y - badge.ay) > badge.radius) draw.push({ kind: 'line', x1: badge.ax, y1: HEADER + badge.ay, x2: badge.x, y2: HEADER + badge.y, colour: '#22252b' });
    }
    for (const badge of badges) draw.push({ kind: 'badge', x: badge.x, y: HEADER + badge.y, radius: badge.radius, text: String(badge.number) });
    const hidden = entries.filter((entry) => !seen.has(entry.number - 1)).map((entry) => entry.number);
    if (hidden.length > 0) draw.push({ kind: 'text', x: 20, y: HEADER + overviewHeight - 12, text: `Not visible from this side, see their tiles: ${numbers(hidden, HIDDEN_CHARACTERS)}`, size: 16, colour: '#444850' });
    return draw;
  };

  return pages.map((group, index) => {
    const first = index === 0;
    const top = HEADER + (first ? overviewHeight : 0);
    const rows = Math.ceil(group.length / TILE.columns);
    const tileHeight = TILE.picture + TILE.caption;
    const draw: Draw[] = [{ kind: 'rect', x: 0, y: 0, width: WIDTH, height: top + rows * tileHeight, fill: BACKGROUND }, ...head(index + 1, pages.length), ...(first ? overviewDraw() : [])];
    group.forEach(({ entry, picture }, i) => {
      const [x, y] = [(i % TILE.columns) * TILE.width, top + Math.floor(i / TILE.columns) * tileHeight];
      draw.push({ kind: 'image', x, y, width: TILE.width, height: TILE.picture, rgba: picture });
      draw.push({ kind: 'image', x: x + TILE.width - LOCATOR.width - 4, y: y + TILE.picture + 8, width: LOCATOR.width, height: LOCATOR.height, rgba: locator(whole, entry.number - 1) });
      draw.push({ kind: 'rect', x: x + TILE.width - LOCATOR.width - 4, y: y + TILE.picture + 8, width: LOCATOR.width, height: LOCATOR.height, stroke: '#9a9ea6' });
      draw.push({ kind: 'badge', x: x + 22, y: y + 22, radius: 14 + 4 * (String(entry.number).length - 1), text: String(entry.number) });
      wrap(entry.name, 24).forEach((line, row) => draw.push({ kind: 'text', x: x + 10, y: y + TILE.picture + 22 + 19 * row, text: line, size: 17, bold: true, colour: '#22252b' }));
      draw.push({ kind: 'text', x: x + 10, y: y + TILE.picture + 62, text: `${entry.size.map(figure).join(' × ')} ${unit}`, size: 15, colour: '#33363c' });
      draw.push({ kind: 'text', x: x + 10, y: y + TILE.picture + 82, text: `${entry.triangles} triangles${entry.kind === 'part' ? ', Part' : ''}${entry.leftOut ? ', left out' : ''}`, size: 15, colour: '#33363c' });
      draw.push({ kind: 'rect', x, y, width: TILE.width, height: tileHeight, stroke: '#c4c6cc' });
    });
    return { width: WIDTH, height: top + rows * tileHeight, draw };
  });
}

function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
