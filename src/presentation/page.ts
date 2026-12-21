/**
 * Runs inside the Presentation file. Draws frames live as SVG with the frame function (no
 * video), and steps Beat by Beat with the arrow keys. The Beat outline beside the stage lists
 * every Chapter and Beat and shows whether the current Beat is still animating or done. The
 * state is also written to `data-etoki-beat`, `data-etoki-phase` and `data-etoki-step` on the
 * body, which tests and the preview read.
 *
 * Keys: Right / Space / PageDown next; Left / PageUp back; Home first Beat; N notes;
 * C captions; M Beat outline; A autoplay (steps on by itself at the video's pace);
 * V voice, in a voiced project (on by default).
 *
 * On a phone or tablet: tap the stage or swipe left for next, swipe right for back. On a small
 * screen a bar of Back, Next and Beat outline buttons sits by the stage; on a phone held
 * sideways the stage fills the screen and the Beat outline opens over it from that bar.
 *
 * The voice: each narrated Beat's speech has an `<audio data-etoki-beat>` element. While the
 * voice is on, a Beat plays its speech from the start whenever it starts playing, and any
 * step away (Next to its settled frame, another Beat, Back, Home) stops it. While it speaks,
 * the Beat's clock follows the audio, so the Beat settles, and autoplay moves on, only once
 * the narration has ended. `data-etoki-voice` on the body says whether the voice is on.
 *
 * Pictures: a frame's layers are stacked in the stage, each picture on its own
 * `<canvas data-etoki-picture="<instance>">`. Its `data-etoki-ready` is "true" once it shows the
 * current frame, "false" while that is on its way, and "error" when it cannot be shown.
 */
import { footage } from '../components/footage.ts';
import { animationEnds, layerRenderer, type FrameLayer, type PictureLayer } from '../frame/frame.ts';
import { settledTime, type Scene } from '../frame/scene.ts';
import { UNDER_VOICE } from '../frame/sound.ts';
import { liveFootage } from '../picture/live-footage.ts';
import { Pictures, type OpenPainter } from '../picture/painter.ts';
import { pluginPainters } from '../picture/plugins.ts';
import { autoplay, back, current, currentCue, holdLeft, jumpToBeat, jumpToChapter, next, playLength, progress, start, tick, type Pacing, type Position, type Progress } from './player.ts';

export interface PresentationData {
  scene: Scene;
  /** Each narrated Beat's speech, by Beat id: Opus in WebM, base64-encoded. Absent when unvoiced. */
  voice?: Record<string, string>;
  /** The files the stage shows, by name (`Project.files`): embedded, or where they are next to this file. Absent when it shows none. */
  files?: Record<string, { base64: string } | { url: string }>;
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
const status = document.getElementById('status')!;

let position: Position = start();
let captions = true;
let autoplaying = false;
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
const painters = new Map<string, OpenPainter>([[footage.type, liveFootage(fileUrl, data.voice === undefined ? 1 : UNDER_VOICE)], ...pluginPainters(scene.plugins)]);
const pictures = new Pictures(scene, painters, async (name) => (await fetch(fileUrl(name))).blob());

/** The canvas of each picture on screen, by instance. Kept from frame to frame, so a picture stays until its next one is ready. */
const canvases = new Map<string, HTMLCanvasElement>();
/** Counts what each canvas was asked to show, so that a picture that is late does not replace a newer one. */
const asked = new WeakMap<HTMLCanvasElement, number>();

/** Stack a frame's layers in the stage, bottom first. */
function showLayers(layers: FrameLayer[]): void {
  const shown = new Set(layers.flatMap((l) => (l.kind === 'picture' ? [l.instance] : [])));
  for (const instance of canvases.keys()) if (!shown.has(instance)) canvases.delete(instance);
  pictures.restAllBut(shown);
  stage.replaceChildren(
    ...layers.map((layer) => {
      if (layer.kind === 'picture') return showPicture(layer);
      const holder = document.createElement('template');
      holder.innerHTML = layer.svg;
      return holder.content.firstElementChild!;
    }),
  );
}

function showPicture(layer: PictureLayer): HTMLCanvasElement {
  let canvas = canvases.get(layer.instance);
  if (canvas === undefined) {
    canvas = document.createElement('canvas');
    canvas.width = scene.output.width;
    canvas.height = scene.output.height;
    canvas.dataset.etokiPicture = layer.instance;
    canvases.set(layer.instance, canvas);
  }
  const target = canvas;
  const turn = (asked.get(target) ?? 0) + 1;
  asked.set(target, turn);
  target.dataset.etokiReady = 'false';
  const show = (state: 'true' | 'error', draw: (ctx: CanvasRenderingContext2D) => void) => {
    if (asked.get(target) !== turn) return;
    const ctx = target.getContext('2d')!;
    ctx.clearRect(0, 0, target.width, target.height);
    draw(ctx);
    target.dataset.etokiReady = state;
  };
  pictures.ready(layer, position.phase === 'playing').then(
    (draw) => show('true', draw),
    (error: unknown) => show('error', (ctx) => drawProblem(ctx, layer, error instanceof Error ? error.message : String(error))),
  );
  return target;
}

/** Say in the picture's place why it is missing. */
function drawProblem(ctx: CanvasRenderingContext2D, { box }: PictureLayer, message: string): void {
  ctx.fillStyle = scene.theme.surface;
  ctx.fillRect(box.x, box.y, box.width, box.height);
  ctx.fillStyle = scene.theme.warning;
  ctx.font = `${Math.round(scene.output.height / 30)}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(message, box.x + box.width / 2, box.y + box.height / 2, box.width * 0.9);
}

/** Open every picture of the Script, so that none is still loading when its Beat comes. */
function loadPictures(): void {
  for (const beat of beats) {
    for (const layer of frame(settledTime(beat, scene.output.fps))) if (layer.kind === 'picture') pictures.load(layer).catch(() => undefined);
  }
}

// The voice: one audio element per narrated Beat, made from the embedded speech.
const voices = new Map<string, HTMLAudioElement>();
for (const [beatId, base64] of Object.entries(data.voice ?? {})) {
  const bytes = decodeBase64(base64);
  const audio = document.createElement('audio');
  audio.preload = 'auto';
  audio.dataset.etokiBeat = beatId;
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
    onClick(row, () => jumpToBeat(timeline, beat.id, position));
    outline.append(row);
    rows.push({ row, icon, dots, bar, hint });
  }
}

/** On a touch screen the hints say Tap, not →. */
const press = matchMedia('(pointer:coarse)').matches ? 'Tap Next' : 'Press →';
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
  autoplayButton.textContent = autoplaying ? '❚❚ Autoplay on' : '▶ Autoplay off';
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
    r.hint.textContent = isCurrent ? hintFor(p) : '';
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
let speaking: HTMLAudioElement | undefined;

function stopVoice(): void {
  speaking?.pause();
  speaking = undefined;
}

/**
 * Keep the audio in step with the position: start the current Beat's speech from its start
 * when the Beat starts playing, and stop it on any step away. A Beat that settles by itself
 * has finished its narration, so its speech is left to end.
 */
function followVoice(before: Position, natural: boolean): void {
  const audio = voiceOn ? voices.get(beats[position.beat]!.id) : undefined;
  const started = position.phase === 'playing' && (before.phase !== 'playing' || before.beat !== position.beat);
  if (audio === undefined || position.beat !== before.beat || (!natural && position.phase !== 'playing') || started) stopVoice();
  if (audio !== undefined && started) {
    speaking = audio;
    audio.currentTime = position.elapsed;
    audio.play().catch(() => {
      if (speaking === audio) speaking = undefined;
    });
  }
}

/** Seconds the clock moves on: the audio's own time while the Beat is being spoken, so the two never drift. */
function clockStep(seconds: number): number {
  const audio = speaking;
  if (audio === undefined || audio.paused || audio.ended || position.phase !== 'playing') return seconds;
  return Math.max(0, audio.currentTime - position.elapsed);
}

/** Apply a step by the presenter (a key or a click), then redraw. */
function step(to: Position): void {
  const before = position;
  position = to;
  followVoice(before, false);
  draw();
}

function draw(): void {
  const view = current(timeline, position, scene.output.fps);
  showLayers(frame(view.time, { captions }));
  document.body.dataset.etokiBeat = view.beatId;
  document.body.dataset.etokiChapter = view.chapterId;
  document.body.dataset.etokiPhase = view.phase;
  document.body.dataset.etokiCaptions = String(captions);
  const index = beats.findIndex((b) => b.id === view.beatId);
  const cue = currentCue(timeline, view);
  const cueText = cue === undefined ? '' : [cue.target, cue.action, ...cue.args].join(' ');
  document.body.dataset.etokiCue = cueText;
  status.textContent = `Beat ${index + 1} of ${beats.length} · ${view.beatId}${cueText === '' ? '' : ` · Cue: ${cueText}`}${autoplaying ? ' · Autoplay' : ''}`;
  notes.textContent = beats[index]!.caption;
  drawOutline();
}

function frameLoop(now: number): void {
  const seconds = clockStep(lastTick === undefined ? 0 : Math.min((now - lastTick) / 1000, 0.25));
  const before = position;
  if (autoplaying) position = autoplay(timeline, position, seconds, pacing());
  else if (position.phase === 'playing') position = tick(timeline, position, seconds, pacing());
  if (position !== before) followVoice(before, true);
  // A new frame while playing or on a change of Beat or phase; a held frame only counts down.
  if (position.phase === 'playing' || position.phase !== before.phase || position.beat !== before.beat) draw();
  else if (position !== before) drawOutline();
  lastTick = now;
  requestAnimationFrame(frameLoop);
}

const toggle = (id: string) => document.body.classList.toggle(id);

/** The V key and the outline's button both turn the voice on or off; turned on, a playing Beat speaks from where it is. */
function toggleVoice(): void {
  if (!voiced) return;
  voiceOn = !voiceOn;
  stopVoice();
  if (voiceOn && position.phase === 'playing') followVoice({ ...position, phase: 'ready' }, false);
  draw();
}

/** The A key and the outline's button both turn autoplay on or off. */
function toggleAutoplay(): void {
  autoplaying = !autoplaying;
  draw();
}

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const before = position;
  switch (event.key) {
    case 'ArrowRight':
    case 'PageDown':
    case ' ':
      position = next(timeline, position);
      break;
    case 'ArrowLeft':
    case 'PageUp':
      position = back(timeline, position);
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
      break;
    case 'a':
    case 'A':
      toggleAutoplay();
      event.preventDefault();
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

// Touch: the control bar (shown on small screens), and taps and swipes on the stage.
const controls = document.getElementById('controls')!;
onClick(controls.querySelector('.back')!, () => back(timeline, position));
onClick(controls.querySelector('.next')!, () => next(timeline, position));
controls.querySelector('.beats')!.addEventListener('click', () => toggle('hide-outline'));
// A phone held sideways has no room beside the stage, so its Beat outline starts closed.
if (matchMedia('(max-height:500px) and (orientation:landscape)').matches) toggle('hide-outline');

const SWIPE = 40;
let touchStart: { x: number; y: number } | undefined;
stage.addEventListener('pointerdown', (event) => {
  touchStart = event.pointerType === 'mouse' ? undefined : { x: event.clientX, y: event.clientY };
});
stage.addEventListener('pointerup', (event) => {
  if (touchStart === undefined) return;
  const dx = event.clientX - touchStart.x;
  const dy = event.clientY - touchStart.y;
  touchStart = undefined;
  if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE) return; // a scroll, not a step
  step(dx > SWIPE ? back(timeline, position) : next(timeline, position));
});
stage.addEventListener('pointercancel', () => {
  touchStart = undefined;
});

draw();
requestAnimationFrame(frameLoop);
setTimeout(loadPictures);
