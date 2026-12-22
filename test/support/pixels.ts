/** Reads pixels back from a rendered MP4, decoded in Playwright's pinned Chromium. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

export type Rgb = [number, number, number];

const mediabunny = join(import.meta.dirname, '../../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs');

/** The colours at `points` in every frame of an MP4. */
export async function pixelsAt(file: string, points: readonly (readonly [number, number])[]): Promise<Rgb[][]> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // WebCodecs needs a secure context, which localhost is; nothing leaves the machine.
    const bodies: Record<string, { body: Buffer | string; contentType: string }> = {
      '/': { body: `<!doctype html><script type="module">import * as mediabunny from '/mediabunny.mjs'; window.mediabunny = mediabunny</script>`, contentType: 'text/html' },
      '/mediabunny.mjs': { body: readFileSync(mediabunny), contentType: 'text/javascript' },
      '/file': { body: readFileSync(file), contentType: 'video/mp4' },
    };
    await page.route('**/*', (route) => {
      const found = bodies[new URL(route.request().url()).pathname];
      return found === undefined ? route.abort() : route.fulfill(found);
    });
    await page.goto('http://localhost/');
    return await page.evaluate(
      async (points) => {
        const read = (ctx: CanvasRenderingContext2D) => points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3) as [number, number, number]);
        const blob = await (await fetch('/file')).blob();
        const { Input, BlobSource, MP4, CanvasSink } = (window as unknown as { mediabunny: typeof import('mediabunny') }).mediabunny;
        const track = (await new Input({ formats: [MP4], source: new BlobSource(blob) }).getPrimaryVideoTrack())!;
        const frames: [number, number, number][][] = [];
        for await (const { canvas } of new CanvasSink(track).canvases()) frames.push(read((canvas as HTMLCanvasElement).getContext('2d')!));
        return frames;
      },
      points.map(([x, y]) => [x, y] as [number, number]),
    );
  } finally {
    await browser.close();
  }
}

/** The colours at `points` in an image file, exactly as stored. */
export async function imagePixelsAt(file: string, points: readonly (readonly [number, number])[]): Promise<Rgb[]> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(
      async ([png, points]) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3) as [number, number, number]);
      },
      [readFileSync(file).toString('base64'), points.map(([x, y]) => [x, y] as [number, number])] as const,
    );
  } finally {
    await browser.close();
  }
}
