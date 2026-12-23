// node logo/src/sheet.mjs [styles | page | <Style>] [times] [file] (after build.mjs and `npm run build`): the opening in
// frames of the real video, at these seconds of the Movement. `styles` has a row for every Style, `page` one for the
// page of spike/logo/sensui/round-3 above the Assembly in the logo's own colours, <Style> that one alone.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { openPage } from '../../spike/logo/sensui/round-3/src/open-page.mjs';
import { blank, make, OPEN } from './explainer.mjs';

const STYLES = ['plain', 'sketch', 'diorama', 'overprint', 'aurora', 'papercut', 'transit', 'watercolour', 'blueprint'], OWN = 'styles/sensui.yaml';
const [what = 'styles', times = what === 'styles' ? '0,.5,.9,1.36,2.1,4.5' : '0,.3,.5,.75,1.05,1.36,1.6,1.8,2,2.2,2.5,4.5', file = `out/logo/${what}.jpg`] = process.argv.slice(2);
const at = times.split(',').map(Number), rows = what === 'styles' ? STYLES : what === 'page' ? [OWN] : [what];
// The first Beat lasts exactly 2 s: 0.32 for its word, and its hold.
const beats = [['closed', '{logo view front 0s} Look.', 1.68], ['open', `${OPEN} Look.`, 4.68]], START = 2, W = 960, H = 540, SMALL = 360;
const films = await Promise.all(rows.map(async (style, i) => [style === OWN ? 'the Assembly' : style, readFileSync(`${await make(`sheet-${what}-${i}`, 'render', { style, beats, size: [W, H] })}/logo.mp4`).toString('base64')]));

let pageRow = [];
if (what === 'page') {
  const { browser, page } = await openPage();
  // As large as the stage of the video, which has the captions below it.
  pageRow = await page.evaluate(([at, w, h]) => { const { m, stage } = movement.views.find((v) => v.m.id === 'refined'); stage.paint('Colour'); stage.size(w, h, 1); return at.map((t) => { stage.draw(Math.min(t, m.T)); return stage.canvas.toDataURL(); }); }, [at, W, Math.round(H * .86)]);
  await browser.close();
}

const { browser, page } = await blank();
await page.route('**/*', (route) => {
  const { pathname } = new URL(route.request().url());
  return route.fulfill(pathname === '/mediabunny.mjs' ? { body: readFileSync(new URL(import.meta.resolve('mediabunny')).pathname.replace(/dist\/.*/, 'dist/bundles/mediabunny.min.mjs')), contentType: 'text/javascript' } : { body: '<!doctype html>', contentType: 'text/html' });
});
await page.goto('http://localhost/');
const sheet = await page.evaluate(async ([films, pageRow, at, start, W, H, small]) => {
  const { Input, BlobSource, MP4, CanvasSink } = await import('/mediabunny.mjs'), h = Math.round(small * H / W), many = Math.min(at.length, pageRow.length ? 4 : 6), all = pageRow.length ? ['the page', ...films.map(([name]) => name)] : films.map(([name]) => name);
  const bands = Math.ceil(at.length / many), sheet = Object.assign(document.createElement('canvas'), { width: many * small, height: bands * all.length * h }), g = sheet.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, sheet.width, sheet.height); g.imageSmoothingQuality = 'high';
  const put = (picture, row, i, tall) => {
    const x = (i % many) * small, y = (Math.floor(i / many) * all.length + row) * h; g.drawImage(picture, x, y, small, small * tall / W);
    g.font = '13px sans-serif'; g.fillStyle = '#fffc'; g.fillRect(x, y + h - 18, 150, 18); g.fillStyle = '#333'; g.fillText(`${all[row]}, ${at[i].toFixed(2)} s`, x + 6, y + h - 5); g.strokeStyle = '#ccc'; g.strokeRect(x + .5, y + .5, small, h);
  };
  for (const [i, src] of pageRow.entries()) { const picture = new Image(); picture.src = src; await picture.decode(); put(picture, 0, i, picture.height); }
  for (const [n, [, film]] of films.entries()) {
    const blob = await (await fetch(`data:video/mp4;base64,${film}`)).blob(), track = await new Input({ formats: [MP4], source: new BlobSource(blob) }).getPrimaryVideoTrack(), sink = new CanvasSink(track);
    for (const [i, t] of at.entries()) put((await sink.getCanvas(start + t + .005)).canvas, n + (pageRow.length ? 1 : 0), i, H);
  }
  return sheet.toDataURL('image/jpeg', .7).split(',')[1];
}, [films, pageRow, at, START, W, H, SMALL]);
await browser.close();
mkdirSync(dirname(resolve(file)), { recursive: true }); writeFileSync(file, Buffer.from(sheet, 'base64')); console.log(file);
