/**
 * The pictures on the Presentation's stage: each on its own
 * `<canvas data-etoki-picture="<instance>">`, drawn again only when what it shows changes.
 * Its `data-etoki-ready` is "true" once it shows what it was last asked to, "moving" while it does
 * so with fewer pixels (below), "false" while that is on its way, "still" when it cannot be drawn here and the Beat's still stands in, and "error"
 * when there is none. `data-etoki-by-hand` is "turned" once the presenter has turned it, and
 * "back" while it goes back to the Script's picture.
 *
 * What an instance draws over its picture with the role `over-picture`, such as labels that
 * point at Parts of it, fits one picture only. It is hidden while the canvas shows a still of
 * where the Beat ends, in the middle of that Beat. Once the picture is turned by hand it fades
 * out, and once it has rested, fades in drawn anew for what the canvas shows (`ByHand.shown`).
 * On the way back it fades out, and fades in as the frame has it once the picture is back.
 *
 * A canvas has as many pixels as the screen shows it with: the frame's shape fitted into the
 * canvas element, times the device pixel ratio. When that changes, as on resizing the window or
 * moving it to another screen, the picture is drawn again at the new size. Painters draw in the
 * frame's pixels, scaled to the canvas, so an exported frame is drawn exactly as before.
 *
 * Drawing that many can be too slow on a large screen. While a picture moves (turned by hand, or
 * playing) and the frames come too slowly, it is drawn with fewer pixels, never fewer than the
 * frame has, and sharp again once it has stood still for a moment.
 */
import type { PictureLayer } from '../frame/frame.ts';
import type { Scene } from '../frame/scene.ts';
import { Pictures, type ByHand, type OpenFile, type Painters } from '../picture/painter.ts';

interface Shown {
  canvas: HTMLCanvasElement;
  layer: PictureLayer;
  running: boolean;
  /** The Beat is in the middle, whether or not it runs. */
  middle: boolean;
  still: number | undefined;
  /** All that decides what is on the canvas, but for the presenter's hand. */
  key: string;
  /** It does not show all of this yet. */
  changed: boolean;
  /** It was last shown by a painter that lets a presenter turn it, not as a still. */
  turnable: boolean;
  /** Counts what the canvas was asked to show, so that a picture that is late does not replace a newer one. */
  asked: number;
  /** Turned by hand, or on its way back: the share of the way it has gone, and the seconds all of it takes. */
  hand?: 'turned' | { share: number; seconds: number };
  /** The canvas's size in pixels that it is drawn at when sharp. */
  pixels: Pixels;
  /** When it was last drawn: in milliseconds of `performance.now()`, and which call of `draw` it was. */
  drawnAt: number;
  drawnIn: number;
  /** It was last drawn with fewer pixels, as it moved. */
  blurred: boolean;
  over: Over;
}

/** How what lies over a picture is shown. */
interface Over {
  /** 0..1, as it fades. */
  seen: number;
  /** When `seen` was last moved on, and when the picture was last turned or zoomed by hand: in milliseconds of `performance.now()`. */
  at: number;
  turnedAt: number;
  /** What was drawn for the turned picture, inside each group, kept while it fades out; and for which `ByHand.shown`. */
  turned?: { data: unknown; markup: string[] };
}

/** Draws what an instance's Component draws over its picture for what the picture shows: what goes inside each `over-picture` group. */
export type DrawOver = (instance: string, shown: unknown) => string[];

interface Pixels {
  width: number;
  height: number;
}

/** The most pixels a side of a picture's canvas gets, whatever the screen. */
const MOST_PIXELS = 8192;
/** Seconds a picture must stand still to count as no longer moving, and be drawn sharp. */
const STILL = 0.15;
/** Seconds a turned picture must stand still before what lies over it is drawn for it. */
const REST = 0.3;
/** Seconds that what lies over a picture takes to fade in or out. */
const FADE = 0.2;
/** Seconds between frames: slower than the first, a moving picture gets fewer pixels; quicker than the second, more again. */
const SLOW = 1 / 40;
const QUICK = 1 / 50;

/** A picture taken hold of. Distances are in pixels of the frame. */
export interface Hold {
  turn(right: number, down: number): void;
  zoom(by: number): void;
}

export class StagePictures {
  /** Kept from frame to frame, so a picture stays until its next one is ready. Bottom first, as last laid out. */
  private shown = new Map<string, Shown>();
  private readonly pictures: Pictures;
  private readonly scene: Scene;
  private readonly openStill: (still: number) => Promise<ImageBitmap>;
  private readonly drawOver: DrawOver;
  /** What the frame drew inside each group that was drawn anew. */
  private readonly asFramed = new WeakMap<Element, string>();
  /** For which `ByHand.shown` a group holds what it does. */
  private readonly drawnFor = new WeakMap<Element, unknown>();
  /** The share of its width and height that a moving picture is drawn with, as the frames have come so far. */
  private moving = 1;
  private lastDraw: number | undefined;
  /** The last call of `draw` that drew a moving picture. */
  private movedIn = -Infinity;
  private draws = 0;

  /** `openStill` opens one of the images that `show` names. */
  constructor(scene: Scene, painters: Painters, openFile: OpenFile, openStill: (still: number) => Promise<ImageBitmap>, drawOver: DrawOver) {
    this.scene = scene;
    this.openStill = openStill;
    this.drawOver = drawOver;
    this.pictures = new Pictures(scene, painters, openFile, (instance) => {
      const shown = this.shown.get(instance);
      if (shown !== undefined) shown.changed = true;
    });
  }

  /** Open an instance's painter ahead of time, so its picture shows without delay. One that fails is reported when it is shown. */
  load(layer: PictureLayer): void {
    this.pictures.load(layer).catch(() => undefined);
  }

  /** The canvases for these pictures, bottom first. `draw` fills them. `running` says that the Beat plays and is not paused, `middle` that it has neither yet to start nor ended, and `still` which image stands in for a picture that cannot be drawn. */
  show(layers: readonly PictureLayer[], running: boolean, middle: boolean, still: (instance: string) => number | undefined): HTMLCanvasElement[] {
    const before = this.shown;
    this.shown = new Map(
      layers.map((layer) => {
        const standIn = still(layer.instance);
        const key = JSON.stringify([layer.data, layer.surfaces, layer.box, layer.clip, layer.opacity, running, standIn]);
        const shown = before.get(layer.instance) ?? { canvas: this.canvasFor(layer.instance), layer, running, middle, still: standIn, key: '', changed: true, turnable: false, asked: 0, pixels: { ...this.scene.output }, drawnAt: -Infinity, drawnIn: -Infinity, blurred: false, over: { seen: 1, at: 0, turnedAt: -Infinity } };
        shown.middle = middle;
        if (shown.key !== key) Object.assign(shown, { layer, running, still: standIn, key, changed: true });
        return [layer.instance, shown];
      }),
    );
    this.pictures.restAllBut(new Set([...this.shown.values()].flatMap(({ layer }) => [layer.instance, ...(layer.surfaces ?? []).map((s) => s.instance)])));
    return [...this.shown.values()].map(({ canvas }) => canvas);
  }

  /** Draw the pictures that changed since they were last drawn, and no others. */
  draw(): void {
    const now = performance.now();
    const frame = this.lastDraw === undefined ? 0 : (now - this.lastDraw) / 1000;
    this.lastDraw = now;
    let moved = false;
    this.draws++;
    for (const shown of this.shown.values()) {
      const pixels = this.pixelsOf(shown.canvas);
      if (pixels !== undefined && (pixels.width !== shown.pixels.width || pixels.height !== shown.pixels.height)) Object.assign(shown, { pixels, changed: true });
      // Drawn in the last frame too, however long ago that was, it is moving.
      const still = (now - shown.drawnAt) / 1000 >= STILL && shown.drawnIn < this.draws - 1;
      if (shown.changed) {
        this.fill(shown, still ? 1 : this.moving, now);
        moved ||= !still;
      } else if (shown.blurred && still) this.fill(shown, 1, now);
      this.follow(shown);
    }
    // What drawing a moving picture costs shows in how long one of the next few frames takes, as the browser draws a frame or two behind.
    // Steps by the presenter draw between frames; those say nothing about it.
    if (frame > 0.004) {
      if (frame > SLOW && this.draws - this.movedIn <= 3) this.moving = Math.max(0.25, this.moving * Math.min(0.9, Math.max(0.5, Math.sqrt(1 / 60 / frame))));
      else if (frame < QUICK && this.draws - this.movedIn === 1) this.moving = Math.min(1, this.moving * 1.05);
    }
    if (moved) this.movedIn = this.draws;
  }

  /** Whether any picture on the stage can be turned by hand. */
  turnable(): boolean {
    return [...this.shown.values()].some((shown) => shown.turnable);
  }

  /** What can be taken hold of at a point of the frame: only the topmost picture there counts. */
  holdAt(x: number, y: number): Hold | undefined {
    const inside = (box: PictureLayer['box']) => x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;
    const shown = [...this.shown.values()].findLast(({ layer }) => inside(layer.box) && inside(layer.clip));
    if (shown === undefined) return undefined;
    const hand = this.pictures.byHand(shown.layer.instance);
    const { box } = shown.layer;
    if (hand?.holds((x - box.x) / box.width, (y - box.y) / box.height) !== true) return undefined;
    const act = (change: (hand: ByHand) => void) => {
      change(hand);
      shown.over.turnedAt = performance.now();
      shown.hand = 'turned';
      shown.canvas.dataset.etokiByHand = 'turned';
      shown.changed = true;
    };
    return {
      turn: (right, down) => {
        const side = Math.min(shown.layer.box.width, shown.layer.box.height);
        act((h) => h.turn(right / side, down / side));
      },
      zoom: (by) => act((h) => h.zoom(by)),
    };
  }

  /** Let pictures turned by hand go back to the Script's. `advance` brings them there. */
  letGo(): void {
    for (const shown of this.shown.values()) if (shown.hand === 'turned') this.goBack(shown, 0, this.pictures.byHand(shown.layer.instance)?.wayBack() ?? 0);
  }

  /** Move those on their way back on by the seconds that `passed`. */
  advance(passed: number): void {
    for (const shown of this.shown.values()) if (typeof shown.hand === 'object') this.goBack(shown, Math.min(1, shown.hand.share + passed / shown.hand.seconds), shown.hand.seconds);
  }

  private goBack(shown: Shown, share: number, seconds: number): void {
    this.pictures.byHand(shown.layer.instance)?.back(share);
    shown.changed = true;
    if (share < 1) {
      shown.hand = { share, seconds };
      shown.canvas.dataset.etokiByHand = 'back';
    } else {
      delete shown.hand;
      delete shown.canvas.dataset.etokiByHand;
    }
  }

  /** Show what lies over a picture only where it fits what the canvas shows. */
  private follow({ canvas, layer, hand, middle, over }: Shown): void {
    const groups = canvas.parentElement?.querySelectorAll<SVGElement>(`[data-etoki-id="${CSS.escape(layer.instance)}"] [data-etoki-role="over-picture"]`) ?? [];
    const ready = canvas.dataset.etokiReady;
    const now = performance.now();
    const passed = (now - over.at) / 1000;
    over.at = now;
    if (ready === 'error' || (ready === 'still' && middle)) {
      over.seen = 0;
      for (const group of groups) setStyle(group, 0);
      return;
    }
    // A still is never turned.
    const turned = ready === 'still' ? undefined : hand;
    const data = turned === 'turned' && (now - over.turnedAt) / 1000 >= REST ? this.pictures.byHand(layer.instance)?.shown?.() : undefined;
    if (turned === undefined) delete over.turned;
    else if (data !== undefined && over.turned?.data !== data) {
      // What was there before is gone at once, not moved to its new place.
      if (over.turned === undefined) over.seen = 0;
      over.turned = { data, markup: this.drawOver(layer.instance, data) };
    }
    const fits = turned === undefined || data !== undefined;
    over.seen = Math.min(1, Math.max(0, over.seen + (fits ? passed : -passed) / FADE));
    [...groups].forEach((group, i) => {
      if (turned === undefined) {
        const framed = this.asFramed.get(group);
        if (framed !== undefined) {
          group.innerHTML = framed;
          this.asFramed.delete(group);
          this.drawnFor.delete(group);
        }
      } else if (over.turned !== undefined && this.drawnFor.get(group) !== over.turned.data) {
        if (!this.asFramed.has(group)) this.asFramed.set(group, group.innerHTML);
        group.innerHTML = over.turned.markup[i] ?? '';
        this.drawnFor.set(group, over.turned.data);
      }
      setStyle(group, over.seen);
    });
  }

  /** How many pixels the screen shows a canvas with, or undefined while it is not shown. */
  private pixelsOf(canvas: HTMLCanvasElement): { width: number; height: number } | undefined {
    const { width, height } = this.scene.output;
    const shown = canvas.getBoundingClientRect();
    const scale = Math.min(shown.width / width, shown.height / height) * devicePixelRatio;
    if (!(scale > 0)) return undefined;
    const fit = Math.min(scale, MOST_PIXELS / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * fit)), height: Math.max(1, Math.round(height * fit)) };
  }

  private canvasFor(instance: string): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.scene.output.width;
    canvas.height = this.scene.output.height;
    canvas.dataset.etokiPicture = instance;
    return canvas;
  }

  /** Draw a picture with `share` of its width and height, but never fewer pixels than the frame. */
  private fill(shown: Shown, share: number, now: number): void {
    const { canvas, layer, still } = shown;
    const { output } = this.scene;
    const fewer = Math.min(1, Math.max(share, output.width / shown.pixels.width));
    const pixels = fewer < 1 ? { width: Math.round(shown.pixels.width * fewer), height: Math.round(shown.pixels.height * fewer) } : shown.pixels;
    Object.assign(shown, { changed: false, drawnAt: now, drawnIn: this.draws, blurred: fewer < 1 });
    const turn = ++shown.asked;
    canvas.dataset.etokiReady = 'false';
    const show = (state: 'true' | 'still' | 'error', draw: (ctx: CanvasRenderingContext2D) => void) => {
      if (shown.asked !== turn) return;
      // Resized only now, as resizing empties the canvas.
      if (canvas.width !== pixels.width || canvas.height !== pixels.height) Object.assign(canvas, pixels);
      const ctx = canvas.getContext('2d')!;
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(pixels.width / output.width, 0, 0, pixels.height / output.height, 0, 0);
      draw(ctx);
      ctx.resetTransform();
      shown.turnable = state === 'true' && this.pictures.byHand(layer.instance) !== undefined;
      canvas.dataset.etokiReady = state === 'true' && pixels !== shown.pixels ? 'moving' : state;
      this.follow(shown);
    };
    this.pictures
      .ready(layer, shown.running)
      .then((draw) => show('true', draw))
      .catch(async (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        const image = still === undefined ? undefined : await this.openStill(still).catch(() => undefined);
        if (image === undefined) show('error', (ctx) => drawProblem(ctx, this.scene, layer, message));
        else show('still', (ctx) => drawStill(ctx, layer, image));
      });
  }
}

/** Show a group as much as `seen` says, touching it only where that changes, and leaving it as the frame has it when all of it is seen. */
function setStyle(group: SVGElement, seen: number): void {
  const visibility = seen === 0 ? 'hidden' : '';
  const opacity = seen === 0 || seen === 1 ? '' : String(seen);
  if (group.style.visibility !== visibility) group.style.visibility = visibility;
  if (group.style.opacity !== opacity) group.style.opacity = opacity;
  if (group.getAttribute('style') === '') group.removeAttribute('style');
}

function drawStill(ctx: CanvasRenderingContext2D, { box, clip, opacity }: PictureLayer, image: ImageBitmap): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(clip.x, clip.y, clip.width, clip.height);
  ctx.clip();
  ctx.globalAlpha = opacity;
  ctx.drawImage(image, box.x, box.y, box.width, box.height);
  ctx.restore();
}

/** Say in the picture's place why it is missing. */
function drawProblem(ctx: CanvasRenderingContext2D, { theme, output }: Scene, { box }: PictureLayer, message: string): void {
  ctx.fillStyle = theme.surface;
  ctx.fillRect(box.x, box.y, box.width, box.height);
  ctx.fillStyle = theme.warning;
  ctx.font = `${Math.round(output.height / 30)}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(message, box.x + box.width / 2, box.y + box.height / 2, box.width * 0.9);
}
