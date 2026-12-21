/**
 * The pictures on the Presentation's stage: each on its own
 * `<canvas data-etoki-picture="<instance>">`, drawn again only when what it shows changes.
 * Its `data-etoki-ready` is "true" once it shows what it was last asked to, "false" while that is
 * on its way, "still" when it cannot be drawn here and the Beat's still stands in, and "error"
 * when there is none. `data-etoki-by-hand` is "turned" once the presenter has turned it, and
 * "back" while it goes back to the Script's picture.
 *
 * What an instance draws over its picture with the role `over-picture`, such as labels that
 * point at Parts of it, fits the picture of the frame only. It is hidden while the canvas shows
 * another: turned by hand, or a still of where the Beat ends while it plays.
 */
import type { PictureLayer } from '../frame/frame.ts';
import type { Scene } from '../frame/scene.ts';
import { Pictures, type ByHand, type OpenFile, type Painters } from '../picture/painter.ts';

/** Seconds a picture turned by hand takes to go back. */
const WAY_BACK = 0.8;

interface Shown {
  canvas: HTMLCanvasElement;
  layer: PictureLayer;
  running: boolean;
  still: number | undefined;
  /** All that decides what is on the canvas, but for the presenter's hand. */
  key: string;
  /** It does not show all of this yet. */
  changed: boolean;
  /** Counts what the canvas was asked to show, so that a picture that is late does not replace a newer one. */
  asked: number;
  /** Turned by hand, or, as the share of the way, on its way back. */
  hand?: 'turned' | number;
}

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

  /** `openStill` opens one of the images that `show` names. */
  constructor(scene: Scene, painters: Painters, openFile: OpenFile, openStill: (still: number) => Promise<ImageBitmap>) {
    this.scene = scene;
    this.openStill = openStill;
    this.pictures = new Pictures(scene, painters, openFile, (instance) => {
      const shown = this.shown.get(instance);
      if (shown !== undefined) shown.changed = true;
    });
  }

  /** Open an instance's painter ahead of time, so its picture shows without delay. One that fails is reported when it is shown. */
  load(layer: PictureLayer): void {
    this.pictures.load(layer).catch(() => undefined);
  }

  /** The canvases for these pictures, bottom first. `draw` fills them. `running` says that the Beat plays, and `still` which image stands in for a picture that cannot be drawn. */
  show(layers: readonly PictureLayer[], running: boolean, still: (instance: string) => number | undefined): HTMLCanvasElement[] {
    const before = this.shown;
    this.shown = new Map(
      layers.map((layer) => {
        const standIn = still(layer.instance);
        const key = JSON.stringify([layer.data, layer.surfaces, layer.box, layer.clip, layer.opacity, running, standIn]);
        const shown = before.get(layer.instance) ?? { canvas: this.canvasFor(layer.instance), layer, running, still: standIn, key: '', changed: true, asked: 0 };
        if (shown.key !== key) Object.assign(shown, { layer, running, still: standIn, key, changed: true });
        return [layer.instance, shown];
      }),
    );
    this.pictures.restAllBut(new Set([...this.shown.values()].flatMap(({ layer }) => [layer.instance, ...(layer.surfaces ?? []).map((s) => s.instance)])));
    return [...this.shown.values()].map(({ canvas }) => canvas);
  }

  /** Draw the pictures that changed since they were last drawn, and no others. */
  draw(): void {
    for (const shown of this.shown.values()) {
      if (shown.changed) this.fill(shown);
      this.follow(shown);
    }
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
    for (const shown of this.shown.values()) if (shown.hand === 'turned') this.goBack(shown, 0);
  }

  /** Move those on their way back on by `seconds`. */
  advance(seconds: number): void {
    for (const shown of this.shown.values()) if (typeof shown.hand === 'number') this.goBack(shown, Math.min(1, shown.hand + seconds / WAY_BACK));
  }

  private goBack(shown: Shown, share: number): void {
    this.pictures.byHand(shown.layer.instance)?.back(share);
    shown.changed = true;
    if (share < 1) {
      shown.hand = share;
      shown.canvas.dataset.etokiByHand = 'back';
    } else {
      delete shown.hand;
      delete shown.canvas.dataset.etokiByHand;
    }
  }

  /** Show what lies over a picture only while the picture is the frame's. */
  private follow({ canvas, layer, hand, running }: Shown): void {
    const ready = canvas.dataset.etokiReady;
    const astray = hand !== undefined || ready === 'error' || (ready === 'still' && running);
    for (const node of canvas.parentElement?.querySelectorAll<SVGElement>(`[data-etoki-id="${CSS.escape(layer.instance)}"] [data-etoki-role="over-picture"]`) ?? []) {
      node.style.visibility = astray ? 'hidden' : '';
    }
  }

  private canvasFor(instance: string): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.scene.output.width;
    canvas.height = this.scene.output.height;
    canvas.dataset.etokiPicture = instance;
    return canvas;
  }

  private fill(shown: Shown): void {
    const { canvas, layer, still } = shown;
    shown.changed = false;
    const turn = ++shown.asked;
    canvas.dataset.etokiReady = 'false';
    const show = (state: 'true' | 'still' | 'error', draw: (ctx: CanvasRenderingContext2D) => void) => {
      if (shown.asked !== turn) return;
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      draw(ctx);
      canvas.dataset.etokiReady = state;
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
