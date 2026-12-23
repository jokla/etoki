// node frames.mjs: opens a visible window for about 15 s, plays the refined movement alone, and tells how smooth it was.
// Leave the window in front and do nothing else meanwhile. With --hidden there is no window, which says less.
import { chromium } from 'playwright';
import { cpus } from 'node:os';
const hidden = process.argv.includes('--hidden'), browser = await chromium.launch({ headless: hidden, channel: 'chromium', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(new URL('../movement.html', import.meta.url).href); await page.locator('label', { hasText: 'Refined' }).click();
const r = await page.evaluate(async () => {
  const { stage } = movement.views.find((v) => v.m.id === 'refined'), gl = document.createElement('canvas').getContext('webgl2'), known = gl.getExtension('WEBGL_debug_renderer_info'), gaps = [], work = [], draw = stage.draw.bind(stage);
  stage.draw = (t) => { const a = performance.now(); draw(t); work.push(performance.now() - a); };
  await new Promise((done) => { let last, end; requestAnimationFrame(function tick(now) { end ??= now + 12000; if (last) gaps.push(now - last); last = now; if (now < end) requestAnimationFrame(tick); else done(); }); });
  const at = (list, p) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)], usual = at(gaps, .5);
  return { card: gl.getParameter(known ? 37446 : gl.RENDERER), size: `${stage.canvas.width} x ${stage.canvas.height}`, frames: gaps.length, usual, slow: at(gaps, .99), worst: at(gaps, 1), missed: gaps.filter((g) => g > usual * 1.5).length, work: at(work, .5), workSlow: at(work, .99) };
});
await browser.close();
const ms = (x) => `${x.toFixed(1)} ms`;
console.log(`${hidden ? 'No window' : 'A visible window'}, ${cpus()[0].model}, ${r.card}, canvas ${r.size}
${r.frames} frames: usually ${ms(r.usual)} apart, 99 of 100 within ${ms(r.slow)}, the longest ${ms(r.worst)}; ${r.missed} came late
the page's own work for a frame: usually ${ms(r.work)}, 99 of 100 within ${ms(r.workSlow)}`);
