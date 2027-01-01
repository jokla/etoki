/**
 * Turns what a Component drew into shapes: things said by what they are (emblems, links, tones)
 * always, and in a Style also its boxes, lines and text, whether or not the Component knows of
 * Styles (ADR 0009). Without a Style, a drawing that names no such things comes back as it is.
 */
import { mixColour, textWidth, type Art, type Box, type DisplayNode, type EmblemNode, type Line, type LinkNode, type Rect, type Text } from '../display/list.ts';
import { seedOf } from './chance.ts';
import { contrast, readable } from './colour.ts';
import { GRID, iconOf, type Icons } from './icon.ts';
import { greyLook, toneOf } from './look.ts';
import { pale } from './materials/plain.ts';
import { alongAt, course } from './materials/material.ts';
import { cased, lettersOn, type Kit } from './style.ts';
import { lengthOf, river, type Point } from './shapes.ts';

export interface DressOptions {
  icons?: Icons | undefined;
  /** What tells this drawing from the others in the frame: its instance's id. */
  key: string;
  /** Of the whole drawing: what is not seen is not worth drawing in a material. */
  opacity?: number;
  /** In shapes that other programs can edit, in the Style's colours but not its material. */
  plainly?: boolean;
}

/** Boxes and lines smaller than this are details, which a material would only blur. */
const SMALL = 14;

export function dress(node: DisplayNode, kit: Kit, { icons, key, opacity = 1, plainly = false }: DressOptions): DisplayNode {
  const made = new Dresser(kit, icons, plainly || !kit.styled).walk(node, opacity, { name: key, count: 0 });
  return made.length === 1 ? made[0]! : { kind: 'group', children: made };
}

/** Names things in a drawing by the element they are in and their place in it, so that each keeps its chance from frame to frame. */
interface Scope {
  name: string;
  count: number;
}

class Dresser {
  constructor(
    private readonly kit: Kit,
    private readonly icons: Icons | undefined,
    private readonly plainly: boolean,
  ) {}

  walk(node: DisplayNode, opacity: number, scope: Scope): DisplayNode[] {
    const seen = opacity * (node.opacity ?? 1);
    if (node.kind === 'group') {
      const inner = node.id === undefined ? scope : { name: node.id, count: 0 };
      const children = node.children.flatMap((child) => this.walk(child, seen, inner));
      const same = children.length === node.children.length && children.every((child, i) => child === node.children[i]);
      return [same ? node : { ...node, children }];
    }
    const key = `${scope.name}#${node.part ?? scope.count++}`;
    switch (node.kind) {
      case 'emblem':
        return [this.plainly ? this.emblemShapes(node) : this.art(node, seen, boxOf(node), () => this.emblem(node, key), this.ground(toneOf(greyLook(this.kit.look, node.grey), node.tone), true))];
      case 'link':
        return [this.plainly ? this.linkShapes(node) : this.art(node, seen, { x: node.stops[0]![0], y: node.stops[0]![1], width: 0, height: 0 }, () => this.link(node, key))];
      case 'rect':
        return [this.plainly ? this.plainRect(node) : this.rect(node, seen, key)];
      case 'line':
        return [this.plainly ? node : this.line(node, seen, key)];
      case 'text':
        return this.text(node, key);
      default:
        return [node];
    }
  }

  /** Material in place of a node, which keeps its id and what fades it. What is not seen is not drawn. */
  private art(node: DisplayNode, seen: number, box: Box, draw: () => string, ground?: string): DisplayNode {
    const art: Art = { kind: 'art', svg: seen > 0 ? draw() : '', box, ...(ground !== undefined ? { ground } : {}) };
    const { id, role, opacity } = node;
    if (id === undefined && role === undefined && (opacity ?? 1) === 1) return art;
    return { kind: 'group', ...(id !== undefined ? { id } : {}), ...(role !== undefined ? { role } : {}), ...(opacity !== undefined ? { opacity } : {}), children: [art] };
  }

  private emblem({ cx, cy, size, icon, tone, highlight = 0, grey, since = Infinity, lines, down }: EmblemNode, key: string): string {
    return this.kit.material.emblem(greyLook(this.kit.look, grey), { cx, cy, size, icon: iconOf(this.icons, icon), tone, highlight, since, key, ...(lines !== undefined ? { lines } : {}), ...(down === true ? { down } : {}) });
  }

  private link(node: LinkNode, key: string): string {
    const { stops, over, down, tones, drawn = 1, highlight = 0, flow, strokeWidth, routes, slots } = node;
    return drawn <= 0 ? '' : this.kit.material.link(this.kit.look, { stops, over, down, tones, drawn, highlight, flow, width: strokeWidth, key, routes, slots });
  }

  private rect(node: Rect, seen: number, key: string): DisplayNode {
    if (node.plain === true) return node;
    const { material } = this.kit;
    const look = greyLook(this.kit.look, node.grey);
    const { x, y, width, height, tone, fill, stroke, strokeWidth = 1, dash } = node;
    // An outline alone would be filled with black, which is what SVG does when nothing is said.
    if (tone === undefined && (fill === undefined || fill === 'none')) {
      const outline = stroke === undefined || dash !== undefined || width < SMALL || height < SMALL ? undefined : material.line;
      if (outline === undefined) return { ...node, fill: 'none' };
      const corners: Point[] = [[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]];
      return this.art(node, seen, boxOf(node), () => outline(look, { points: corners, colour: stroke!, width: strokeWidth, key }));
    }
    if (dash !== undefined || width < SMALL || height < SMALL) return node;
    const highlight = node.highlight ?? (stroke === look.accent && strokeWidth > 5 ? 1 : 0);
    const ground = node.tone !== undefined ? this.ground(toneOf(look, node.tone), true) : node.fill !== undefined ? this.ground(node.fill, false) : undefined;
    return this.art(node, seen, boxOf(node), () => material.slab(look, { x, y, width, height, radius: Math.min(node.radius ?? 0, 26), tone, fill, highlight, key }), ground);
  }

  private line(node: Line, seen: number, key: string): DisplayNode {
    const { look, material } = this.kit;
    const { points, stroke, strokeWidth = 1, dash, arrow } = node;
    const { line } = material;
    if (line === undefined || stroke === undefined || dash !== undefined || strokeWidth < 1.5 || lengthOf(points) < SMALL) return node;
    const [first, last] = [points[0]!, points.at(-1)!];
    return this.art(node, seen, { x: first[0], y: first[1], width: last[0] - first[0], height: last[1] - first[1] }, () => line(look, { points, colour: stroke, width: strokeWidth, arrow, key }));
  }

  private text(node: Text, key: string): DisplayNode[] {
    if (node.mono === true) {
      const { room: _room, ...rest } = node;
      return [rest];
    }
    const { look, material, styled, width } = this.kit;
    const { tone, on, room, rim, title, ...rest } = node;
    const special = tone !== undefined || on !== undefined || rim !== undefined || title !== undefined;
    if (!styled && !special) return [node];
    let out: Text = { ...rest };
    if (tone !== undefined) out.fill = readable(toneOf(look, tone), look.paper, 3.2);
    if (on !== undefined) out.fill = lettersOn(look, this.plainly ? pale(look, toneOf(look, on), 0.14) : this.ground(toneOf(look, on), true));
    if (this.plainly) return rim === true ? [this.rimmed(out), out] : [out];

    // Text on something filled with the accent is in the colour of boxes, which not every accent goes with.
    if (on === undefined && node.fill === look.surface) {
      const ground = this.ground(look.accent, false);
      out.fill = contrast(look.ink, ground) > contrast(look.surface, ground) ? look.ink : look.surface;
    }
    const { fontSize, fontWeight = 400 } = node;
    const lines = node.lines.map((line) => cased(look, line));
    const widest = Math.max(1, ...node.lines.map((line) => width(line, fontSize, fontWeight)));
    const fits = Math.min(1, (room ?? Math.max(...node.lines.map((line) => textWidth(line, fontSize, fontWeight)))) / widest);
    const { askew } = material;
    const turn = askew === undefined ? 0 : ((seedOf(key) % 1000) / 500 - 1) * askew * Math.min(1, 9 / Math.max(1, ...lines.map((line) => line.length)));
    out = { ...out, lines, lineHeight: node.lineHeight ?? fontSize * 1.25, fontSize: fontSize * fits * (fontWeight === 600 ? look.headingSize : look.size), ...(turn !== 0 ? { turn } : {}) };

    const all: DisplayNode[] = [];
    if (tone !== undefined && material.offset === true) {
      all.push({ ...out, x: out.x + 9, y: out.y + 9, fill: toneOf(look, tone), decorative: true });
      out.fill = look.ink;
    }
    if (rim === true && material.bare !== true) all.push(this.rimmed(out));
    all.push(out);
    const line = title === undefined ? '' : (material.underline?.(look, node.x, node.y + fontSize * 0.24, widest * fits * 1.05, title, key) ?? '');
    if (line !== '') all.push({ kind: 'art', svg: line, box: { x: node.x, y: node.y + fontSize * 0.24, width: widest * fits, height: 4 } });
    return all;
  }

  private rimmed = (node: Text): Text => ({ ...node, stroke: this.kit.look.paper, strokeWidth: node.fontSize * 0.3, decorative: true });

  private ground = (colour: string, toned: boolean): string => this.kit.material.ground?.(this.kit.look, colour, toned) ?? colour;

  // Plainly.

  private plainRect(node: Rect): DisplayNode {
    if (node.tone === undefined) return node;
    const { tone, highlight = 0, grey, ...rest } = node;
    const look = greyLook(this.kit.look, grey);
    const colour = toneOf(look, tone);
    return { ...rest, fill: pale(look, colour, 0.14), stroke: mixColour(colour, look.accent, highlight), strokeWidth: node.strokeWidth ?? 3 };
  }

  private emblemShapes(node: EmblemNode): DisplayNode {
    const look = greyLook(this.kit.look, node.grey);
    const { cx, cy, size, tone, highlight = 0 } = node;
    const colour = toneOf(look, tone);
    const ground = mixColour(pale(look, colour), colour, highlight);
    const side = size * 0.92;
    const icon = iconOf(this.icons, node.icon);
    const scale = (size * 0.56) / GRID;
    const at = { x: cx - (GRID / 2) * scale, y: cy - (GRID / 2) * scale, scale };
    const line = highlight > 0.5 ? lettersOn(look, ground) : colour;
    return {
      kind: 'group',
      ...(node.id !== undefined ? { id: node.id } : {}),
      role: node.role ?? 'emblem',
      ...(node.opacity !== undefined ? { opacity: node.opacity } : {}),
      children: [
        { kind: 'rect', x: cx - side / 2, y: cy - side / 2, width: side, height: side, radius: size * 0.24, fill: ground },
        ...(icon?.paths ?? []).map(({ d }): DisplayNode => ({ kind: 'path', d, at, stroke: line, strokeWidth: 1.7 * scale })),
      ],
    };
  }

  private linkShapes(node: LinkNode): DisplayNode {
    const { look } = this.kit;
    const { highlight = 0, flow, strokeWidth, tones, opacity, id, role } = node;
    const points = course(node, river);
    const line: Line = { kind: 'line', points, arrow: 'end', stroke: mixColour(mixColour(look.ink, look.paper, 0.45), toneOf(look, tones[1]), highlight), strokeWidth: strokeWidth * (0.7 + 0.4 * highlight) };
    const token = flow === undefined ? undefined : alongAt(points, flow);
    return {
      kind: 'group',
      ...(id !== undefined ? { id } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(opacity !== undefined ? { opacity } : {}),
      children: [line, ...(token === undefined ? [] : [{ kind: 'ellipse', role: 'flow-token', cx: token[0], cy: token[1], rx: strokeWidth * 2, ry: strokeWidth * 2, fill: toneOf(look, tones[1]) } satisfies DisplayNode])],
    };
  }
}

const boxOf = (node: Rect | EmblemNode): Box => (node.kind === 'rect' ? { x: node.x, y: node.y, width: node.width, height: node.height } : { x: node.cx - node.size / 2, y: node.cy - node.size / 2, width: node.size, height: node.size });
