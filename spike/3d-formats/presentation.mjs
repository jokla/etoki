/** Plays a Presentation Beat by Beat and lists the frames that kept the viewer waiting: node presentation.mjs <file.html> [cpu slowdown] [Beats] */
import { chromium } from 'playwright';
const [file, slow = '1', beats = '8'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-gpu-shader-disk-cache', '--autoplay-policy=no-user-gesture-required'], env: { ...process.env, __GL_SHADER_DISK_CACHE: '0' } });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(slow) });
await page.goto(`file://${file}`);
await page.waitForTimeout(4000);
await page.evaluate(() => {
  const w = window; w.gaps = []; let last = performance.now();
  const link = WebGL2RenderingContext.prototype.linkProgram; w.links = 0;
  WebGL2RenderingContext.prototype.linkProgram = function (p) { w.links++; return link.call(this, p); };
  let links = 0;
  const tick = (t) => { const n = performance.now(); if (n - last > 50) w.gaps.push({ at: w.beat, ms: Math.round(n - last), shaders: w.links - links }); links = w.links; last = n; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
for (let beat = 1; beat <= Number(beats); beat++) { await page.evaluate((b) => { window.beat = b; }, beat); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(5500); }
console.log(JSON.stringify(await page.evaluate(() => window.gaps)));
await page.screenshot({ path: new URL('./out/pictures/presentation.png', import.meta.url).pathname });
await browser.close();
