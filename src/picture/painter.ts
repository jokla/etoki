import type { Box } from '../display/list.ts';
import type { PictureLayer, SurfaceLayer } from '../frame/frame.ts';
import { preparedFile, type Scene } from '../frame/scene.ts';

export type PictureCanvas = CanvasRenderingContext2D;

/**
 * Draws one instance's picture in the browser. Opened once, which is when it loads its files.
 * The same data gives the same pixels, in whatever order the data comes.
 */
export interface Painter<D = any> {
  /**
   * Get what `data` shows ready to draw, e.g. decode that frame of a video. `running` says that
   * the clock is moving, as it is while the Presentation plays a Beat: the data that follows
   * carries on from this at normal speed. Without it, the picture must be exactly this data's.
   * `surfaces` are the pictures of other instances to draw on its elements now (`Component.surface`),
   * ready to draw; elements without one show as they are.
   */
  ready(data: D, running: boolean, surfaces: readonly SurfacePicture[]): Promise<void>;
  /**
   * Draw the data last made ready into `box`, in pixels of the canvas. Synchronous, so a frame is composited in one go.
   * `quick` says that the picture is moving and frames come too slowly: draw it rougher where that
   * saves time. It is drawn again without once it rests. Exports never ask for it.
   */
  draw(ctx: PictureCanvas, box: Box, quick?: boolean): void;
  /**
   * Draw the same on a canvas of the painter's own, to be put on the page itself: for a painter that
   * draws on the graphics card. Some browsers bring a picture from there onto another canvas so
   * slowly that a large one cannot move smoothly. The frame has `pixels`, and `box` is in them.
   * The Presentation asks for it while the picture moves; exports never do. Undefined where there is nothing to show.
   */
  drawOwn?(pixels: { width: number; height: number }, scale: number, box: Box, quick: boolean): OwnCanvas | undefined;
  /**
   * The Beat runs, but its clock stands still for a moment, as while it waits for the voice, so no new data comes: hold what
   * plays by itself and must not get ahead. Called for each frame of that.
   */
  wait?(): void;
  /** The picture is not on screen for now: stop anything that runs by itself, and forget what was done by hand. */
  rest?(): void;
  /** Present when a presenter can turn the picture by hand, as the Presentation lets them. Exports never use it. */
  byHand?: ByHand<D>;
  close(): void;
}

/** A painter's own canvas, always the same one. It has all of the frame's pixels that were asked for. */
export interface OwnCanvas {
  canvas: HTMLCanvasElement;
  /** The part of it that is to be seen, in its pixels. */
  area: Box;
  /** A CSS `mask-image` for that part, with which it looks as `draw` draws it, if it needs one. All its layers are to be combined with `intersect`. */
  mask?: string;
}

/** A layer that is ready: what draws it. */
export interface ReadyPicture {
  /** Onto the frame. */
  draw(ctx: PictureCanvas, quick?: boolean): void;
  /** On the painter's own canvas, if it has one: `Painter.drawOwn`, still without the layer's clip and opacity. */
  own?(pixels: { width: number; height: number }, scale: number, quick: boolean): OwnCanvas | undefined;
}

/** Another instance's picture, to be drawn on an element of this one, such as Footage on a Part. */
export interface SurfacePicture {
  element: string;
  /** Draw it into `box` of a canvas, turned and faded as the Script says. The rest of the box is left as it is. Synchronous. */
  draw(ctx: PictureCanvas, box: Box): void;
}

/**
 * Turning a picture by hand. What is done here stays, also while the data changes, until `back`
 * has brought it to its end; from then on, and before any of it, the picture is exactly its
 * data's. Each takes effect with the next `draw`.
 */
export interface ByHand<D = any> {
  /** Whether there is something to take hold of at a point of the picture as last drawn, in shares (0..1) of its width and height. */
  holds(x: number, y: number): boolean;
  /** Whether there is something to take hold of anywhere in the picture as last drawn: not while all of it is still to appear, or has gone. Without it, there always is. */
  holdsAny?(): boolean;
  /** Turn it as a drag to the right and down does, in shares of the picture's shorter side. */
  turn(right: number, down: number): void;
  /** Make it look bigger: 2 is twice as big, 0.5 half. */
  zoom(by: number): void;
  /** How many seconds the way back is to take from where it is now. */
  wayBack(): number;
  /** Bring it back to what the data says. The caller lets `share` rise from 0, where it was left, to 1, where it is back. */
  back(share: number): void;
  /**
   * What the last `draw` showed, as this picture's data, where the hand made that differ from the
   * data it was given; undefined where it did not. The same object until the next `draw`. Once a
   * turned picture rests, the Presentation has its Component draw what lies over it for this
   * (`DrawContext.shown`), such as labels; without it, that stays hidden until the picture is back.
   */
  shown?(): D | undefined;
}

/**
 * Fetches a file by name: one a Plugin prepared for the instance's Model, or one the project names
 * (`Component.files`), as the Script writes it. The Blob's type is not set.
 */
export type OpenFile = (name: string) => Promise<Blob>;

/**
 * Opens a painter for an instance, given the first data it has to show. It calls `changed` when
 * the same data has to be got ready and drawn again, for example because the browser took away
 * what it draws with. While it cannot draw, `ready` throws; the Presentation then shows the
 * Beat's still, if the Component asks for stills (`Component.still`).
 */
export type OpenPainter<D = any> = (data: D, openFile: OpenFile, changed: () => void) => Promise<Painter<D>>;

/** The painters by Component type. */
export type Painters = ReadonlyMap<string, OpenPainter>;

/** The pictures of one Scene: each instance's painter, opened when it is first seen. */
export class Pictures {
  private readonly open = new Map<string, Promise<Painter>>();
  private readonly opened = new Map<string, Painter>();
  private readonly painters: Painters;
  private readonly openFile: OpenFile;
  private readonly scene: Scene;
  private readonly changed: (instance: string) => void;

  /** `openFile` is given the name a file has in the project (`Project.files`); `changed` the instance whose picture has to be drawn again. */
  constructor(scene: Scene, painters: Painters, openFile: OpenFile, changed: (instance: string) => void = () => undefined) {
    this.scene = scene;
    this.painters = painters;
    this.openFile = openFile;
    this.changed = changed;
  }

  /** Open an instance's painter ahead of time, with those of the pictures drawn on it, so its picture shows without delay. */
  load(layer: PictureLayer | SurfaceLayer): Promise<Painter> {
    if ('surfaces' in layer) for (const surface of layer.surfaces ?? []) this.load(surface).catch(() => undefined);
    let opening = this.open.get(layer.instance);
    if (opening === undefined) {
      const openPainter = this.painters.get(layer.component);
      if (openPainter === undefined) throw new Error(`Component "${layer.component}" declares a picture but has no painter${layer.component.includes('/') ? ' in its Plugin\'s "painters" module' : ''}`);
      opening = openPainter(layer.data, (name) => this.openFile(preparedFile(this.scene, layer.instance, name)), () => this.changed(layer.instance));
      opening.then((painter) => this.opened.set(layer.instance, painter), () => undefined);
      this.open.set(layer.instance, opening);
    }
    return opening;
  }

  /** How to turn an instance's picture by hand, once it is open and if it can be. */
  byHand(instance: string): ByHand | undefined {
    return this.opened.get(instance)?.byHand;
  }

  /** Get a layer ready, and return what draws it. */
  async ready(layer: PictureLayer, running = false): Promise<ReadyPicture> {
    const painter = await this.load(layer);
    const surfaces = await Promise.all((layer.surfaces ?? []).map((surface) => this.surface(surface, running)));
    await painter.ready(layer.data, running, surfaces);
    const draw: ReadyPicture['draw'] = (ctx, quick = false) => {
      const { clip } = layer;
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.width, clip.height);
      ctx.clip();
      ctx.globalAlpha = layer.opacity;
      painter.draw(ctx, layer.box, quick);
      ctx.restore();
    };
    if (painter.drawOwn === undefined) return { draw };
    const { x, y, width, height } = layer.box;
    return { draw, own: (pixels, scale, quick) => painter.drawOwn!(pixels, scale, { x: x * scale, y: y * scale, width: width * scale, height: height * scale }, quick) };
  }

  /** Get a picture drawn on another one ready, and say how to draw it there. */
  private async surface(layer: SurfaceLayer, running: boolean): Promise<SurfacePicture> {
    const painter = await this.load(layer);
    await painter.ready(layer.data, running, []);
    const { element, turn, opacity } = layer;
    return {
      element,
      draw(ctx, { x, y, width, height }) {
        ctx.save();
        ctx.globalAlpha *= opacity;
        ctx.translate(x + width / 2, y + height / 2);
        ctx.rotate((turn * Math.PI) / 180);
        const [w, h] = turn % 180 === 0 ? [width, height] : [height, width];
        painter.draw(ctx, { x: -w / 2, y: -h / 2, width: w, height: h });
        ctx.restore();
      },
    };
  }

  /** The clock stands still for a moment, though the Beat runs. */
  wait(): void {
    for (const painter of this.opened.values()) painter.wait?.();
  }

  /** Let every picture rest but those of these instances. */
  restAllBut(shown: ReadonlySet<string>): void {
    for (const [instance, painter] of this.open) if (!shown.has(instance)) painter.then((p) => p.rest?.(), () => undefined);
  }

  async close(): Promise<void> {
    for (const painter of await Promise.allSettled(this.open.values())) if (painter.status === 'fulfilled') painter.value.close();
    this.open.clear();
    this.opened.clear();
  }
}
