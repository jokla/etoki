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

/** The least alike square of 64 × 64 pixels in each pair of pictures: its structural similarity (SSIM, 1 when equal), and where it is. */
export async function worstSquares(chromiumBrowser: Browser, pairs: readonly (readonly [Buffer, Buffer])[]): Promise<TileScore[]> {
  const page = await chromiumBrowser.newPage();
  const found: TileScore[] = [];
  try {
    for (const [a, b] of pairs) {
      found.push(
        await page.evaluate(async (files) => {
          const TILE = 64;
          const WINDOW = 7;
          const [one, two] = await Promise.all(
            files.map(async (png) => {
              const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
              const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
              ctx.drawImage(image, 0, 0);
              return ctx.getImageData(0, 0, image.width, image.height);
            }),
          );
          if (Math.abs(one!.width - two!.width) > 2 || Math.abs(one!.height - two!.height) > 2) {
            throw new Error(`Captured sizes differ by more than 2 px: ${one!.width}×${one!.height} vs ${two!.width}×${two!.height}`);
          }
          const width = Math.min(one!.width, two!.width);
          const height = Math.min(one!.height, two!.height);
          const alike = new Float64Array(width * height);
          for (const colour of [0, 1, 2]) {
            // Sums over all pixels above and to the left, from which the sum over any window follows at once.
            const sums = Array.from({ length: 5 }, () => new Float64Array((width + 1) * (height + 1)));
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                const p = one!.data[4 * (y * one!.width + x) + colour]!;
                const q = two!.data[4 * (y * two!.width + x) + colour]!;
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
          let worst = { least: Infinity, x: 0, y: 0 };
          for (let top = 0; top < height; top += TILE) {
            for (let left = 0; left < width; left += TILE) {
              let [sum, count] = [0, 0];
              for (let y = Math.max(3, top); y < Math.min(height - 3, top + TILE); y++) for (let x = Math.max(3, left); x < Math.min(width - 3, left + TILE); x++, count++) sum += alike[y * width + x]!;
              if (count > 0 && sum / count < worst.least) worst = { least: sum / count, x: left, y: top };
            }
          }
          return worst;
        }, [a, b].map((file) => file.toString('base64'))),
      );
    }
  } finally {
    await page.close();
  }
  return found;
}
