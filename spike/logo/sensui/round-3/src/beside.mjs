// node beside.mjs [times] [file] (after build.mjs, logo/src/build.mjs and `npm run build`): the page above the Assembly
// that Etoki draws in the logo's own colours, at the same moments.
import { sheet, W, H } from '../../../../../logo/src/sheet.mjs';
import { openPage } from './open-page.mjs';
const [times = '0,.3,.5,.75,1.05,1.36,1.6,1.8,2,2.2,2.5,4.5', file = 'out/logo/page.jpg'] = process.argv.slice(2), at = times.split(',').map(Number);
const { browser, page } = await openPage();
// As large as the stage of the video, which has the captions below it.
const pictures = await page.evaluate(([at, w, h]) => { const { m, stage } = movement.views.find((v) => v.m.id === 'refined'); stage.paint('Colour'); stage.size(w, h, 1); return at.map((t) => { stage.draw(Math.min(t, m.T)); return stage.canvas.toDataURL(); }); }, [at, W, Math.round(H * .86)]);
await browser.close();
await sheet('page', ['own'], at, file, { name: 'the page', pictures });
