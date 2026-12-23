/** What of an Assembly's picture is on the canvas, and how it ends there. */
import type { Box } from 'etoki';

/** Of the picture's shorter side, how far from an edge inside the frame it begins to fade: no further than the room a view leaves around the whole Assembly (FILL). */
const FADE = 0.07;

/**
 * The picture, fading out towards those of its edges that lie inside the frame, such as the one
 * above the captions: there is nothing there to be seen that would cut a Part off in a straight
 * line. `into` is kept from frame to frame, for it to be drawn in.
 */
export function softened(picture: HTMLCanvasElement, into: CanvasRenderingContext2D, edges: Record<'left' | 'top' | 'right' | 'bottom', boolean>): HTMLCanvasElement {
  if (!Object.values(edges).includes(true)) return picture;
  const { width, height } = picture;
  if (into.canvas.width !== width || into.canvas.height !== height) Object.assign(into.canvas, { width, height });
  into.globalCompositeOperation = 'copy';
  into.drawImage(picture, 0, 0);
  into.globalCompositeOperation = 'destination-in';
  const reach = FADE * Math.min(width, height);
  const fade = (from: [number, number], to: [number, number]) => {
    const gradient = into.createLinearGradient(...from, ...to);
    // Slow at both ends, so that neither shows as a line.
    for (let i = 0; i <= 8; i++) gradient.addColorStop(i / 8, `rgb(0 0 0 / ${(i / 8) ** 2 * (3 - i / 4)})`);
    into.fillStyle = gradient;
    into.fillRect(0, 0, width, height);
  };
  if (edges.left) fade([0, 0], [reach, 0]);
  if (edges.top) fade([0, 0], [0, reach]);
  if (edges.right) fade([width, 0], [width - reach, 0]);
  if (edges.bottom) fade([0, height], [0, height - reach]);
  return into.canvas;
}

/** The same fading as a CSS `mask-image`, of layers to be combined with `intersect`, for a picture that is shown itself. */
export function softMask({ width, height }: { width: number; height: number }, edges: Record<'left' | 'top' | 'right' | 'bottom', boolean>): string | undefined {
  const reach = FADE * Math.min(width, height);
  const stops = (along: number) => Array.from({ length: 9 }, (_, i) => `rgb(0 0 0 / ${(i / 8) ** 2 * (3 - i / 4)}) ${((i / 8) * reach * 100) / along}%`).join(',');
  const layers = (['left', 'top', 'right', 'bottom'] as const).filter((edge) => edges[edge]).map((edge) => `linear-gradient(to ${{ left: 'right', top: 'bottom', right: 'left', bottom: 'top' }[edge]},${stops(edge === 'left' || edge === 'right' ? width : height)})`);
  return layers.length === 0 ? undefined : layers.join(',');
}

/** The pixels of a canvas that show some of a box, and all of that box in the same pixels. */
export type Seen = Box & { whole: Box };

/** The whole pixels of the canvas that show some of `box`, and all of the box (`whole`) in the same pixels. Drawing only these keeps a close-up as quick as the rest. */
export function visible(ctx: CanvasRenderingContext2D, box: Box): Seen | undefined {
  const { a: sx, d: sy, e: dx, f: dy } = ctx.getTransform();
  return within(ctx.canvas, { x: box.x * sx + dx, y: box.y * sy + dy, width: box.width * sx, height: box.height * sy });
}

/** The same for a box that is given in the canvas's pixels. */
export function within(canvas: { width: number; height: number }, whole: Box): Seen | undefined {
  const x = Math.max(0, Math.floor(whole.x));
  const y = Math.max(0, Math.floor(whole.y));
  const width = Math.min(canvas.width, Math.ceil(whole.x + whole.width)) - x;
  const height = Math.min(canvas.height, Math.ceil(whole.y + whole.height)) - y;
  return width > 0 && height > 0 ? { whole, x, y, width, height } : undefined;
}
