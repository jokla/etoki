// The built page in a browser that draws without a graphics card, for check.mjs and sheet.mjs.
import { chromium } from 'playwright';
export async function openPage(viewport = { width: 1280, height: 900 }) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport }), bad = [];
  page.on('pageerror', (e) => bad.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) bad.push(`asks the network for ${r.url()}`); });
  await page.goto(new URL('../sensui.html', import.meta.url).href); await page.waitForFunction(() => window.sensui);
  await page.evaluate(() => sensui.pause());
  return { browser, page, bad };
}
