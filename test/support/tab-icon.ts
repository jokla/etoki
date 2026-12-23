import type { Page } from 'playwright';

/** The icon that a page gives its browser tab, drawn at 16 px: its address, and how many of the 256 pixels have ink. */
export async function drawnTabIcon(page: Page): Promise<{ url: string; inked: number }> {
  return page.evaluate(async () => {
    const url = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ?? '';
    const image = new Image(16, 16);
    image.src = url;
    await image.decode();
    const context = new OffscreenCanvas(16, 16).getContext('2d')!;
    context.drawImage(image, 0, 0, 16, 16);
    const { data } = context.getImageData(0, 0, 16, 16);
    let inked = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 128) inked++;
    return { url, inked };
  });
}
