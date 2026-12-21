import type { Box } from '../display/list.ts';
import type { FootageFrame } from '../components/footage.ts';
import type { PictureCanvas } from './painter.ts';

/**
 * Added to the time asked for, so that a time meant to be exactly a frame's start does not
 * fall just before it, on the previous frame, through rounding.
 */
export const ROUNDING = 0.001;

/** Draw a video's current frame, `size` large, into `box`. */
export function drawVideo(ctx: PictureCanvas, box: Box, image: CanvasImageSource, { width, height }: { width: number; height: number }, fit: FootageFrame['fit']): void {
  ctx.imageSmoothingQuality = 'high';
  if (fit === 'cover') {
    // The middle of the video in the box's shape; the rest is cropped.
    const scale = Math.max(box.width / width, box.height / height);
    const [w, h] = [box.width / scale, box.height / scale];
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h, box.x, box.y, box.width, box.height);
    return;
  }
  const scale = Math.min(box.width / width, box.height / height);
  ctx.drawImage(image, box.x + (box.width - width * scale) / 2, box.y + (box.height - height * scale) / 2, width * scale, height * scale);
}
