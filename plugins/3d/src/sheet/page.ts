import type { Page as Browser } from 'playwright';
import type { Draw, Page } from './layout.ts';

/** A sheet page as PNG bytes, drawn on a canvas in the page Etoki opens: that has the fonts, which the rest of the sheet does not need. */
export async function drawPage(browser: Browser, page: Page): Promise<Uint8Array> {
  const prepared = page.draw.map((item) => (item.kind === 'image' ? { ...item, rgba: Buffer.from(item.rgba.buffer, item.rgba.byteOffset, item.rgba.byteLength).toString('base64') } : item));
  const base64 = await browser.evaluate(
    ({ width, height, draw }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext('2d')!;
      const FONT = 'system-ui, "DejaVu Sans", Arial, sans-serif';
      for (const item of draw as (Draw & { rgba?: string })[]) {
        if (item.kind === 'image') {
          const bytes = Uint8ClampedArray.from(atob(item.rgba as unknown as string), (c) => c.charCodeAt(0));
          g.putImageData(new ImageData(bytes, item.width, item.height), item.x, item.y);
        } else if (item.kind === 'rect') {
          if (item.fill !== undefined) {
            g.fillStyle = item.fill;
            g.fillRect(item.x, item.y, item.width, item.height);
          }
          if (item.stroke !== undefined) {
            g.strokeStyle = item.stroke;
            g.lineWidth = 1;
            g.strokeRect(item.x + 0.5, item.y + 0.5, item.width - 1, item.height - 1);
          }
        } else if (item.kind === 'line') {
          g.strokeStyle = item.colour;
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(item.x1, item.y1);
          g.lineTo(item.x2, item.y2);
          g.stroke();
        } else if (item.kind === 'badge') {
          g.beginPath();
          g.arc(item.x, item.y, item.radius, 0, 2 * Math.PI);
          g.fillStyle = '#ffffff';
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = '#22252b';
          g.stroke();
          g.fillStyle = '#22252b';
          g.font = `bold ${Math.round(item.radius * 1.15)}px ${FONT}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(item.text, item.x, item.y + 1);
        } else {
          g.fillStyle = item.colour;
          g.font = `${item.bold ? 'bold ' : ''}${item.size}px ${FONT}`;
          g.textBaseline = 'alphabetic';
          g.textAlign = item.x > width - 300 && item.text.startsWith('page') ? 'right' : 'left';
          g.fillText(item.text, item.x, item.y);
        }
      }
      return canvas.toDataURL('image/png').split(',')[1]!;
    },
    { width: page.width, height: page.height, draw: prepared as unknown as Draw[] },
  );
  return new Uint8Array(Buffer.from(base64, 'base64'));
}
