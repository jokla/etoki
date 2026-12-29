import { createHash } from 'node:crypto';
import type { ComponentRegistry } from '../components/component.ts';
import { sceneComponents } from '../plugins/plugin.ts';
import { bounds, type DisplayNode, type Group, type Paint, type Path, type Text } from '../display/list.ts';
import { pathPoints } from '../display/path.ts';
import { ProjectError } from '../project/problems.ts';
import { resolveStage } from '../stage/stage.ts';
import { seenOpacity } from '../stage/state.ts';
import { drawStage } from './frame.ts';
import type { Scene } from './scene.ts';

/** An arrow end binds to a shape when it lies within this many pixels of the shape's outline. */
const BIND_DISTANCE = 12;
/** Excalidraw font family 2: Helvetica, the plain (non-handwritten) face. */
const FONT_FAMILY = 2;

/** What an instance's picture shows in a Snapshot, whole and at full strength. */
export interface SnapshotPicture {
  instance: string;
  /** In stage coordinates. */
  box: { x: number; y: number; width: number; height: number };
  png: Uint8Array;
}

type Json = Record<string, unknown>;
type Affine = { x: number; y: number; scale: number };

interface Shape {
  el: Json;
  /** Outline test data in stage coordinates. */
  box: { x: number; y: number; width: number; height: number };
  round: boolean;
  bound: { id: string; type: string }[];
}

/**
 * Export the settled frame at `time` as an `.excalidraw` file (JSON text), built from the
 * display list, not from SVG (ADR 0001: a one-way export). Elements that are not visible at
 * that time are left out; the rest carry their settled styles. Etoki ids become Excalidraw
 * ids; rects and ellipses become shapes, text inside a shape becomes its bound label,
 * lines with an arrowhead become arrows bound to the shapes their ends touch, and addressable
 * groups become Excalidraw groups. Coordinates are stage coordinates (the camera is not applied).
 * An instance's picture (`pictures`) becomes an image element under its shapes.
 * A Style is not carried over, only its colours: gradients and hand-drawn lines are no shapes
 * one could edit. Emblems and links are drawn plainly, icons as lines.
 * Output is deterministic: seeds are hashed from ids and there are no timestamps.
 */
export function excalidrawSnapshot(scene: Scene, time: number, registry: ComponentRegistry = sceneComponents(scene.plugins), pictures: readonly SnapshotPicture[] = []): string {
  const resolved = resolveStage(scene, registry);
  if (!resolved.ok) throw new ProjectError(resolved.problems);
  const nodes = drawStage(scene, resolved.stage, time, new Map(), { plainly: true });
  const out = new Exporter();
  nodes.forEach((node, i) => {
    const id = resolved.stage.instances[i]!.id;
    const picture = pictures.find((p) => p.instance === id);
    if (picture !== undefined) out.image(picture, seenOpacity(resolved.stage.stateAt(id, time)));
    out.walk(node, { x: 0, y: 0, scale: 1 }, 1, [], 'stage');
  });
  return JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'etoki',
      elements: out.finish(),
      appState: { viewBackgroundColor: scene.theme.background, gridSize: null },
      files: out.files,
    },
    null,
    2,
  );
}

class Exporter {
  /** Image contents by file id. */
  readonly files: Record<string, Json> = {};
  private readonly elements: Json[] = [];
  private readonly shapes: Shape[] = [];
  private readonly arrows: { el: Json; start: [number, number]; end: [number, number] }[] = [];
  private readonly used = new Set<string>();

  private unique(wanted: string): string {
    let id = wanted;
    for (let n = 2; this.used.has(id); n++) id = `${wanted}~${n}`;
    this.used.add(id);
    return id;
  }

  image({ instance, box, png }: SnapshotPicture, opacity: number): void {
    // Excalidraw keeps images by file id across drawings, so the id comes from the content.
    const fileId = createHash('sha1').update(png).digest('hex');
    this.files[fileId] = { mimeType: 'image/png', id: fileId, dataURL: `data:image/png;base64,${Buffer.from(png).toString('base64')}`, created: 1, lastRetrieved: 1 };
    const base = this.base({ id: instance }, opacity, [], { x: 0, y: 0, scale: 1 });
    this.elements.push({ ...base, id: this.unique(instance), type: 'image', ...box, roundness: null, boundElements: null, fileId, status: 'saved', scale: [1, 1], crop: null });
  }

  walk(node: DisplayNode, at: Affine, opacity: number, groupIds: string[], owner: string): void {
    if (node.role === 'flow-token') return;
    const effective = opacity * (node.opacity ?? 1);
    if (effective <= 0) return;
    if (node.kind === 'group') {
      const t = node.transform ?? {};
      const inner: Affine = { x: at.x + (t.x ?? 0) * at.scale, y: at.y + (t.y ?? 0) * at.scale, scale: at.scale * (t.scale ?? 1) };
      const named = node.id !== undefined;
      const ids = named ? [`${node.id}~group`, ...groupIds] : groupIds;
      this.walkGroup(node, inner, effective, ids, node.id ?? owner);
      return;
    }
    if (node.kind === 'path') return this.path(node, at, effective, groupIds, owner);
    if (node.kind === 'art' || node.kind === 'emblem' || node.kind === 'link') return;
    const base = this.base(node, effective, groupIds, at);
    switch (node.kind) {
      case 'rect':
      case 'ellipse': {
        const box = bounds(node)!;
        const x = at.x + box.x * at.scale;
        const y = at.y + box.y * at.scale;
        const el = { ...base, id: this.unique(node.id ?? owner), type: node.kind === 'rect' ? 'rectangle' : 'ellipse', x, y, width: box.width * at.scale, height: box.height * at.scale, roundness: node.kind === 'ellipse' ? { type: 2 } : node.radius ? { type: 3 } : null, boundElements: [] };
        this.shapes.push({ el, box: { x, y, width: el.width, height: el.height }, round: node.kind === 'ellipse', bound: el.boundElements });
        this.elements.push(el);
        return;
      }
      case 'line': {
        if (node.points.length < 2) return;
        const pts = node.points.map(([px, py]) => [at.x + px * at.scale, at.y + py * at.scale] as [number, number]);
        const [x0, y0] = pts[0]!;
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const arrow = node.arrow !== undefined;
        const el = {
          ...base,
          id: this.unique(node.id ?? `${owner}~line`),
          type: arrow ? 'arrow' : 'line',
          x: x0,
          y: y0,
          width: Math.max(...xs) - Math.min(...xs),
          height: Math.max(...ys) - Math.min(...ys),
          points: pts.map(([px, py]) => [px - x0, py - y0]),
          lastCommittedPoint: null,
          startBinding: null,
          endBinding: null,
          startArrowhead: node.arrow === 'both' ? 'arrow' : null,
          endArrowhead: arrow ? 'arrow' : null,
          ...(arrow ? { elbowed: false } : {}),
          roundness: null,
          boundElements: null,
        };
        this.elements.push(el);
        if (arrow) this.arrows.push({ el, start: pts[0]!, end: pts[pts.length - 1]! });
        return;
      }
      case 'text':
        // Reached only for text outside a group's shape siblings; see walkGroup for bound labels.
        this.text(node, at, effective, groupIds, owner, undefined);
        return;
    }
  }

  /** Each line of a path as a line of its own, through a few of its points: Excalidraw has no curves of this kind. */
  private path(node: Path, at: Affine, opacity: number, groupIds: string[], owner: string): void {
    const { x, y, scale } = node.at ?? { x: 0, y: 0, scale: 1 };
    for (const line of pathPoints(node.d)) {
      const few = simplified(line, 0.1);
      this.walk({ kind: 'line', points: few.map(([px, py]) => [x + px * scale, y + py * scale]), ...(node.stroke !== undefined ? { stroke: node.stroke } : {}), ...(node.strokeWidth !== undefined ? { strokeWidth: node.strokeWidth } : {}), ...(node.fill !== undefined ? { fill: node.fill } : {}) }, at, opacity, groupIds, owner);
    }
  }

  private walkGroup(group: Group, at: Affine, opacity: number, groupIds: string[], owner: string): void {
    // The first unnamed shape in a named group takes the group's own readable id.
    let container: { id: string; shape: Shape } | undefined;
    let unnamedShapes = 0;
    for (const child of group.children) {
      if (child.kind === 'text') {
        const centre = bounds(child);
        const inside = container !== undefined && centre !== undefined && contains(container.shape.box, { x: at.x + (centre.x + centre.width / 2) * at.scale, y: at.y + (centre.y + centre.height / 2) * at.scale });
        if (inside && (child.opacity ?? 1) * opacity > 0) {
          this.text(child, at, opacity * (child.opacity ?? 1), groupIds, owner, container);
          continue;
        }
      }
      if ((child.kind === 'rect' || child.kind === 'ellipse') && child.id === undefined) {
        const named = { ...child, ...(unnamedShapes === 0 ? { id: owner } : {}) };
        unnamedShapes++;
        const before = this.shapes.length;
        this.walk(named, at, opacity, groupIds, owner);
        if (this.shapes.length > before) {
          const shape = this.shapes[this.shapes.length - 1]!;
          container = { id: shape.el.id as string, shape };
        }
        continue;
      }
      this.walk(child, at, opacity, groupIds, owner);
    }
  }

  private text(node: Text, at: Affine, opacity: number, groupIds: string[], owner: string, container: { id: string; shape: Shape } | undefined): void {
    const box = bounds(node)!;
    const ratio = (node.lineHeight ?? node.fontSize * 1.25) / node.fontSize;
    const fontSize = node.fontSize * at.scale;
    const text = node.lines.join('\n');
    const width = box.width * at.scale;
    const height = node.lines.length * fontSize * ratio;
    const id = this.unique(node.id ?? `${container?.id ?? owner}~text`);
    const align = node.align === 'middle' ? 'center' : node.align === 'end' ? 'right' : 'left';
    const placed = container
      ? { x: container.shape.box.x + (container.shape.box.width - width) / 2, y: container.shape.box.y + (container.shape.box.height - height) / 2, textAlign: 'center', verticalAlign: 'middle' }
      : { x: at.x + box.x * at.scale, y: at.y + box.y * at.scale, textAlign: align, verticalAlign: 'top' };
    const base = this.base({ ...node, stroke: node.fill ?? node.stroke, fill: undefined, strokeWidth: 1 }, opacity, groupIds, at);
    this.elements.push({
      ...base,
      id,
      type: 'text',
      x: placed.x,
      y: placed.y,
      width,
      height,
      strokeColor: node.fill ?? node.stroke ?? '#000000',
      backgroundColor: 'transparent',
      text,
      originalText: text,
      fontSize,
      fontFamily: node.mono === true ? 3 : FONT_FAMILY,
      textAlign: placed.textAlign,
      verticalAlign: placed.verticalAlign,
      lineHeight: ratio,
      autoResize: true,
      containerId: container?.id ?? null,
      roundness: null,
      boundElements: null,
    });
    container?.shape.bound.push({ id, type: 'text' });
  }

  /** Fields every Excalidraw element has, from the node's settled paint. */
  private base(node: Paint & { id?: string }, opacity: number, groupIds: string[], at: Affine): Json {
    const id = node.id ?? '';
    return {
      angle: 0,
      strokeColor: node.stroke ?? 'transparent',
      backgroundColor: node.fill ?? 'transparent',
      fillStyle: 'solid',
      strokeWidth: (node.strokeWidth ?? 1) * at.scale,
      strokeStyle: node.dash && node.dash.length > 0 ? 'dashed' : 'solid',
      roughness: 0,
      opacity: Math.round(opacity * 100),
      groupIds: [...groupIds],
      frameId: null,
      index: null,
      seed: hash(id),
      version: 1,
      versionNonce: hash(`${id}:nonce`),
      isDeleted: false,
      updated: 1,
      link: null,
      locked: false,
    };
  }

  /** Bind arrow ends to the shapes they touch, then return the elements in drawing order. */
  finish(): Json[] {
    for (const { el, start, end } of this.arrows) {
      const arrowId = el.id as string;
      for (const [key, point] of [['startBinding', start], ['endBinding', end]] as const) {
        const hit = this.nearestShape(point);
        if (hit === undefined) continue;
        el[key] = { elementId: hit.el.id, focus: 0, gap: Math.round(hit.distance * 100) / 100 };
        hit.shape.bound.push({ id: arrowId, type: 'arrow' });
      }
    }
    for (const shape of this.shapes) if (shape.bound.length === 0) shape.el.boundElements = null;
    return this.elements;
  }

  private nearestShape(p: [number, number]): { shape: Shape; el: Json; distance: number } | undefined {
    let best: { shape: Shape; el: Json; distance: number } | undefined;
    for (const shape of this.shapes) {
      const distance = outlineDistance(shape, p);
      if (distance <= BIND_DISTANCE && (best === undefined || distance < best.distance)) best = { shape, el: shape.el, distance };
    }
    return best;
  }
}

/** The points of a line that it needs to stay within `off` of where it was (Ramer, Douglas and Peucker). */
function simplified(points: readonly (readonly [number, number])[], off: number): [number, number][] {
  const [first, last] = [points[0]!, points.at(-1)!];
  const [dx, dy] = [last[0] - first[0], last[1] - first[1]];
  const length = Math.hypot(dx, dy);
  const far = points.map(([x, y]) => (length < 1e-9 ? Math.hypot(x - first[0], y - first[1]) : Math.abs((x - first[0]) * dy - (y - first[1]) * dx) / length));
  const most = Math.max(...far);
  if (points.length < 3 || most <= off) return [[...first], [...last]];
  const at = far.indexOf(most);
  return [...simplified(points.slice(0, at + 1), off).slice(0, -1), ...simplified(points.slice(at), off)];
}

function contains(box: Shape['box'], p: { x: number; y: number }): boolean {
  return p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
}

/** Distance from a point to a shape's outline (rect edges, or an ellipse approximated by scaling). */
function outlineDistance(shape: Shape, [px, py]: [number, number]): number {
  const { x, y, width, height } = shape.box;
  if (shape.round) {
    const rx = width / 2;
    const ry = height / 2;
    const dx = px - (x + rx);
    const dy = py - (y + ry);
    const r = Math.hypot(dx / rx, dy / ry);
    return Math.abs(r - 1) * Math.min(rx, ry);
  }
  const dx = Math.max(x - px, 0, px - (x + width));
  const dy = Math.max(y - py, 0, py - (y + height));
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(px - x, x + width - px, py - y, y + height - py);
}

/** FNV-1a, folded to a positive 31-bit integer: stable seeds for the same id. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0) % 0x7fffffff;
}
