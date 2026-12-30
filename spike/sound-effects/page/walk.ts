/**
 * Goes through the whole blind test in a browser, from file://, and checks what is really played: `walk.mjs chromium|firefox|webkit
 * <folder for pictures> [width]`. Shows that the browser makes Node's bytes, that pairs are equally loud and that the sums are right.
 */
import { chromium, firefox, webkit } from 'playwright';
import { pathToFileURL } from 'node:url';
import { gainTo } from '../../../src/sound/loudness.ts';
const EFFECTS = ['pop', 'switch', 'success', 'error', 'tick', 'transition'];
const name = process.argv[2] as 'chromium' | 'firefox' | 'webkit', shots = process.argv[3]!, repo = process.cwd();
const browser = await { chromium, firefox, webkit }[name].launch(name === 'chromium' ? { channel: 'chromium', args: ['--autoplay-policy=user-gesture-required'] } : {});
const page = await browser.newPage({ viewport: { width: Number(process.argv[4] ?? 900), height: 1000 } }), errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const asked: string[] = []; page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) asked.push(r.url()); });
await page.addInitScript(() => {
  const w = window as unknown as { played: { sides: number[][]; state: string }[] }; w.played = [];
  const old = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: [number]) { const b = this.buffer!; w.played.push({ sides: [Array.from(b.getChannelData(0)), Array.from(b.getChannelData(1))], state: this.context.state + ' ' + this.context.sampleRate }); return old.apply(this, a); };
});
const t0 = Date.now(); await page.goto(pathToFileURL(`${repo}/out/sound-effects/listen.html`).href); await page.waitForSelector('#go');
console.log(name, browser.version(), `opens in ${Date.now() - t0} ms;`, await page.textContent('#proof'));
await page.screenshot({ path: `${shots}/${name}-start.png`, fullPage: true });
await page.click('summary >> nth=0');
await page.setInputFiles('input[data-effect=transition]', `${repo}/out/sound-effects/recordings/Swish_2.wav`);
await page.waitForFunction(() => document.querySelector('#added')!.textContent !== '');
console.log(name, 'added:', await page.textContent('#added'));
await page.click('#go');
let worst = 0, top = 0, lengths = 0, n = 0, sound = 0, states = new Set<string>(), shotNarrated = false, shotSolo = false;
while (await page.$('#next')) {
  n++;
  const title = (await page.textContent('h1'))!;
  if (!(await page.isDisabled('.three button >> nth=0'))) throw new Error('can answer unheard');
  await page.evaluate(() => { (window as any).played.length = 0; });
  await page.click('[data-play="0"]'); await page.waitForFunction(() => (window as any).played.length === 1);
  if (n % 2) await page.keyboard.press('b'); else await page.click('[data-play="1"]');
  await page.waitForFunction(() => (window as any).played.length === 2);
  const played = await page.evaluate(() => (window as any).played as { sides: number[][]; state: string }[]);
  played.forEach((p) => states.add(p.state));
  if (played[0]!.sides[0]!.length !== played[1]!.sides[0]!.length) lengths++;
  for (const p of played) for (const s of p.sides) for (const v of s) top = Math.max(top, Math.abs(v));
  if (!/narration/.test(title)) { const [a, b] = played.map((p) => 20 * Math.log10(gainTo(p.sides as [number[], number[]], 0))); worst = Math.max(worst, Math.abs(a! - b!)); }
  else { let same = 0; const [a, b] = played.map((p) => p.sides[0]!); for (let i = 0; i < a!.length; i++) if (a![i] !== b![i]) same++; if (same > 0) sound++; }
  await page.click('#rather button >> nth=0'); await page.click('#recording button >> nth=1');
  if (/narration/.test(title) && !shotNarrated) { shotNarrated = true; await page.screenshot({ path: `${shots}/${name}-narrated.png`, fullPage: true }); }
  if (!/narration/.test(title) && !shotSolo) { shotSolo = true; await page.screenshot({ path: `${shots}/${name}-solo.png`, fullPage: true }); }
  const html = await page.innerHTML('#main'); if (/\b(Etoki|Swish_?\d|Marimba|Plain|take|Burnes|Versilian|SoundKit|Woodblock|Claves|Cork|Drum|Lip|Mouth)\b/i.test(html)) throw new Error('The page gives something away');
  await page.click('#next');
}
const text = await page.inputValue('#text');
// Always "rather A" and "recording B": count from the list of pairs, and compare with the page's own sums.
const rows = text.split('\n').filter((l) => / \| rather /.test(l)).map((l) => /^(\w+)( narrated)?: A (.*) \| B (.*) \| rather A \| recording B$/.exec(l)!);
let agree = 0, sums = 0;
for (const e of EFFECTS) for (const narr of [false, true]) {
  const these = rows.filter((r) => r[1] === e && !!r[2] === narr && [r[3], r[4]].some((x) => x!.startsWith('Etoki')) && ![r[3], r[4]].some((x) => /\.wav$/.test(x!))), et = these.filter((r) => r[3]!.startsWith('Etoki')).length;
  const line = `${e}, ${narr ? 'under narration' : 'alone'}: preferred Etoki ${et}, recording ${these.length - et}, no difference 0; recording found ${et}, mistaken ${these.length - et}, can't tell 0`;
  sums++; if (text.includes(line)) agree++; else console.log(name, 'MISMATCH', line);
}
const etoki = (e: string, side: 3 | 4) => rows.filter((r) => r[1] === e && r[side]!.startsWith('Etoki')).length, uneven = EFFECTS.filter((e) => etoki(e, 3) !== etoki(e, 4));
if (uneven.length > 0) { console.log(name, 'UNEVEN SIDES', uneven); process.exitCode = 1; }
console.log(name, text.split('\n').find((l) => l.startsWith('sides')));
console.log(name, `${n} pairs; loudness of a solo pair differs by at most ${worst.toFixed(3)} dB; highest peak ${top.toFixed(3)}; pairs of unequal length ${lengths}; narrated pairs that differ ${sound}; sums right ${agree}/${sums}; ${[...states].join(', ')}`);
await page.screenshot({ path: `${shots}/${name}-results.png`, fullPage: true });
await page.click('[data-level=success]'); await page.click('[data-pair="0"]'); await page.click('#more'); await page.click('#enough');
if (name === 'chromium') console.log(text);
console.log(name, 'errors:', errors, 'requests outside the file:', asked);
if (errors.length + asked.length + lengths > 0 || worst > 0.01 || top > 1) process.exitCode = 1;
await browser.close();
