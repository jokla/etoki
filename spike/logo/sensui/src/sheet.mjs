// node sheet.mjs [look] [times] [file]: moments of the opening side by side, to look at. By default ../moments.png.
import { openPage } from './open-page.mjs';
const [look = 'Colour', times = '0,.28,.5,.75,1.05,1.36,1.6,1.85,2.05,2.2,2.45,3.3', file = new URL('../moments.png', import.meta.url).pathname] = process.argv.slice(2);
const { browser, page } = await openPage({ width: 1560, height: 600 });
await page.evaluate(async ([look, times]) => {
  const { stage } = sensui, W = 384, H = 174; stage.size(W, H, 2); stage.paint(look); const shots = [];
  for (const t of times) { stage.draw(t); shots.push(`<figure><img src="${stage.canvas.toDataURL()}" width="${W}" height="${H}"><figcaption>${t.toFixed(2)} s</figcaption></figure>`); }
  document.body.innerHTML = `<style>body{background:#ddd}#s{display:grid;grid-template-columns:repeat(4,${W}px);gap:4px;padding:4px;width:max-content}figure{margin:0;position:relative}img{display:block;background:#0f4c9c}figcaption{position:absolute;left:8px;top:4px;font-size:13px;color:#808692}</style><div id="s">${shots.join('')}</div>`;
  await Promise.all([...document.images].map((i) => i.decode()));
}, [look, times.split(',').map(Number)]);
await page.locator('#s').screenshot({ path: file }); await browser.close(); console.log(file);
