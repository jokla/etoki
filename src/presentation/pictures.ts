/**
 * The pictures on the Presentation's stage: each on its own
 * `<canvas data-etoki-picture="<instance>">`, drawn again only when what it shows changes.
 * Its `data-etoki-ready` is "true" once it shows what it was last asked to, "moving" while it does
 * so with fewer pixels or quickly (below), "false" while that is on its way, "still" when it cannot be drawn here and the Beat's still stands in, and "error"
 * when there is none. `data-etoki-by-hand` is "turned" once the presenter has turned it, and
 * "back" while it goes back to the Script's picture.
 *
 * What an instance draws over its picture, such as labels, is shown only where it fits what the
 * canvas shows (over-picture.ts).
 *
 * A canvas has as many pixels as the screen shows it with: the frame's shape fitted into the
 * canvas element, times the device pixel ratio. When that changes, as on resizing the window or
 * moving it to another screen, the picture is drawn again at the new size. Painters draw in the
 * frame's pixels, scaled to the canvas, so an exported frame is drawn exactly as before.
 *
 * Drawing that many can be too slow on a large screen. While a picture moves (turned by hand, or
 * playing) and the frames come too slowly, it is drawn with fewer pixels, never fewer than the
 * frame has, and sharp again once it has stood still for a moment. One drawn in the project's
 * Style costs more, so it is also drawn quickly (`Painter.draw`), and may get fewer pixels than the
 * frame has: rougher while it moves, and just as sharp at rest.
 */
import type { PictureLayer } from '../frame/frame.ts';
import type { Scene } from '../frame/scene.ts';
import { Pictures, type ByHand, type OpenFile, type Painters } from '../picture/painter.ts';
import { OverPicture, type DrawOver } from './over-picture.ts';

/** How the Beat's clock stands: running, paused in the middle of the Beat, or between, on its first or settled frame. */
export type BeatClock = 'running' | 'paused' | 'between';

interface Shown {
  canvas: HTMLCanvasElement;
  layer: PictureLayer;
  clock: BeatClock;
  still: number | undefined;
  /** All that decides what is on the canvas, but for the presenter's hand. */
  key: string;
  /** It does not show all of this yet. */
  changed: boolean;
  /** That is because it shows something else than before, not only because the Beat started or stopped. */
  moves: boolean;
  /** It was last shown by a painter that lets a presenter turn it, not as a still. */
  turnable: boolean;
  /** Counts what the canvas was asked to show, so that a picture that is late does not replace a newer one. */
  asked: number;
  /** Turned by hand, or on its way back: the share of the way it has gone, the seconds all of it takes, and whether a Pause has stopped it there. */
  hand?: 'turned' | { share: number; seconds: number; stopped?: boolean };
  /** The canvas's size in pixels that it is drawn at when sharp. */
  pixels: Pixels;
  /** When it was last drawn: in milliseconds of `performance.now()`, and which call of `draw` it was. */
  drawnAt: number;
  drawnIn: number;
  /** It was last drawn with fewer pixels or quickly, as it moved. */
  blurred: boolean;
  over: OverPicture;
}

interface Pixels {
  width: number;
  height: number;
}

/** The most pixels a side of a picture's canvas gets, whatever the screen. */
const MOST_PIXELS = 8192;
/** Seconds a picture must stand still to count as no longer moving, and be drawn sharp. */
const STILL = 0.15;
/** Seconds between frames: slower than the first, a moving picture gets fewer pixels; quicker than the second, more again. */
const SLOW = 1 / 40;
const QUICK = 1 / 50;
/** The least share of its width and height that a moving picture in the project's Style is drawn with. */
const LEAST = 0.5;
/** After so many movements that were too slow, the device is taken to be, and every movement starts quickly drawn. */
const SLOW_FOR_GOOD = 3;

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
  /** The share of its width and height that a moving picture is drawn with, as the frames have come so far. */
  private moving = 1;
  /**
   * Moving pictures in the project's Style are drawn quickly. Until they rest, however fast the
   * frames then come: changing back and forth in the middle of a movement would show.
   */
  private quick = false;
  /** How many frames of this movement came too slowly, and how many movements were drawn quickly for it. */
  private slowFrames = 0;
  private slowMovements = 0;
  private lastDraw: number | undefined;
  /** The last call of `draw` that drew a moving picture. */
  private movedIn = -Infinity;
  /** The last that drew anything, and the seconds that drawing has lately taken. */
  private drewIn = -Infinity;
  private lag = 0;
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

  /** The canvases for these pictures, bottom first. `draw` fills them. `clock` says how the Beat stands, and `still` which image stands in for a picture that cannot be drawn. */
  show(layers: readonly PictureLayer[], clock: BeatClock, still: (instance: string) => number | undefined): HTMLCanvasElement[] {
    const before = this.shown;
    this.shown = new Map(
      layers.map((layer) => {
        const standIn = still(layer.instance);
        const key = JSON.stringify([layer.data, layer.surfaces, layer.box, layer.clip, layer.opacity, standIn]);
        const shown = before.get(layer.instance) ?? { canvas: this.canvasFor(layer.instance), layer, clock, still: standIn, key: '', changed: true, moves: true, turnable: false, asked: 0, pixels: { ...this.scene.output }, drawnAt: -Infinity, drawnIn: -Infinity, blurred: false, over: new OverPicture(layer.instance, this.drawOver) };
        // A painter is told whether the Beat runs, so the picture is drawn again; but it is the same one, and has not moved.
        if ((shown.clock === 'running') !== (clock === 'running') && !shown.changed) Object.assign(shown, { changed: true, moves: false });
        shown.clock = clock;
        if (shown.key !== key) Object.assign(shown, { layer, still: standIn, key, changed: true, moves: true });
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
    let [moved, drew] = [false, false];
    this.draws++;
    // How long drawing keeps the browser busy, which shows in one of the next few frames.
    this.lag = frame > SLOW && this.draws - this.drewIn <= 3 ? Math.min(0.5, frame) : this.lag * 0.97;
    for (const shown of this.shown.values()) {
      const pixels = this.pixelsOf(shown.canvas);
      if (pixels !== undefined && (pixels.width !== shown.pixels.width || pixels.height !== shown.pixels.height)) Object.assign(shown, { pixels, changed: true });
      // The time that drawing took does not count, or what is slow would seem to rest between any two frames.
      // Drawn in the last frame too, however long ago that was, it is moving.
      const still = (now - shown.drawnAt) / 1000 >= STILL + this.lag && shown.drawnIn < this.draws - 1;
      const rests = still || !shown.moves;
      if (shown.changed) {
        this.fill(shown, rests ? 1 : this.moving, now, !rests && this.quick);
        moved ||= !rests;
        drew = true;
      } else if (shown.blurred && still) {
        this.fill(shown, 1, now);
        drew = true;
        this.slowFrames = 0;
        if (this.slowMovements < SLOW_FOR_GOOD) this.quick = false;
      }
      this.fitOver(shown);
    }
    // What drawing a moving picture costs shows in how long one of the next few frames takes, as the browser draws a frame or two behind.
    // Steps by the presenter draw between frames; those say nothing about it.
    if (frame > 0.004) {
      if (frame > SLOW && this.draws - this.movedIn <= 3) {
        this.moving = Math.max(0.25, this.moving * Math.min(0.9, Math.max(0.5, Math.sqrt(1 / 60 / frame))));
        // One late frame may be a hiccup.
        if (++this.slowFrames >= 2 && !this.quick) {
          this.quick = true;
          this.slowMovements++;
        }
      } else if (frame < QUICK && this.draws - this.movedIn === 1) this.moving = Math.min(1, this.moving * 1.05);
    }
    if (moved) this.movedIn = this.draws;
    if (drew) this.drewIn = this.draws;
  }

  /** Whether any picture on the stage can be turned by hand. */
  turnable(): boolean {
    return [...this.shown.values()].some((shown) => shown.turnable);
  }

  /**
   * What can be taken hold of at a point of the frame: only the topmost picture there counts.
   * With `anywhere`, a point with nothing to hold gets the turnable picture nearest to it.
   */
  holdAt(x: number, y: number, anywhere = false): Hold | undefined {
    const inside = (box: PictureLayer['box']) => x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;
    const top = [...this.shown.values()].findLast(({ layer }) => inside(layer.box) && inside(layer.clip));
    if (top !== undefined) {
      const { box } = top.layer;
      if (this.pictures.byHand(top.layer.instance)?.holds((x - box.x) / box.width, (y - box.y) / box.height) === true) return this.hold(top);
    }
    if (!anywhere) return undefined;
    const away = ({ layer: { box } }: Shown) => Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y);
    const [nearest] = [...this.shown.values()].filter((shown) => shown.turnable).sort((a, b) => away(a) - away(b));
    return nearest && this.hold(nearest);
  }

  private hold(shown: Shown): Hold | undefined {
    const hand = this.pictures.byHand(shown.layer.instance);
    if (hand === undefined) return undefined;
    const act = (change: (hand: ByHand) => void) => {
      change(hand);
      shown.over.moved();
      shown.hand = 'turned';
      shown.canvas.dataset.etokiByHand = 'turned';
      Object.assign(shown, { changed: true, moves: true });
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

  /** Stop those on their way back where they are, until `advance` moves them on. */
  halt(): void {
    for (const { hand } of this.shown.values()) if (typeof hand === 'object') hand.stopped = true;
  }

  /** Move those on their way back on by the seconds that `passed`. */
  advance(passed: number): void {
    for (const shown of this.shown.values()) if (typeof shown.hand === 'object') this.goBack(shown, Math.min(1, shown.hand.share + passed / shown.hand.seconds), shown.hand.seconds);
  }

  private goBack(shown: Shown, share: number, seconds: number): void {
    this.pictures.byHand(shown.layer.instance)?.back(share);
    shown.over.moved();
    Object.assign(shown, { changed: true, moves: true });
    if (share < 1) {
      shown.hand = { share, seconds };
      shown.canvas.dataset.etokiByHand = 'back';
    } else {
      delete shown.hand;
      delete shown.canvas.dataset.etokiByHand;
    }
  }

  private fitOver({ canvas, layer, hand, clock, over }: Shown): void {
    over.fit(canvas, hand === undefined ? undefined : hand === 'turned' || hand.stopped ? 'turned' : 'back', clock !== 'between', () => this.pictures.byHand(layer.instance)?.shown?.());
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

  /** Draw a picture with `share` of its width and height, but never fewer pixels than the frame, unless it is in the project's Style; that one may also be drawn quickly. */
  private fill(shown: Shown, share: number, now: number, quickly = false): void {
    const { canvas, layer, still } = shown;
    const { output } = this.scene;
    const styled = layer.styled === true;
    const quick = quickly && styled;
    const frame = output.width / shown.pixels.width;
    const fewer = Math.min(1, Math.max(share, styled ? Math.min(LEAST, frame) : frame));
    const rough = fewer < 1 || quick;
    const pixels = fewer < 1 ? { width: Math.round(shown.pixels.width * fewer), height: Math.round(shown.pixels.height * fewer) } : shown.pixels;
    Object.assign(shown, { changed: false, moves: true, drawnAt: now, drawnIn: this.draws, blurred: rough });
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
      const hand = this.pictures.byHand(layer.instance);
      shown.turnable = state === 'true' && hand !== undefined && (hand.holdsAny?.() ?? true);
      canvas.dataset.etokiReady = state === 'true' && rough ? 'moving' : state;
      this.fitOver(shown);
    };
    this.pictures
      .ready(layer, shown.clock === 'running')
      .then((draw) => show('true', (ctx) => draw(ctx, quick)))
      .catch(async (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        const image = still === undefined ? undefined : await this.openStill(still).catch(() => undefined);
        if (image === undefined) show('error', (ctx) => drawProblem(ctx, this.scene, layer, message));
        else show('still', (ctx) => drawStill(ctx, layer, image));
      });
  }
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
