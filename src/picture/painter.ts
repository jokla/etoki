import type { Box } from '../display/list.ts';
import type { PictureLayer } from '../frame/frame.ts';

export type PictureCanvas = CanvasRenderingContext2D;

/**
 * Draws one instance's picture in the browser. Opened once, which is when it loads its files.
 * The same data gives the same pixels, in whatever order the data comes.
 */
export interface Painter<D = any> {
  /** Get what `data` shows ready to draw, e.g. decode that frame of a video. */
  ready(data: D): Promise<void>;
  /** Draw the data last made ready into `box`, in pixels of the canvas. Synchronous, so a frame is composited in one go. */
  draw(ctx: PictureCanvas, box: Box): void;
  close(): void;
}

/** Fetches a file the project names (`Component.files`), as the Script writes it. */
export type OpenFile = (name: string) => Promise<Blob>;

/** Opens a painter for an instance, given the first data it has to show. */
export type OpenPainter<D = any> = (data: D, openFile: OpenFile) => Promise<Painter<D>>;

/** The painters by Component type. */
export type Painters = ReadonlyMap<string, OpenPainter>;

/** The pictures of one Scene: each instance's painter, opened when it is first seen. */
export class Pictures {
  private readonly open = new Map<string, Promise<Painter>>();
  private readonly painters: Painters;
  private readonly openFile: OpenFile;

  constructor(painters: Painters, openFile: OpenFile) {
    this.painters = painters;
    this.openFile = openFile;
  }

  /** Get a layer ready, and return what draws it onto the frame. */
  async ready(layer: PictureLayer): Promise<(ctx: PictureCanvas) => void> {
    let opening = this.open.get(layer.instance);
    if (opening === undefined) {
      const openPainter = this.painters.get(layer.component);
      if (openPainter === undefined) throw new Error(`Component "${layer.component}" declares a picture but has no painter`);
      opening = openPainter(layer.data, this.openFile);
      this.open.set(layer.instance, opening);
    }
    const painter = await opening;
    await painter.ready(layer.data);
    return (ctx) => {
      const { clip } = layer;
      ctx.save();
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.width, clip.height);
      ctx.clip();
      ctx.globalAlpha = layer.opacity;
      painter.draw(ctx, layer.box);
      ctx.restore();
    };
  }

  async close(): Promise<void> {
    for (const painter of await Promise.allSettled(this.open.values())) if (painter.status === 'fulfilled') painter.value.close();
    this.open.clear();
  }
}
