/**
 * The phone check (`npm run test:devices`): a Presentation in the browser that ETOKI_DEVICE names, such as Safari on a simulated
 * iPhone. One tap has to start it, the voice has to carry it over two Beats, and its settled frames
 * have to look as in desktop Chromium at the same size. Two planted faults prove that the check can fail.
 *
 * It says nothing about smoothness: a simulator draws with the computer's processor.
 *
 *   ETOKI_DEVICE        chromium (default), firefox, android, ios or safari
 *   ETOKI_DEVICE_PAGE   the Presentation to open; without it, it is rendered first, to out/devices/presentation.html,
 *                       which needs the voice model
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { softwareChromium } from '../support/browsers.ts';
import { DEVICES, startDevice, type Device, type DeviceName } from '../support/devices.ts';
import { BEATS, captureDesktopBaseline, compareSettledFrames, renderFixture, type BeatId, type StageBox } from '../support/touch.ts';

const wanted = (process.env.ETOKI_DEVICE ?? 'chromium') as DeviceName;
if (!DEVICES.includes(wanted)) throw new Error(`ETOKI_DEVICE is "${wanted}"; it can be ${DEVICES.join(', ')}`);

const work = mkdtempSync(join(tmpdir(), 'etoki-devices-'));
/** Every settled frame and the report, also of a run that passes. */
const out = join(import.meta.dirname, '../../out/devices', wanted);
/** The Presentation, once rendered: other devices can open the same file. */
const built = join(import.meta.dirname, '../../out/devices/presentation.html');

type Fault = 'none' | 'silent';
interface Track {
  errors: string[];
  beats: string[];
  /** How far the speech of each Beat got, in seconds. */
  spoken: Record<string, number>;
  /** What a tap was to the page: when the page heard of it and when it was made, in milliseconds. */
  touches: string[];
  /** Each time the page asked for speech: when, whether the browser then counted the presenter as active, and what came of it. */
  plays: string[];
}

/** Runs in the page before its own code: notes errors, the Beats it passes and how far their speech gets. */
function watch(fault: Fault): void {
  const track: Track = { errors: [], beats: [], spoken: {}, touches: [], plays: [] };
  const active = () => `active ${navigator.userActivation?.isActive}, ever ${navigator.userActivation?.hasBeenActive}`;
  Object.assign(window, { track });
  addEventListener('error', (event) => track.errors.push(event.message));
  addEventListener('unhandledrejection', (event) => track.errors.push(String(event.reason)));
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchend', 'click'])
    addEventListener(type, (event) => {
      track.touches.push(`${Math.round(performance.now())} (made at ${Math.round(event.timeStamp)}) ${type} ${(event as PointerEvent).pointerType ?? ''} on ${(event.target as Element).id || (event.target as Element).tagName}, ${active()}`);
    }, true);
  const own = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    const asked = `${Math.round(performance.now())} play ${this.dataset.etokiBeat ?? this.tagName}, ${active()}, loaded ${this.readyState} of 4`;
    const playing = fault === 'silent' ? Promise.resolve() : own.call(this);
    const nth = track.plays.push(`${asked}: no answer`) - 1;
    const say = (outcome: string) => void (track.plays[nth] = `${asked}: ${outcome} at ${Math.round(performance.now())}`);
    playing.then(() => say('played'), (error: Error) => say(`refused, ${error.name}: ${error.message}`));
    return playing;
  };
  setInterval(() => {
    const { etokiBeat: beat, etokiPhase: phase } = document.body?.dataset ?? {};
    if (beat && phase !== 'ready' && !track.beats.includes(beat)) track.beats.push(beat);
    for (const audio of document.querySelectorAll('audio')) {
      const id = audio.dataset.etokiBeat;
      if (id && audio.currentTime > 0) track.spoken[id] = Math.max(track.spoken[id] ?? 0, audio.currentTime);
    }
  }, 50);
}

let device: Device;
let chromium: Browser;
let server: Server;
let port: number;
let file: string;

beforeAll(async () => {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  file = process.env.ETOKI_DEVICE_PAGE ? resolve(process.env.ETOKI_DEVICE_PAGE) : renderFixture(join(work, 'device'));
  if (!process.env.ETOKI_DEVICE_PAGE) copyFileSync(file, built);
  const html = readFileSync(file, 'utf8');
  server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/') return void response.writeHead(404).end();
    const fault: Fault = url.searchParams.get('fault') === 'silent' ? 'silent' : 'none';
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    // A function, as the page's code has "$&" and the like, which replace() would fill in.
    response.end(html.replace(/<head[^>]*>/i, (head) => `${head}<script>(${watch})(${JSON.stringify(fault)})</script>`));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = (server.address() as AddressInfo).port;
  chromium = await softwareChromium(['--mute-audio']);
  device = await startDevice(wanted);
  console.log(`Checking ${device.name}`);
}, 600_000);

afterAll(async () => {
  await device?.close();
  await chromium?.close();
  server?.close();
  rmSync(work, { recursive: true, force: true });
}, 120_000);

/** Asks the page again and again until the expression is true; false when the time is up. */
async function until(expression: string, seconds: number): Promise<boolean> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((next) => setTimeout(next, 250))) if (await device.evaluate<boolean>(expression)) return true;
  return false;
}

const picturesAre = (...states: string[]) => `[...document.querySelectorAll('[data-etoki-picture]')].every((p) => !${JSON.stringify(states)}.includes(p.dataset.etokiReady))`;
const press = (key: string) => device.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)} }))`);

/** Opens the Presentation, taps it and lets it play to its end. Says what went wrong. */
async function play(fault: Fault, seconds: number): Promise<string[]> {
  const problems: string[] = [];
  await device.open(port, `/?fault=${fault}`);
  if (!(await until(`document.body.dataset.etokiPhase === 'ready' && ${picturesAre('false')}`, 90))) problems.push('the first picture never got ready');
  if (!(await device.evaluate<boolean>(picturesAre('still')))) problems.push('a still stands in for the 3D picture: no WebGL');

  if (device.touch && !(await device.evaluate<boolean>(`document.body.dataset.etokiAutoplay === 'true'`))) problems.push('Autoplay is off on a touch screen');
  const wide = await device.evaluate<number>('document.documentElement.scrollWidth - innerWidth');
  if (wide > 0) problems.push(`the page is ${wide} px wider than the screen`);

  // A click on the stage only pauses and continues, so with a mouse it is Autoplay's button that starts it.
  await device.tap(device.touch ? '#stage' : '#autoplay');
  if (!(await until(`document.body.dataset.etokiPhase !== 'ready'`, 15))) problems.push('the tap did not start it');
  else if (!(await until(`document.body.dataset.etokiBeat === 'second' && document.body.dataset.etokiStep === 'end'`, seconds))) problems.push('it did not reach the end of the Script');

  const track = await device.evaluate<Track>('window.track');
  for (const beat of BEATS) {
    if (!track.beats.includes(beat)) problems.push(`Beat "${beat}" never played`);
    if ((track.spoken[beat] ?? 0) < 0.5) problems.push(`the speech of Beat "${beat}" stood still`);
  }
  problems.push(...track.errors.map((error) => `an error in the page: ${error}`));
  // Nobody can look at the device itself. Also when all is well, to compare with.
  console.log(`Problems: ${problems.join('; ') || 'none'}\nWhat the taps were: ${track.touches.join('; ')}\nWhat became of the speech: ${track.plays.join('; ')}`);
  return problems;
}

/** How often a tap is tried that the browser does not take for one by a person. */
const TRIES = 3;

/**
 * As play(), but over again in a new session when the browser did not take the tap for one by a person: then it refuses the voice, whatever
 * the page does. A simulated iPhone did not count the second tap of a session, so only a new session helps.
 */
async function playAfterRealTap(seconds: number): Promise<string[]> {
  for (let tries = 1; ; tries++) {
    const problems = await play('none', seconds);
    if (problems.length === 0 || (await device.evaluate('navigator.userActivation?.hasBeenActive')) !== false) return problems;
    if (tries === TRIES) return [...problems, `the browser took none of ${TRIES} taps for one by a person`];
    console.log('The browser did not take the tap for one by a person. Once more, in a new session.');
    await device.close();
    device = await startDevice(wanted);
  }
}

/** The settled frame of each Beat, as the device shows it. */
async function settledFrames(prepare = 'undefined'): Promise<Map<BeatId, Buffer>> {
  const frames = new Map<BeatId, Buffer>();
  // Without Autoplay, a Beat stays where it is.
  if (await device.evaluate<boolean>(`document.body.dataset.etokiAutoplay === 'true'`)) await press('a');
  for (const beat of [...BEATS].reverse()) {
    if (beat !== 'second') await press('ArrowLeft');
    const settled = await until(`document.body.dataset.etokiBeat === '${beat}' && document.body.dataset.etokiPhase === 'settled' && ${picturesAre('false', 'moving')}`, 60);
    if (!settled) throw new Error(`Beat "${beat}" did not settle`);
    await device.evaluate(prepare);
    frames.set(beat, await device.screenshot('#stage'));
  }
  return frames;
}

/**
 * What the page itself has on the canvas of each 3D picture, and on a plain canvas of the same size. Where a frame lacks a picture, this tells
 * whether the page did not draw it, the screenshot left it out, or the browser cannot keep a canvas at all.
 */
const CANVASES = `[...document.querySelectorAll('[data-etoki-picture]')].map((canvas) => {
  const drawn = (from) => {
    try {
      const ctx = Object.assign(document.createElement('canvas'), { width: 160, height: 90 }).getContext('2d');
      ctx.drawImage(from, 0, 0, 160, 90);
      return ctx.getImageData(0, 0, 160, 90).data.filter((value, i) => i % 4 === 3 && value > 0).length / 14400;
    } catch (error) {
      return String(error);
    }
  };
  const plain = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
  plain.getContext('2d').fillRect(0, 0, canvas.width, canvas.height);
  const { visibility, opacity, display } = getComputedStyle(canvas);
  return { ready: canvas.dataset.etokiReady, size: canvas.width + 'x' + canvas.height, lost: canvas.getContext('2d')?.isContextLost?.(), drawn: drawn(canvas), plain: drawn(plain), visibility, opacity, display };
})`;

/** The same frames in desktop Chromium, at the size the device has them. */
async function expected(): Promise<Map<BeatId, Buffer>> {
  const box = await device.evaluate<StageBox>(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector('#stage').getBoundingClientRect())`);
  return captureDesktopBaseline(chromium, file, box, await device.evaluate<number>('devicePixelRatio'));
}

it('starts with a tap, speaks through both Beats and looks as in Chromium; a hidden label is noticed', async () => {
  const problems = await playAfterRealTap(90);
  if (problems.length > 0) await device.screenshot('#stage').then((seen) => writeFileSync(join(out, 'problem.png'), seen), () => undefined);
  writeFileSync(join(out, 'report.json'), `${JSON.stringify({ device: device.name, problems }, null, 2)}\n`);
  expect(problems, device.name).toEqual([]);

  const [seen, baseline] = [await settledFrames(), await expected()];
  const density = await device.evaluate<number>('devicePixelRatio');
  for (const beat of BEATS) {
    writeFileSync(join(out, `${beat}-device.png`), seen.get(beat)!);
    writeFileSync(join(out, `${beat}-chromium.png`), baseline.get(beat)!);
  }
  const alike = await compareSettledFrames(chromium, baseline, seen, wanted, false, density);
  writeFileSync(join(out, 'report.json'), `${JSON.stringify({ device: device.name, problems, worst: alike.report }, null, 2)}\n`);
  console.log(`Worst squares on ${device.name}: ${JSON.stringify(alike.report)}\nThe page's own canvases: ${JSON.stringify(await device.evaluate(CANVASES))}`);
  expect(alike.unlike, `${device.name}: pictures in ${out}`).toEqual([]);

  // The planted fault. From the end of the Script again, as that is where settledFrames starts.
  await press('ArrowRight');
  await press('ArrowRight');
  const hidden = await settledFrames(`[...document.querySelectorAll('#stage text')].filter((t) => t.textContent.trim() === 'Camera').forEach((t) => t.setAttribute('visibility', 'hidden'))`);
  expect((await compareSettledFrames(chromium, baseline, hidden, wanted, false, density)).unlike, 'a hidden label must be noticed').not.toEqual([]);
}, 600_000);

it('notices speech that never plays', async () => {
  expect(await play('silent', 5)).toContain('the speech of Beat "first" stood still');
}, 300_000);
