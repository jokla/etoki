// node build.mjs writes ../drawings.html (one file, works offline), ../drawings.png and ../svg.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { drawings, views } from './all.mjs';
import { pairs, paper } from './colours.mjs';
import { iconSvg, smallSvg, wordSvg } from './draw.mjs';
const here = (p) => new URL(p, import.meta.url);
const at = (h) => ` height="${h}"`, V = ['var(--ink)', 'var(--ball)'], ONE = ['var(--one)', 'var(--one)'];

mkdirSync(here('../svg'), { recursive: true });
for (const d of drawings) for (const [kind, make] of [['icon', iconSvg], ['16px', smallSvg], ['word', wordSvg]]) for (const [look, c] of [['', pairs[0].light], ['-dark', pairs[0].dark], ['-mono', ['#000', '#000']]]) {
  writeFileSync(here(`../svg/${d.name.toLowerCase()}-${kind}${look}.svg`), make(d, ...c) + '\n');
}

const fonts = [400, 700].map((w) => `@font-face{font-family:Figtree;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(new URL(import.meta.resolve(`@fontsource/figtree/files/figtree-latin-${w}-normal.woff2`))).toString('base64')}) format("woff2")}`).join('\n');
const cell = (picture, label) => `<figure>${picture}<figcaption>${label}</figcaption></figure>`;
const side = (v, on) => `<div class="panel ${on}">
  <div class="big">${v.icon(...V, at(256))}</div>
  <div class="word">${v.word(...V, at(76))}</div>
  <div class="row">${[64, 32, 16].map((s) => cell(v.icon(...V, at(s)), s)).join('')}${v.tiny ? cell(v.tiny(...V, at(16)), '16, own') : ''}${cell(v.word(...V, at(24)), 'word')}</div>
  <div class="row">${[64, 32, 16].map((s) => cell(v.icon(...ONE, at(s)), s)).join('')}${v.tiny ? cell(v.tiny(...ONE, at(16)), '16, own') : ''}${cell(v.word(...ONE, at(24)), 'word')}</div>
  <div class="row">${cell(`<canvas data-of="icon" width="16" height="16"></canvas>`, 'the plain one at 16, enlarged')}${v.tiny ? cell(`<canvas data-of="tiny" width="16" height="16"></canvas>`, 'its own drawing for 16, enlarged') : ''}</div>
</div>`;
const css = pairs.map((p, i) => ['light', 'dark'].map((on) => `[data-pair="${i}"] .${on}{--ink:${p[on][0]};--ball:${p[on][1]}}`).join('')).join('\n');
const html = readFileSync(here('page.html'), 'utf8')
  .replace('/*FONTS*/', () => fonts).replace('/*COLOURS*/', () => `.light{background:${paper.light};--one:#000}.dark{background:${paper.dark};--one:#fff}\n${css}`)
  .replace('<!--PAIRS-->', () => pairs.map((p, i) => `<label><input type="radio" name="pair" value="${i}"${i ? '' : ' checked'}><span><i style="background:${p.light[0]}"></i><i style="background:${p.light[1]}"></i>${p.name}</span></label>`).join(''))
  .replaceAll('<!--ALL-->', () => views.map((v) => `<a href="#${v.name}">${v.icon(...V, at(150))}${v.word(...V, at(40))}<b>${v.name}</b></a>`).join(''))
  .replace('<!--DRAWINGS-->', () => views.map((v) => `<section id="${v.name}"><h2>${v.name}</h2><p>${v.what}</p><p><b>Gains.</b> ${v.gains}</p><p><b>Loses.</b> ${v.loses}</p><div class="sides">${side(v, 'light')}${side(v, 'dark')}</div></section>`).join('\n'));
writeFileSync(here('../drawings.html'), html);

// The overview: every drawing in every pair, on light and on dark, and all of them small.
const tile = (v, p, on) => `<div class="t" style="background:${paper[on]}">${v.icon(...p[on], at(120))}${v.word(...p[on], at(34))}</div>`;
const tiny = (v, on) => { const c = pairs[0][on]; return `<div class="t s" style="background:${paper[on]}">${v.icon(...c, at(64))}${v.icon(...c, at(32))}${v.icon(...c, at(16))}${v.tiny ? v.tiny(...c, at(16)) : ''}</div>`; };
const sheet = `<style>${fonts} body{margin:0;background:#e4e5e9;font:15px Figtree}#s{display:grid;grid-template-columns:70px repeat(5,auto);gap:6px;padding:12px;width:max-content;align-items:center}.p{display:grid;grid-template-columns:1fr 1fr}.t{display:flex;flex-direction:column;align-items:center;gap:8px;padding:10px 8px;width:196px;box-sizing:border-box}.s{flex-direction:row;height:194px;justify-content:center;width:178px}svg{display:block;flex:none}</style><div id="s"><i></i>${pairs.map((p) => `<b>${p.name}</b>`).join('')}<b>64, 32, 16, and the drawing for 16</b>${views.map((v) => `<b>${v.name}</b>${pairs.map((p) => `<div class="p">${tile(v, p, 'light')}${tile(v, p, 'dark')}</div>`).join('')}<div class="p">${tiny(v, 'light')}${tiny(v, 'dark')}</div>`).join('')}</div>`;
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 2200, height: 1200 } });
await page.setContent(sheet); await page.evaluate(() => document.fonts.ready);
await page.locator('#s').screenshot({ path: here('../drawings.png').pathname }); await browser.close();
console.log(`drawings.html: ${(html.length / 1024).toFixed(0)} KB, drawings.png, ${drawings.length * 9} SVG files`);
