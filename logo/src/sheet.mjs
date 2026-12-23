// node logo/src/sheet.mjs [styles | own | <Style>] [times] [file] (after build.mjs and `npm run build`): the opening in
// frames of the real video, at these seconds of the Movement. `styles` has a row for every Style, `own` one in the
// logo's own colours, <Style> that one alone.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { blank, make, OPEN } from './explainer.mjs';

/** The size of a frame. */
export const W = 960, H = 540;

/** Writes a sheet to `file`: a row for each of `styles`, by name, below `above` if there is one: a name, and a picture as wide as a frame for each time. */
export async function sheet(name, styles, at, file, above) {
  // The first Beat lasts exactly 2 s: 0.32 for its word, and its hold.
  const beats = [['closed', '{logo view front 0s} Look.', 1.68], ['open', `${OPEN} Look.`, 4.68]], START = 2, SMALL = 360;
  const films = await Promise.all(styles.map(async (style, i) => [style, readFileSync(`${await make(`sheet-${name}-${i}`, 'render', { style: style === 'own' ? 'styles/sensui.yaml' : style, beats, size: [W, H] })}/logo.mp4`).toString('base64')]));

  const { browser, page } = await blank();
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill(pathname === '/mediabunny.mjs' ? { body: readFileSync(new URL(import.meta.resolve('mediabunny')).pathname.replace(/dist\/.*/, 'dist/bundles/mediabunny.min.mjs')), contentType: 'text/javascript' } : { body: '<!doctype html>', contentType: 'text/html' });
  });
  await page.goto('http://localhost/');
  const picture = await page.evaluate(async ([films, above, at, start, W, H, small]) => {
    const { Input, BlobSource, MP4, CanvasSink } = await import('/mediabunny.mjs'), h = Math.round(small * H / W), many = Math.min(at.length, above ? 4 : 6), all = [...(above ? [above.name] : []), ...films.map(([name]) => name)];
    const bands = Math.ceil(at.length / many), sheet = Object.assign(document.createElement('canvas'), { width: many * small, height: bands * all.length * h }), g = sheet.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, sheet.width, sheet.height); g.imageSmoothingQuality = 'high';
    const put = (picture, row, i, tall) => {
      const x = (i % many) * small, y = (Math.floor(i / many) * all.length + row) * h; g.drawImage(picture, x, y, small, small * tall / W);
      g.font = '13px sans-serif'; g.fillStyle = '#fffc'; g.fillRect(x, y + h - 18, 150, 18); g.fillStyle = '#333'; g.fillText(`${all[row]}, ${at[i].toFixed(2)} s`, x + 6, y + h - 5); g.strokeStyle = '#ccc'; g.strokeRect(x + .5, y + .5, small, h);
    };
    for (const [i, src] of (above?.pictures ?? []).entries()) { const picture = new Image(); picture.src = src; await picture.decode(); put(picture, 0, i, picture.height); }
    for (const [n, [, film]] of films.entries()) {
      const blob = await (await fetch(`data:video/mp4;base64,${film}`)).blob(), track = await new Input({ formats: [MP4], source: new BlobSource(blob) }).getPrimaryVideoTrack(), sink = new CanvasSink(track);
      for (const [i, t] of at.entries()) put((await sink.getCanvas(start + t + .005)).canvas, n + (above ? 1 : 0), i, H);
    }
    return sheet.toDataURL('image/jpeg', .7).split(',')[1];
  }, [films, above, at, START, W, H, SMALL]);
  await browser.close();
  mkdirSync(dirname(resolve(file)), { recursive: true }); writeFileSync(file, Buffer.from(picture, 'base64')); console.log(file);
}

if (process.argv[1] === import.meta.filename) {
  const STYLES = ['plain', 'sketch', 'diorama', 'overprint', 'aurora', 'papercut', 'transit', 'watercolour', 'blueprint'];
  const [what = 'styles', times = '0,.5,.9,1.36,2.1,4.5', file = `out/logo/${what}.jpg`] = process.argv.slice(2);
  await sheet(what, what === 'styles' ? STYLES : [what], times.split(',').map(Number), file);
}
