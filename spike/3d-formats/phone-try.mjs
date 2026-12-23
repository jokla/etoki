/** Runs out/phone.html here, to see that it works: node phone-try.mjs */
import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--enable-unsafe-webgpu'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => console.log(e.message));
await p.goto(`file://${new URL('./out/phone.html', import.meta.url).pathname}`);
await p.click('#run');
await p.waitForFunction(() => /Done|Stopped/.test(document.querySelector('#status').textContent), null, { timeout: 80000 });
console.log(await p.textContent('#status'), await p.textContent('#out'));
await b.close();
