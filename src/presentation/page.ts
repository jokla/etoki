/**
 * Runs inside the Presentation file. Draws frames live as SVG with the frame function (no
 * video), and steps Beat by Beat with the arrow keys. The Beat outline beside the stage lists
 * every Chapter and Beat and shows whether the current Beat is still animating or done. The
 * state is also written to `data-etoki-beat`, `data-etoki-phase`, `data-etoki-step` and
 * `data-etoki-paused` on the body, which tests and the preview read.
 *
 * Keys: Right / PageDown next; Space next too, but while a Beat plays it pauses it at once and
 * then continues it from the same moment (a sign on the stage says so), as it does Autoplay's
 * wait at the end of a Beat; Left / PageUp back; Home first Beat; N notes;
 * C captions; M Beat outline; A autoplay (steps on by itself at the video's pace);
 * V voice, in a voiced project (on by default); D the debug view (debug.ts), also `#debug` at the end of the address.
 *
 * A click on the stage pauses a playing Beat (or Autoplay's wait) and continues it, and does
 * nothing before or after one. A tap on the stage does the same, and before and after a Beat
 * steps on.
 *
 * On a touch screen Autoplay is on from the start, but waits for the first tap or button. On a small
 * screen a bar of Restart, Play/Pause and Beat outline buttons sits by the stage; on a phone held
 * sideways the stage fills the screen and the Beat outline opens over it from that bar.
 *
 * The voice: each narrated Beat's speech has an `<audio data-etoki-beat>` element, or in a
 * Presentation with sound goes the same way as the music (speech.ts). While the
 * voice is on, a Beat plays its speech from the start whenever it starts playing, a Pause stops
 * it until the Beat is continued from the same moment, and any
 * step away (Next to its settled frame, another Beat, Back, Home) stops it. While it speaks,
 * the Beat's clock follows the audio, so the Beat settles, and autoplay moves on, only once
 * the narration has ended. `data-etoki-voice` on the body says whether the voice is on.
 *
 * The Bed and Sound effects are in sound.ts, with their key, B. What calls it here has the label SOUND, which the build takes out of the
 * page that projects without sound get (scripts/build.mjs): theirs has no code that plays any.
 *
 * Pictures: a frame's layers are stacked in the stage, each picture on a canvas of its own
 * (pictures.ts). One that its painter lets a presenter turn is turned by dragging or swiping it
 * and zoomed with the wheel or a pinch (gestures.ts). Taking hold of it pauses a playing Beat
 * or Autoplay's wait, so it is only ever moved by hand while the Script stands still, and the sign
 * says so. Going on, and the next step, bring it back. Labels on it are drawn anew where it comes to rest.
 */
import { footage } from '../components/footage.ts';
import { animationEnds, layerRenderer, overPictureRenderer, type FrameLayer } from '../frame/frame.ts';
import { settledTime, type Scene } from '../frame/scene.ts';
import { UNDER_VOICE } from '../frame/sound.ts';
import { awaitPresenter } from '../picture/file-sound.ts';
import { liveFootage } from '../picture/live-footage.ts';
import type { OpenPainter } from '../picture/painter.ts';
import { pluginPainters } from '../picture/plugins.ts';
import { DebugView } from './debug.ts';
import { listen } from './gestures.ts';
import { patch } from './patch.ts';
import { followSound, soundFailed, startSound, type EmbeddedSound } from './sound.ts';
import { Speech, type Spoken } from './speech.ts';
import { StagePictures, type BeatClock, type Hold } from './pictures.ts';
import { autoplay, autoplayTurned, back, current, currentCue, holdLeft, jumpToBeat, jumpToChapter, next, playLength, playPause, progress, start, tick, type Pacing, type Position, type Progress } from './player.ts';

export interface PresentationData {
  scene: Scene;
  /** Each narrated Beat's speech, by Beat id: Opus in WebM, base64-encoded. Absent when unvoiced. */
  voice?: Record<string, string>;
  /** The files the stage shows, by name (`Project.files`): embedded, or where they are next to this file. Absent when it shows none. */
  files?: Record<string, { base64: string } | { url: string }>;
  /** The Bed and Sound effects. Absent when the project asks for no sound. */
  sound?: EmbeddedSound;
  /** What stands in for pictures that a device cannot draw: WebP images, base64-encoded, and by Beat id and instance which of them. Absent when there are none. */
  stills?: { images: string[]; beats: Record<string, Record<string, number>> };
}

const data = JSON.parse(document.getElementById('etoki-data')!.textContent!) as PresentationData;
const { scene } = data;
const timeline = scene.timeline;
const frame = layerRenderer(scene);
const ends = animationEnds(scene);
const beats = timeline.chapters.flatMap((c) => c.beats);

const stage = document.getElementById('stage')!;
const notes = document.getElementById('notes')!;
const outline = document.getElementById('outline')!;
const sign = document.getElementById('paused')!;
const trouble = document.getElementById('trouble')!;
const status = document.getElementById('status')!;

let position: Position = start();
let captions = true;
/** On a touch screen, whose hints say Tap. There a Presentation plays through as any video does, unless told not to. */
const touch = matchMedia('(pointer:coarse)').matches;
/** A phone held sideways: it has no room beside the stage, so the Beat outline opens over it, and closes once a Beat is picked. */
const sideways = matchMedia('(max-height:500px) and (orientation:landscape)');
let autoplaying = touch;
/** Autoplay plays nothing before the presenter has asked for something to play. */
let asked = false;
let voiceOn = false;
const pacing = (): Pacing => ({ ends, captions, voice: voiceOn });
let lastTick: number | undefined;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function onClick(el: HTMLElement, action: () => Position): void {
  el.addEventListener('click', () => {
    step(action());
    el.blur();
  });
}

// The Beat outline: each Chapter, then its Beats with one dot per Cue.
interface Row {
  row: HTMLButtonElement;
  icon: HTMLElement;
  dots: HTMLElement[];
  bar: HTMLElement;
  hint: HTMLElement;
}
const autoplayButton = element('button', 'autoplay');
autoplayButton.id = 'autoplay';
autoplayButton.title = 'Autoplay (A)';
autoplayButton.addEventListener('click', () => {
  toggleAutoplay();
  autoplayButton.blur();
});
const toggles = element('div', 'toggles');
toggles.append(autoplayButton);
outline.append(toggles);

function decodeBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// The files the stage shows: each embedded one becomes a Blob URL when a picture first needs it.
const fileUrls = new Map<string, string>();
function fileUrl(name: string): string {
  let url = fileUrls.get(name);
  if (url === undefined) {
    const file = data.files?.[name];
    if (file === undefined) throw new Error(`"${name}" is not in this file`);
    url = 'url' in file ? file.url : URL.createObjectURL(new Blob([decodeBase64(file.base64)], scene.media?.[name] === undefined ? {} : { type: 'video/mp4' }));
    fileUrls.set(name, url);
  }
  return url;
}
/** The sound of a video could not be read, and this browser cannot play it with the video. */
let soundless = false;
// From the start, for Footage may only be opened once its Beat plays, when the tap or key for that has already been.
if (scene.stage.some(({ component, params }) => component === footage.type && (params['sound'] ?? false) !== false)) awaitPresenter();
const painters = new Map<string, OpenPainter>([[footage.type, liveFootage(fileUrl, data.voice === undefined ? 1 : UNDER_VOICE, () => (soundless = true))], ...pluginPainters(scene.plugins)]);
const stills = new Map<number, Promise<ImageBitmap>>();
/** One of the stills the file carries, decoded when it is first needed. */
function openStill(index: number): Promise<ImageBitmap> {
  const opening = stills.get(index) ?? createImageBitmap(new Blob([decodeBase64(data.stills!.images[index]!)], { type: 'image/webp' }));
  stills.set(index, opening);
  return opening;
}
const overPicture = overPictureRenderer(scene);
/** The time of the frame on the stage, at which what lies over a turned picture is drawn anew. */
let onStage = 0;
const pictures = new StagePictures(scene, painters, async (name) => (await fetch(fileUrl(name))).blob(), openStill, (instance, shown) => overPicture(onStage, instance, shown));

/**
 * Which still stands in for a picture that cannot be drawn: the current Beat's, and on a Beat's
 * first frame, which is the previous one's settled frame, that one's. A Beat that ends without
 * the picture has none, so then it is the nearest before it, or else after it.
 */
function stillFor(instance: string): number | undefined {
  const at = position.phase === 'ready' ? position.beat - 1 : position.beat;
  const has = (beat: { id: string }) => data.stills?.beats[beat.id]?.[instance] !== undefined;
  const beat = beats.slice(0, at + 1).findLast(has) ?? beats.find(has);
  return beat === undefined ? undefined : data.stills!.beats[beat.id]![instance];
}

/** What is drawn flat on the stage, bottom first: as the frame function wrote it, and as it is on the page. */
let flat: { svg: string; node: Element }[] = [];

function parse(svg: string): Element {
  const holder = document.createElement('template');
  holder.innerHTML = svg;
  return holder.content.firstElementChild!;
}

/** Stack a frame's layers in the stage, bottom first. */
function showLayers(layers: FrameLayer[]): void {
  const canvases = pictures.show(layers.filter((l) => l.kind === 'picture'), beatClock(position), stillFor);
  let next = 0;
  const before = flat;
  flat = layers.flatMap((layer) => (layer.kind === 'svg' ? [layer.svg] : [])).map((svg, i) => {
    const there = before[i];
    if (there === undefined) return { svg, node: parse(svg) };
    // One by one, so that a frame that fails halfway leaves on record what is there.
    if (there.svg !== svg) Object.assign(there, { node: patch(there.node, parse(svg)), svg });
    return there;
  });
  const kept = new Set<Element>(flat.map(({ node }) => node));
  let nextFlat = 0;
  // A canvas that is there already stays where it is, as does a painter's own one after it (pictures.ts):
  // taken out and put in again, some browsers take a while to show it.
  for (const child of [...stage.children]) if (child instanceof HTMLCanvasElement ? child.dataset.etokiPicture !== undefined && !canvases.includes(child) : !kept.has(child)) child.remove();
  let at = stage.firstChild;
  for (const layer of layers) {
    let node: Element;
    if (layer.kind === 'picture') node = canvases[next++]!;
    else node = flat[nextFlat++]!.node;
    if (node === at) at = at.nextSibling;
    else stage.insertBefore(node, at);
    while (at instanceof HTMLCanvasElement && at.dataset.etokiPicture === undefined) at = at.nextSibling;
  }
  pictures.draw();
}

/** Open every picture of the Script, so that none is still loading when its Beat comes. */
function loadPictures(): void {
  for (const beat of beats) {
    for (const layer of frame(settledTime(beat, scene.output.fps), { seenOnly: true })) if (layer.kind === 'picture') pictures.load(layer);
  }
}

// The voice: one audio element per narrated Beat, made from the embedded speech, or a `Speech` beside music and Sound effects.
const voices = new Map<string, Spoken>();
/** This browser cannot play the voice, such as an older one that does not know its format. */
let mute = false;
for (const [beatId, base64] of Object.entries(data.voice ?? {})) {
  const bytes = decodeBase64(base64);
  SOUND: if (data.sound !== undefined) {
    // One that only decodes needs no leave from the presenter. It takes the bytes away, so it gets a copy.
    const read = () => new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.slice().buffer).catch((error: unknown) => {
      mute = true;
      throw error;
    });
    voices.set(beatId, new Speech(read));
    continue;
  }
  const audio = document.createElement('audio');
  audio.preload = 'auto';
  audio.dataset.etokiBeat = beatId;
  audio.addEventListener('error', () => (mute = true), { once: true });
  audio.src = URL.createObjectURL(new Blob([bytes], { type: 'audio/webm' }));
  voices.set(beatId, audio);
  document.body.append(audio);
}
const voiced = voices.size > 0;
// A voiced Presentation speaks from the start; V or the outline's button silences it.
voiceOn = voiced;
const voiceButton = element('button', 'autoplay');
voiceButton.id = 'voice';
voiceButton.title = 'Voice (V)';
voiceButton.addEventListener('click', () => {
  toggleVoice();
  voiceButton.blur();
});
if (voiced) toggles.append(voiceButton);

SOUND: if (data.sound !== undefined) startSound(data.sound, decodeBase64, toggles);
// A Beat plays until its last Sound effect has begun, also one that is written after the last word.
SOUND: for (const beat of beats) for (const { at } of data.sound?.effects[beat.id] ?? []) ends.set(beat.id, Math.max(ends.get(beat.id) ?? beat.start, beat.start + at + 0.05));

const chapterHeads: HTMLButtonElement[] = [];
const rows: Row[] = [];
for (const chapter of timeline.chapters) {
  const head = element('button', 'chapter', chapter.title ?? chapter.id);
  head.dataset.etokiChapter = chapter.id;
  onClick(head, () => jumpToChapter(timeline, chapter.id, position));
  chapterHeads.push(head);
  outline.append(head);
  for (const beat of chapter.beats) {
    const row = element('button', 'beat');
    row.dataset.etokiBeat = beat.id;
    const icon = element('span', 'icon');
    const dotBox = element('span', 'dots', beat.cues.length === 0 ? 'still' : '');
    const dots = beat.cues.map(() => dotBox.appendChild(element('i', '')));
    const bar = element('span', 'bar');
    bar.append(element('span', ''));
    const hint = element('span', 'hint');
    row.append(icon, element('span', 'caption', beat.caption), dotBox, bar, hint);
    onClick(row, () => {
      if (sideways.matches) document.body.classList.add('hide-outline');
      return jumpToBeat(timeline, beat.id, position);
    });
    outline.append(row);
    rows.push({ row, icon, dots, bar, hint });
  }
}

const press = touch ? 'Tap' : 'Press →';
const resume = touch ? 'Tap' : 'Space';
const ICONS = { play: '●', wait: '▶', next: '✓', end: '■' } as const;

function hintFor(p: Progress): string {
  switch (p.step) {
    case 'play':
      return p.cues === 0 ? `${press} · no animation` : `${press} to play`;
    case 'wait':
      return p.fired < p.cues ? `${p.cues - p.fired} more coming…` : 'Finishing…';
    case 'next':
      return autoplaying ? `Done · next Beat in ${Math.ceil(holdLeft(timeline, position))} s` : `Done · ${press.toLowerCase()} for the next Beat`;
    case 'end':
      return 'End of the Script';
  }
}

let shownBeat = -1;
function drawOutline(): void {
  const index = position.beat;
  const chapterId = beats[index]!.chapterId;
  const p = progress(timeline, position);
  document.body.dataset.etokiAutoplay = String(autoplaying);
  autoplayButton.textContent = autoplaying ? '↻ Autoplay on' : '▶ Autoplay off';
  autoplayButton.setAttribute('aria-pressed', String(autoplaying));
  document.body.dataset.etokiVoice = String(voiceOn);
  voiceButton.textContent = voiceOn ? '🔊 Voice on' : '🔇 Voice off';
  voiceButton.setAttribute('aria-pressed', String(voiceOn));
  document.body.dataset.etokiStep = p.step;
  for (const head of chapterHeads) head.classList.toggle('current', head.dataset.etokiChapter === chapterId);
  rows.forEach((r, i) => {
    const isCurrent = i === index;
    r.row.className = `beat${i < index ? ' past' : ''}${isCurrent ? ` current step-${p.step}` : ''}`;
    if (isCurrent) r.row.setAttribute('aria-current', 'step');
    else r.row.removeAttribute('aria-current');
    r.icon.textContent = isCurrent ? ICONS[p.step] : i < index ? '✓' : '○';
    r.dots.forEach((d, k) => d.classList.toggle('fired', i < index || (isCurrent && k < p.fired)));
    r.hint.textContent = !isCurrent ? '' : position.paused ? `Paused · ${resume} to continue` : hintFor(p);
  });
  const settleAt = playLength(timeline, position, pacing());
  const bar = rows[index]!.bar.firstElementChild as HTMLElement;
  bar.style.width = `${p.step === 'wait' && settleAt > 0 ? Math.min(1, position.elapsed / settleAt) * 100 : 0}%`;
  if (index !== shownBeat) {
    rows[index]!.row.scrollIntoView({ block: 'nearest' });
    shownBeat = index;
  }
}

/** The Beat speech that is playing (or about to), if any. */
let speaking: Spoken | undefined;
/** Counts what was asked to play, so that one cut short does not end the one after it, which may be the same speech again. */
let playbacks = 0;

/**
 * Phones, iPhones above all, only let a sound play by itself once a tap or key has touched its element, and each
 * Beat has its own. Loading them does, in the first one, so that Autoplay can speak the Beats after it.
 */
const FIRST = ['pointerup', 'touchend', 'click', 'keydown'] as const;
function readyVoices(): void {
  // Not every event counts for the browser as asked for by the presenter.
  if (navigator.userActivation?.isActive === false) return;
  for (const type of FIRST) document.removeEventListener(type, readyVoices, true);
  for (const audio of voices.values()) if (audio !== speaking && audio instanceof HTMLAudioElement) audio.load();
}
if (voiced) for (const type of FIRST) document.addEventListener(type, readyVoices, true);

function stopVoice(): void {
  speaking?.pause();
  speaking = undefined;
}

/** Whether the Beat is running: in the middle of being played, and not paused. */
const running = (at: Position) => at.phase === 'playing' && !at.paused;

const beatClock = (at: Position): BeatClock => (running(at) ? 'running' : at.phase === 'playing' ? 'paused' : 'between');

/**
 * Keep the audio in step with the position: start the current Beat's speech from where the Beat
 * is when it starts running, at its start, after a Pause or over again, and stop it in a Pause and on any step
 * away. A Beat that settles by itself has finished its narration, so its speech is left to end.
 */
function followVoice(before: Position, natural: boolean): void {
  const audio = voiceOn ? voices.get(beats[position.beat]!.id) : undefined;
  const started = running(position) && (!running(before) || before.beat !== position.beat || position.elapsed < before.elapsed);
  if (audio === undefined || position.beat !== before.beat || (!natural && !running(position)) || started) stopVoice();
  // A Beat can play on after its speech has ended, and audio told to play at its end starts over.
  if (audio !== undefined && started && !(position.elapsed >= audio.duration)) {
    speaking = audio;
    heard = { at: -1, still: 0, ahead: 0 };
    audio.currentTime = position.elapsed;
    const playback = ++playbacks;
    audio.play().catch(() => {
      if (playbacks === playback) speaking = undefined;
    });
  }
}

/** Seconds that speech may stand still, as while a phone opens its loudspeaker, before the Beat goes on without it. */
const STALLED = 3;
/** Some browsers tell where the speech is only every 40 ms. When it has not moved for this many seconds, it does stand still. */
const TOLD = 0.12;
/** So many seconds before its end, speech that stands still has come to it. */
const ENDING = 0.3;
/** So many seconds away from the speech, the Beat jumps to it, or waits for it. */
const ASTRAY = 0.15;
/** Closer than that, it only goes this share faster or slower until it is with it again, which cannot be seen. */
const CATCH_UP = 0.1;
/** Where the speech was when it last moved, for how many seconds it has stood still since, and how far ahead of the Beat it then was. */
let heard = { at: -1, still: 0, ahead: 0 };

/**
 * Seconds the clock moves on. While the Beat is being spoken it stays with the speech, so the two
 * never drift; but it goes evenly from frame to frame, for the audio's own time comes in steps in
 * some browsers, and what moves would stop and jump with it.
 */
function clockStep(seconds: number): number {
  const audio = speaking;
  if (audio === undefined || audio.paused || audio.ended || position.phase !== 'playing') return seconds;
  const at = audio.currentTime;
  // The first look says where it starts, not that it has moved.
  if (heard.at < 0) heard = { at, still: TOLD, ahead: 0 };
  else if (at === heard.at) heard.still += seconds;
  else heard = { at, still: 0, ahead: at - (position.elapsed + seconds) };
  if (heard.still - TOLD > STALLED) {
    stopVoice();
    return seconds;
  }
  // At its end it stands still too, a moment before the browser says that it has ended.
  if (heard.still >= TOLD) return at >= audio.duration - ENDING ? seconds : 0;
  if (Math.abs(heard.ahead) > ASTRAY) {
    const jump = Math.max(0, seconds + heard.ahead);
    heard.ahead += seconds - jump;
    return jump;
  }
  const by = Math.max(-CATCH_UP * seconds, Math.min(CATCH_UP * seconds, heard.ahead));
  heard.ahead -= by;
  return seconds + by;
}

/** Apply a step by the presenter (a key or a click), then redraw. What was turned by hand goes back, whatever is still held. */
function step(to: Position): void {
  const before = position;
  position = to;
  asked = true;
  letGo();
  followVoice(before, false);
  draw();
}

function letGo(): void {
  gestures.end();
  pictures.letGo();
}

function draw(): void {
  const view = current(timeline, position, scene.output.fps);
  onStage = view.time;
  showLayers(frame(view.time, { captions, seenOnly: true }));
  document.body.dataset.etokiBeat = view.beatId;
  document.body.dataset.etokiChapter = view.chapterId;
  document.body.dataset.etokiPhase = view.phase;
  document.body.dataset.etokiPaused = String(position.paused === true);
  document.body.dataset.etokiCaptions = String(captions);
  const index = beats.findIndex((b) => b.id === view.beatId);
  const cue = currentCue(timeline, view);
  const cueText = cue === undefined ? '' : [cue.target, cue.action, ...cue.args].join(' ');
  document.body.dataset.etokiCue = cueText;
  status.textContent = `Beat ${index + 1} of ${beats.length} · ${view.beatId}${cueText === '' ? '' : ` · Cue: ${cueText}`}${autoplaying ? ' · Autoplay' : ''}`;
  notes.textContent = beats[index]!.caption;
  drawSign();
  drawControls();
  drawOutline();
}

/** The sign on the stage, seen in a Pause (CSS), says whether what is there can be turned. A still that takes a picture's place cannot. */
function drawSign(): void {
  const text = pictures.turnable() ? '❚❚ Paused · drag to turn' : '❚❚ Paused';
  if (sign.textContent !== text) sign.textContent = text;
  drawTrouble();
}

/** The messages on the stage about what this browser or device cannot do, by their text. Each fades out by itself (CSS) and stays here, so that it is not given again. */
const said = new Map<string, HTMLElement>();

/** Say on the stage, for a while, what this browser or device cannot do, as the Presentation goes on without it. */
function drawTrouble(): void {
  const still = 'This device cannot draw the picture here now, so a still stands in for it.';
  // Once in the whole Presentation: a still is drawn anew in every Beat, and the message lies over what the stage shows.
  say(still, said.has(still) || pictures.stats().some(({ state }) => state === 'still'));
  say('This browser cannot play the voice. A newer one may.', mute && voiceOn);
  SOUND: say('This browser cannot play the music or the Sound effects. A newer one may.', soundFailed());
  say('The sound of a video could not be loaded. Loading the page again may help.', soundless);
}

/** Give a message, unless it is there already, or take it away. */
function say(message: string, holds: boolean): void {
  const there = said.get(message);
  if (holds && there === undefined) said.set(message, trouble.appendChild(element('p', '', message)));
  else if (!holds && there !== undefined) {
    there.remove();
    said.delete(message);
  }
}

function frameLoop(now: number): void {
  const passed = lastTick === undefined ? 0 : Math.min((now - lastTick) / 1000, 0.25);
  lastTick = now;
  debug.frame(now, running(position) ? `${position.beat + 1} ${beats[position.beat]!.id}` : undefined);
  // Asked for first: a frame that fails is reported and missed, and the next one still comes.
  requestAnimationFrame(frameLoop);
  const seconds = clockStep(passed);
  if (running(position) && passed > 0 && seconds === 0) pictures.wait();
  const before = position;
  // A Pause stops the camera on its way back too.
  if (position.paused) pictures.halt();
  else pictures.advance(passed);
  if (autoplaying && asked) position = autoplay(timeline, position, seconds, pacing());
  else if (position.phase === 'playing') position = tick(timeline, position, seconds, pacing());
  if (position !== before) followVoice(before, true);
  SOUND: {
    const beat = beats[position.beat]!;
    beats.forEach(({ id }, i) => {
      const speech = voices.get(id);
      if (speech instanceof Speech) speech.near(voiceOn && (i === position.beat || i === position.beat + 1));
    });
    // Between Beats the clock stands at one's start or end, and the Bed goes on.
    const time = position.phase === 'settled' ? beat.end : beat.start + position.elapsed;
    followSound({ beat: position.beat, beatId: beat.id, phase: position.phase, time, clock: beat.start + position.elapsed, elapsed: position.elapsed, running: running(position), voice: voiceOn, paused: position.paused === true, begun: asked, autoplaying });
  }
  // Also where autoplay starts a Beat that was ready: what was turned meanwhile would else stand astray until its end.
  if (position.beat !== before.beat || (position.phase === 'playing' && before.phase === 'ready')) letGo();
  // A new frame while playing or on a change of Beat or phase; a held frame only counts down, and a paused one stays.
  if (running(position) || position.phase !== before.phase || position.beat !== before.beat) draw();
  else {
    if (position !== before) drawOutline();
    // Only pictures that were turned by hand, or that the browser lost.
    pictures.draw();
    // Which the browser may take away, or give back, at any time.
    drawSign();
  }
}

const toggle = (id: string) => document.body.classList.toggle(id);

/** The V key and the outline's button both turn the voice on or off; turned on, a running Beat speaks from where it is, and a paused one once it is continued. */
function toggleVoice(): void {
  if (!voiced) return;
  voiceOn = !voiceOn;
  stopVoice();
  if (voiceOn) followVoice({ ...position, phase: 'ready' }, false);
  draw();
}

/** The A key and the outline's button both turn autoplay on or off. */
function toggleAutoplay(): void {
  autoplaying = !autoplaying;
  asked ||= autoplaying;
  setPause(autoplayTurned(position, autoplaying));
}

/**
 * Draw a position whose Pause may have started or ended. A Pause leaves what was turned by hand
 * as it is; going on brings it back. Turning Autoplay off in a paused wait ends the Pause but
 * goes on with nothing, so it leaves that too.
 */
function setPause(to: Position): void {
  const before = position;
  position = to;
  // The voice stops as a Pause starts, and goes on as it ends.
  if (!before.paused !== !to.paused) followVoice(before, false);
  if (before.paused && !to.paused && (to.phase === 'playing' || autoplaying)) letGo();
  draw();
}

/** Pause or continue a playing Beat or Autoplay's wait. False where there is neither. */
function pauseOrContinue(): boolean {
  const to = playPause(timeline, position, autoplaying);
  if (to !== undefined) setPause(to);
  return to !== undefined;
}

/** The Space key: pause or continue, else step on. */
function spacebar(): void {
  if (!pauseOrContinue()) step(next(timeline, position));
}

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const before = position;
  switch (event.key) {
    case 'ArrowRight':
    case 'PageDown':
      position = next(timeline, position);
      break;
    case ' ':
      event.preventDefault();
      // Held down, it would go to and fro.
      if (!event.repeat) spacebar();
      return;
    case 'ArrowLeft':
    case 'PageUp':
      position = back(timeline, position, autoplaying);
      break;
    case 'Home':
      position = start();
      break;
    case 'n':
    case 'N':
      toggle('hide-notes');
      return;
    case 'm':
    case 'M':
      toggle('hide-outline');
      return;
    case 'c':
    case 'C':
      captions = !captions;
      event.preventDefault();
      draw();
      return;
    case 'a':
    case 'A':
      toggleAutoplay();
      event.preventDefault();
      return;
    case 'd':
    case 'D':
      debug.toggle();
      return;
    case 'v':
    case 'V':
      toggleVoice();
      event.preventDefault();
      return;
    default:
      return;
  }
  event.preventDefault();
  const to = position;
  position = before;
  step(to);
});

// The control bar (shown on small screens), and what fingers and the mouse do on the stage.
const controls = document.getElementById('controls')!;
/** Plays from the very start, whether Autoplay is on or not. */
const restart = () => next(timeline, start());
const restartButton = controls.querySelector<HTMLButtonElement>('.restart')!;
onClick(restartButton, restart);
/** Does what Space does, off the picture, where a tap can be mistaken for the start of a drag; at the end of the Script it starts over. */
const playButton = controls.querySelector<HTMLButtonElement>('.play')!;
playButton.addEventListener('click', () => {
  if (atEnd()) step(restart());
  else spacebar();
  playButton.blur();
});
const atEnd = () => progress(timeline, position).step === 'end';
/** The main button says what pressing it does now, and stands out while the Script waits for it. */
function drawControls(): void {
  const running = !position.paused && playPause(timeline, position, autoplaying) !== undefined;
  const text = running ? '❚❚ Pause' : atEnd() ? '↺ Play again' : '▶ Play';
  if (playButton.textContent !== text) playButton.textContent = text;
  playButton.classList.toggle('due', !running);
  restartButton.disabled = position.beat === 0 && position.phase === 'ready';
}
controls.querySelector('.beats')!.addEventListener('click', () => toggle('hide-outline'));
// Held sideways the Beat outline starts closed; upright there is room for it.
if (sideways.matches) toggle('hide-outline');
sideways.addEventListener('change', () => document.body.classList.toggle('hide-outline', sideways.matches));

/** Taking hold of a picture to turn or zoom it pauses a playing Beat, or Autoplay's wait, so that the camera is only moved by hand while the Script stands still. */
function takeHold(): void {
  if (!position.paused) pauseOrContinue();
}

/** What can be turned by hand at a point of the window; in a Pause, a drag or pinch takes hold from anywhere on the stage. The frame is as large as fits its layers' elements, in their middle. */
function holdAt(x: number, y: number, dragging: boolean): Hold | undefined {
  const { width, height } = scene.output;
  const rect = stage.firstElementChild!.getBoundingClientRect();
  const scale = Math.min(rect.width / width, rect.height / height);
  if (!(scale > 0)) return undefined;
  const hold = pictures.holdAt((x - rect.x - rect.width / 2) / scale + width / 2, (y - rect.y - rect.height / 2) / scale + height / 2, dragging && position.paused === true);
  // Not on pointer down: a press that does not move is a tap or click, which pauses or continues by itself.
  return (
    hold && {
      turn: (right, down) => {
        takeHold();
        hold.turn(right / scale, down / scale);
      },
      zoom: (by) => {
        takeHold();
        hold.zoom(by);
      },
    }
  );
}
/** A tap on the stage does what Space does. A click only pauses and continues, so that one never steps on by accident. */
function pressStage(by: 'tap' | 'click'): void {
  if (!pauseOrContinue() && by === 'tap') step(next(timeline, position));
}
const gestures = listen(stage, { holdAt, press: pressStage });
const debug = new DebugView(() => pictures.stats());

draw();
requestAnimationFrame(frameLoop);
setTimeout(loadPictures);
