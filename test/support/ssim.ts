/**
 * Tile-by-tile structural similarity (SSIM) between pairs of PNG captures, run in Chromium's
 * OffscreenCanvas. One score for a whole frame would hide a missing label, so each pair reports
 * its worst 64 × 64 tile.
 */
import type { Browser } from 'playwright';

/** How alike the least alike 64 × 64 square of each Beat must be. */
export const SSIM_LIMIT = 0.9;

export interface TileScore {
  least: number;
  x: number;
  y: number;
}

/**
 * The same for pictures from another system than Chromium's, and squares of 40 × 40 CSS pixels. Measured on 30 December 2026 on an
 * iPhone and two iPads (simulated), an Android phone and Chromium with touch: 0.88 and more as they should be, 0.84 and less with
 * any one label missing.
 */
export const DEVICE_SSIM_LIMIT = 0.86;

/**
 * The least alike square of 64 × 64 pixels in each pair of pictures: its structural similarity (SSIM, 1 when equal), and where it is.
 *
 * `density` is for pictures from another system than Chromium's, which draws letters its own way: how many of their pixels make a
 * CSS pixel. They are first made smaller by it, as thinner strokes else count as much as a missing label. The squares are then 40
 * wide, so that a label on a phone fills most of one, and may be off by up to 2 of the pictures' pixels, as iOS puts letters a
 * little lower.
 */
export async function worstSquares(chromiumBrowser: Browser, pairs: readonly (readonly [Buffer, Buffer])[], density?: number): Promise<TileScore[]> {
  const page = await chromiumBrowser.newPage();
  const found: TileScore[] = [];
  try {
    for (const [a, b] of pairs) {
      found.push(
        await page.evaluate(async ({ files, scale, shift, TILE }) => {
          const WINDOW = 7;
          const [first, second] = (await Promise.all(files.map(async (png) => createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())))) as [ImageBitmap, ImageBitmap];
          if (Math.abs(first.width - second.width) > 2 * scale || Math.abs(first.height - second.height) > 2 * scale) {
            throw new Error(`Captured sizes differ by more than ${2 * scale} px: ${first.width}×${first.height} vs ${second.width}×${second.height}`);
          }
          const width = Math.floor(Math.min(first.width, second.width) / scale);
          const height = Math.floor(Math.min(first.height, second.height) / scale);
          const pixels = (image: ImageBitmap, right: number, down: number) => {
            const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(image, right / scale, down / scale, image.width / scale, image.height / scale);
            return ctx.getImageData(0, 0, width, height).data;
          };
          /** How alike each square is, from left to right and from top to bottom. */
          const squares = (one: Uint8ClampedArray, two: Uint8ClampedArray) => {
            const alike = new Float64Array(width * height);
            for (const colour of [0, 1, 2]) {
              // Sums over all pixels above and to the left, from which the sum over any window follows at once.
              const sums = Array.from({ length: 5 }, () => new Float64Array((width + 1) * (height + 1)));
              for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                  const p = one[4 * (y * width + x) + colour]!;
                  const q = two[4 * (y * width + x) + colour]!;
                  const at = (y + 1) * (width + 1) + x + 1;
                  [p, q, p * p, q * q, p * q].forEach((value, i) => (sums[i]![at] = value + sums[i]![at - 1]! + sums[i]![at - width - 1]! - sums[i]![at - width - 2]!));
                }
              }
              const n = WINDOW * WINDOW;
              for (let y = 0; y + WINDOW <= height; y++) {
                for (let x = 0; x + WINDOW <= width; x++) {
                  const at = y * (width + 1) + x;
                  const down = WINDOW * (width + 1);
                  const [p, q, pp, qq, pq] = sums.map((s) => (s[at + down + WINDOW]! - s[at + down]! - s[at + WINDOW]! + s[at]!) / n) as [number, number, number, number, number];
                  const ssim = ((2 * p * q + 6.5025) * (2 * (pq - p * q) + 58.5225)) / ((p * p + q * q + 6.5025) * (pp - p * p + qq - q * q + 58.5225));
                  alike[(y + 3) * width + x + 3]! += ssim / 3;
                }
              }
            }
            const found: { least: number; x: number; y: number }[] = [];
            for (let top = 0; top < height; top += TILE) {
              for (let left = 0; left < width; left += TILE) {
                let [sum, count] = [0, 0];
                for (let y = Math.max(3, top); y < Math.min(height - 3, top + TILE); y++) for (let x = Math.max(3, left); x < Math.min(width - 3, left + TILE); x++, count++) sum += alike[y * width + x]!;
                if (count > 0) found.push({ least: sum / count, x: left, y: top });
              }
            }
            return found;
          };
          const reference = pixels(first, 0, 0);
          let best = squares(reference, pixels(second, 0, 0));
          for (let down = -shift; down <= shift; down++) {
            for (let right = -shift; right <= shift; right++) {
              if (right === 0 && down === 0) continue;
              const moved = squares(reference, pixels(second, right, down));
              best = best.map((square, i) => (moved[i]!.least > square.least ? moved[i]! : square));
            }
          }
          return best.reduce((worst, square) => (square.least < worst.least ? square : worst));
        }, { files: [a, b].map((file) => file.toString('base64')), ...(density === undefined ? { scale: 1, shift: 0, TILE: 64 } : { scale: density, shift: 2, TILE: 40 }) }),
      );
    }
  } finally {
    await page.close();
  }
  return found;
}
