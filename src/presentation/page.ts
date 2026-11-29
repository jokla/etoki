/**
 * Runs inside the Presentation file. Draws frames live as SVG with the frame function (no
 * video), and steps Beat by Beat with the arrow keys. The state is also written to
 * `data-etoki-beat` and `data-etoki-phase` on the body, which tests and the preview read.
 *
 * Keys: Right / Space / PageDown next; Left / PageUp back; Home first Beat; N notes;
 * C captions; M chapter list.
 */
import { frameRenderer } from '../frame/frame.ts';
import type { Scene } from '../frame/scene.ts';
import { back, current, currentCue, jumpToChapter, next, start, tick, type Position } from './player.ts';

export interface PresentationData {
  scene: Scene;
}

const data = JSON.parse(document.getElementById('etoki-data')!.textContent!) as PresentationData;
const { scene } = data;
const timeline = scene.timeline;
const frame = frameRenderer(scene);
const beats = timeline.chapters.flatMap((c) => c.beats);

const stage = document.getElementById('stage')!;
const notes = document.getElementById('notes')!;
const chapterList = document.getElementById('chapters')!;
const status = document.getElementById('status')!;

let position: Position = start();
let captions = true;
let lastTick: number | undefined;

function button(label: string, onClick: () => void, id?: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  if (id !== undefined) b.dataset.etokiChapter = id;
  b.addEventListener('click', () => {
    onClick();
    b.blur();
  });
  return b;
}

for (const chapter of timeline.chapters) {
  chapterList.append(
    button(chapter.title ?? chapter.id, () => {
      position = jumpToChapter(timeline, chapter.id, position);
      draw();
    }, chapter.id),
  );
}

function draw(): void {
  const view = current(timeline, position, scene.output.fps);
  stage.innerHTML = frame(view.time, { captions });
  document.body.dataset.etokiBeat = view.beatId;
  document.body.dataset.etokiChapter = view.chapterId;
  document.body.dataset.etokiPhase = view.phase;
  document.body.dataset.etokiCaptions = String(captions);
  const index = beats.findIndex((b) => b.id === view.beatId);
  const cue = currentCue(timeline, view);
  const cueText = cue === undefined ? '' : [cue.target, cue.action, ...cue.args].join(' ');
  document.body.dataset.etokiCue = cueText;
  status.textContent = `Beat ${index + 1} of ${beats.length} · ${view.beatId}${cueText === '' ? '' : ` · Cue: ${cueText}`}`;
  notes.textContent = beats[index]!.caption;
  for (const b of chapterList.querySelectorAll<HTMLElement>('button')) b.classList.toggle('current', b.dataset.etokiChapter === view.chapterId);
}

function frameLoop(now: number): void {
  if (position.phase === 'playing') {
    const seconds = lastTick === undefined ? 0 : Math.min((now - lastTick) / 1000, 0.25);
    position = tick(timeline, position, seconds);
    draw();
  }
  lastTick = now;
  requestAnimationFrame(frameLoop);
}

const toggle = (id: string) => document.body.classList.toggle(id);

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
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
      toggle('hide-chapters');
      return;
    case 'c':
    case 'C':
      captions = !captions;
      break;
    default:
      return;
  }
  event.preventDefault();
  draw();
});

draw();
requestAnimationFrame(frameLoop);
