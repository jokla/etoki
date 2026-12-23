// node sheet.mjs [look] [times] [file]: the same moments of every movement, a row each. By default ../moments.png.
import { openPage } from './open-page.mjs';
const [look = 'Colour', times = '0,.5,1.05,1.36,1.6,1.75,1.9,2,2.1,2.2,2.35,3.3', file = new URL('../moments.png', import.meta.url).pathname] = process.argv.slice(2);
const list = times.split(',').map(Number), many = Math.min(6, list.length), { browser, page } = await openPage({ width: 1900, height: 800 });
await page.evaluate(async ([look, list, many]) => {
  const W = 300, H = 158, rows = movement.views.map(({ m, stage }) => {
    stage.size(W, H, 2); stage.paint(look);
    return list.map((t) => { stage.draw(t); return `<figure><img src="${stage.canvas.toDataURL()}" width="${W}" height="${H}"><figcaption>${m.name}, ${t.toFixed(2)} s</figcaption></figure>`; });
  });
  let html = ''; for (let a = 0; a < list.length; a += many) html += `<div class="g">${rows.map((r) => r.slice(a, a + many).join('')).join('')}</div>`;
  document.body.innerHTML = `<style>body{background:#ddd}#s{padding:4px;width:max-content;display:grid;gap:16px}.g{display:grid;grid-template-columns:repeat(${many},${W}px);gap:4px}figure{margin:0;position:relative}img{display:block;background:#0f4c9c}figcaption{position:absolute;left:8px;top:4px;font-size:13px;color:#6b717d}</style><div id="s">${html}</div>`;
  await Promise.all([...document.images].map((i) => i.decode()));
}, [look, list, many]);
await page.locator('#s').screenshot({ path: file }); await browser.close(); console.log(file);
