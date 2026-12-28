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
 *
 * Every change of size costs a late frame itself, for the graphics card gives the picture new memory.
 * So while a picture moves it only ever gets fewer pixels, in a few large steps, and more again at
 * the earliest in the next movement.
 *
 * Some browsers take longer to bring a large picture from the graphics card onto another canvas than
 * a frame lasts. So while it moves, a painter's own canvas is shown instead (`Painter.drawOwn`), just
 * above the picture's, which is hidden and gets the picture once it rests.
 */
import type { PictureLayer } from '../frame/frame.ts';
import type { Scene } from '../frame/scene.ts';
import { Pictures, type ByHand, type OpenFile, type OwnCanvas, type Painters } from '../picture/painter.ts';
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
  /** How many times it was drawn in all. */
  draws: number;
  /** It was last drawn with fewer pixels or quickly, as it moved. */
  blurred: boolean;
  /** The painter's own canvas, once it was shown. */
  own?: HTMLCanvasElement;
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
/** Seconds between frames: slower than this, a moving picture gets fewer pixels. */
const SLOW = 1 / 40;
/** The shares of its width and height that a moving picture may be drawn with. */
const SHARES = [1, 0.75, 0.5, 0.25];
/** After it was too slow with a share so many times, that one is not tried again. */
const TRIES = 2;
/** Frames after a change of size that may be late because of it, and say nothing of how long drawing takes. */
const SETTLES = 5;
/** The least share of its width and height that a moving picture in the project's Style is drawn with. */
const LEAST = 0.5;
/** After so many movements that were too slow, the device is taken to be, and every movement starts quickly drawn. */
const SLOW_FOR_GOOD = 3;

/** A picture taken hold of. Distances are in pixels of the frame. */
export interface Hold {
  turn(right: number, down: number): void;
  zoom(by: number): void;
}

/** What the debug view says of a picture. */
export interface PictureStats {
  instance: string;
  /** `data-etoki-ready` of its canvas. */
  state: string;
  /** The pixels that the frame was last drawn with. */
  width: number;
  height: number;
  /** How many times it was drawn since it came onto the stage. */
  draws: number;
}

export class StagePictures {
  /** Kept from frame to frame, so a picture stays until its next one is ready. Bottom first, as last laid out. */
  private shown = new Map<string, Shown>();
  private readonly pictures: Pictures;
  private readonly scene: Scene;
  private readonly openStill: (still: number) => Promise<ImageBitmap>;
  private readonly drawOver: DrawOver;
  /** The one of SHARES that a moving picture is drawn with, as the frames have come so far. */
  private moving = 1;
  /** How many times each share was too slow. */
  private readonly tooSlow = new Map<number, number>();
  /** Whether a picture has been moving without a rest since, and whether its share was too slow in that time. */
  private inMovement = false;
  private wasSlow = false;
  /** What each painter's own canvas was last given, as the browser writes some of it another way. */
  private readonly styles = new WeakMap<HTMLCanvasElement, Record<string, string>>();
  /** The last call of `draw` that changed the size of a moving picture. */
  private sizedIn = -Infinity;
  /**
   * Moving pictures in the project's Style are drawn quickly. Until they rest, however fast the
   * frames then come: changing back and forth in the middle of a movement would show.
   */
  private quick = false;
  /** How many frames of this movement came too slowly, and how many movements were drawn quickly for it. */
  private slowFrames = 0;
  private slowMovements = 0;
  private lastDraw: number | undefined;
  /** The last call of `draw` that drew a moving picture, and when that was. */
  private movedIn = -Infinity;
  private movedAt = -Infinity;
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
        const shown = before.get(layer.instance) ?? { canvas: this.canvasFor(layer.instance), layer, clock, still: standIn, key: '', changed: true, moves: true, turnable: false, asked: 0, pixels: { ...this.scene.output }, drawnAt: -Infinity, drawnIn: -Infinity, draws: 0, blurred: false, over: new OverPicture(layer.instance, this.drawOver) };
        // A painter is told whether the Beat runs, so the picture is drawn again; but it is the same one, and has not moved.
        if ((shown.clock === 'running') !== (clock === 'running') && !shown.changed) Object.assign(shown, { changed: true, moves: false });
        shown.clock = clock;
        if (shown.key !== key) Object.assign(shown, { layer, still: standIn, key, changed: true, moves: true });
        return [layer.instance, shown];
      }),
    );
    for (const [instance, { own }] of before) if (!this.shown.has(instance)) own?.remove();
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
    if (this.inMovement && (now - this.movedAt) / 1000 >= STILL + this.lag && this.movedIn < this.draws - 1) this.endMovement();
    for (const shown of this.shown.values()) {
      const pixels = this.pixelsOf(shown.canvas);
      if (pixels !== undefined && (pixels.width !== shown.pixels.width || pixels.height !== shown.pixels.height)) Object.assign(shown, { pixels, changed: true });
      // The time that drawing took does not count, or what is slow would seem to rest between any two frames.
      // Drawn in the last frame too, however long ago that was, it is moving.
      const still = (now - shown.drawnAt) / 1000 >= STILL + this.lag && shown.drawnIn < this.draws - 1;
      const rests = still || !shown.moves;
      if (shown.changed) {
        if (!rests && !this.inMovement) {
          this.inMovement = true;
          if (this.moving < 1) this.sizedIn = this.draws;
        }
        // The first frame of a movement comes after a rest, but another one will follow it.
        this.fill(shown, rests ? 1 : this.moving, now, !rests && this.quick, !rests || (shown.clock === 'running' && shown.moves));
        moved ||= !rests;
        drew = true;
      } else if (shown.blurred && still) {
        this.fill(shown, 1, now);
        drew = true;
      }
      this.fitOver(shown);
    }
    // What drawing a moving picture costs shows in how long one of the next few frames takes, as the browser draws a frame or two behind.
    // Steps by the presenter draw between frames; those say nothing about it.
    if (frame > 0.004) {
      // One late frame may be a hiccup.
      if (frame > SLOW && this.draws - this.movedIn <= 3 && this.draws - this.sizedIn > SETTLES && ++this.slowFrames >= 2) this.slowDown(frame);
    }
    if (moved) [this.movedIn, this.movedAt] = [this.draws, now];
    if (drew) this.drewIn = this.draws;
  }

  /** The frames of this movement come this many seconds apart, which is too slow. */
  private slowDown(frame: number): void {
    this.slowFrames = 0;
    this.wasSlow = true;
    if (!this.quick) {
      this.quick = true;
      this.slowMovements++;
    }
    const fits = this.moving * Math.sqrt(1 / 60 / frame);
    const fewer = SHARES.filter((share) => share < this.moving);
    if (fewer.length === 0) return;
    this.tooSlow.set(this.moving, (this.tooSlow.get(this.moving) ?? 0) + 1);
    this.moving = fewer.find((share) => share <= fits) ?? fewer.at(-1)!;
    this.sizedIn = this.draws;
  }

  /** All pictures rest. After a movement that was quick enough, the next one is tried with more pixels. */
  private endMovement(): void {
    const more = SHARES.findLast((share) => share > this.moving);
    if (!this.wasSlow && more !== undefined && (this.tooSlow.get(more) ?? 0) < TRIES) this.moving = more;
    if (this.slowMovements < SLOW_FOR_GOOD) this.quick = false;
    [this.inMovement, this.wasSlow, this.slowFrames] = [false, false, 0];
  }

  /** The pictures on the stage, bottom first, for the debug view. */
  stats(): PictureStats[] {
    return [...this.shown].map(([instance, { canvas, own, draws }]) => {
      const { width, height } = own !== undefined && canvas.style.visibility === 'hidden' ? own : canvas;
      return { instance, state: canvas.dataset.etokiReady ?? 'false', width, height, draws };
    });
  }

  /** Whether any picture on the stage can be turned by hand, wherever one drags: not one that was moved aside. */
  turnable(): boolean {
    return [...this.shown.values()].some((shown) => shown.turnable && shown.layer.aside !== true);
  }

  /**
   * What can be taken hold of at a point of the frame: only the topmost picture there counts.
   * With `anywhere`, a point with nothing to hold gets the turnable picture nearest to it, but not one that was moved aside.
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
    const [nearest] = [...this.shown.values()].filter((shown) => shown.turnable && shown.layer.aside !== true).sort((a, b) => away(a) - away(b));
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

  /** The Beat runs, but its clock stands still for a moment, and nothing new is drawn. */
  wait(): void {
    this.pictures.wait();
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

  private hideOwn(own: HTMLCanvasElement): void {
    own.style.visibility = 'hidden';
    this.styles.set(own, { ...this.styles.get(own), visibility: 'hidden' });
  }

  /** Put a painter's own canvas where the picture is, and hide the picture's. The frame has `pixels` on it. */
  private showOwn(shown: Shown, { canvas: own, area, mask = '' }: OwnCanvas, pixels: Pixels): void {
    const { canvas, layer: { clip, opacity } } = shown;
    if (shown.own !== own) shown.own?.remove();
    shown.own = own;
    if (canvas.nextSibling !== own) canvas.after(own);
    const box = canvas.getBoundingClientRect();
    // As `object-fit: contain` places the picture's canvas, in the pixels of CSS.
    const css = Math.min(box.width / pixels.width, box.height / pixels.height);
    const px = (...lengths: number[]) => lengths.map((length) => `${length * css}px`).join(' ');
    const scale = pixels.width / this.scene.output.width;
    const cut = [
      Math.max(area.y, clip.y * scale),
      pixels.width - Math.min(area.x + area.width, (clip.x + clip.width) * scale),
      pixels.height - Math.min(area.y + area.height, (clip.y + clip.height) * scale),
      Math.max(area.x, clip.x * scale),
    ].map((by) => (by > 0.01 ? by : 0));
    const masked = mask !== '';
    const style: Partial<CSSStyleDeclaration> = {
      visibility: '',
      placeSelf: 'start',
      aspectRatio: 'auto',
      objectFit: 'fill',
      width: px(pixels.width),
      height: px(pixels.height),
      transform: `translate(${(box.width - pixels.width * css) / 2}px,${(box.height - pixels.height * css) / 2}px)`,
      opacity: opacity === 1 ? '' : String(opacity),
      clipPath: cut.some((by) => by > 0) ? `inset(${px(...cut)})` : '',
      maskImage: mask,
      maskComposite: masked ? 'intersect' : '',
      maskRepeat: masked ? 'no-repeat' : '',
      maskPosition: masked ? px(area.x, area.y) : '',
      maskSize: masked ? px(area.width, area.height) : '',
    };
    for (const [name, value] of Object.entries(style)) if (this.styles.get(own)?.[name] !== value) Object.assign(own.style, { [name]: value });
    this.styles.set(own, style as Record<string, string>);
    canvas.style.visibility = 'hidden';
  }

  /** Draw a picture with `share` of its width and height, but never fewer pixels than the frame, unless it is in the project's Style; that one may also be drawn quickly. While it `moves`, on the painter's own canvas if it has one. */
  private fill(shown: Shown, share: number, now: number, quickly = false, moves = false): void {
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
      canvas.style.visibility = '';
      if (shown.own !== undefined) this.hideOwn(shown.own);
      done(state === 'true' && rough ? 'moving' : state);
    };
    const done = (state: 'true' | 'moving' | 'still' | 'error') => {
      shown.draws++;
      const hand = this.pictures.byHand(layer.instance);
      shown.turnable = (state === 'true' || state === 'moving') && hand !== undefined && (hand.holdsAny?.() ?? true);
      canvas.dataset.etokiReady = state;
      this.fitOver(shown);
    };
    this.pictures
      .ready(layer, shown.clock === 'running')
      .then(({ draw, own }) => {
        if (shown.asked !== turn) return;
        const drawn = moves ? own?.(pixels, pixels.width / output.width, quick) : undefined;
        if (drawn === undefined) return show('true', (ctx) => draw(ctx, quick));
        shown.blurred = true;
        this.showOwn(shown, drawn, pixels);
        done('moving');
      })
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
