/**
 * Mouse and touch on the stage. What starts on something that can be turned by hand turns it
 * (drag or swipe), or makes it bigger or smaller (wheel or pinch); in a Pause, a drag or pinch
 * starting anywhere does. Elsewhere a swipe steps. A tap or
 * click anywhere is a press; the end of a drag, swipe or pinch is none.
 */
import type { Hold } from './pictures.ts';

export interface Gestures {
  /** What can be taken hold of at a point of the window, by a pointer (`dragging`) or the wheel. Its distances are in pixels of the window. */
  holdAt(x: number, y: number, dragging: boolean): Hold | undefined;
  next(): void;
  back(): void;
  /** A tap with a finger or a click with the mouse, on the stage. */
  press(by: 'tap' | 'click'): void;
}

/** Pixels a finger has to move sideways for a swipe back. */
const SWIPE = 40;
/** Pixels a finger or mouse may move and still be a tap or click. */
const STILL = { touch: 10, mouse: 3 };
/** How much one pixel of the wheel zooms, and one of a pinch on a trackpad, which browsers report as the wheel with Ctrl. */
const WHEEL = 0.0015;
const TRACKPAD_PINCH = 0.01;
/** Pixels in a line and a page, for wheels that count in those. */
const WHEEL_UNITS = [1, 16, 400];

interface Pointer {
  x: number;
  y: number;
  start: { x: number; y: number };
}

/** Listen on the stage. `end` drops what is going on, so that a step is not undone by a drag that is still held. */
export function listen(stage: HTMLElement, { holdAt, next, back, press }: Gestures): { end(): void } {
  const pointers = new Map<number, Pointer>();
  let hold: Hold | undefined;
  /** It has moved or has a second finger, so it is no tap. */
  let moved = false;
  let fingers = 0;

  const end = () => {
    pointers.clear();
    hold = undefined;
    moved = false;
    fingers = 0;
    stage.style.cursor = '';
  };
  const middle = () => {
    const [a, b = a] = [...pointers.values()] as [Pointer, Pointer?];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // More than two fingers mean nothing here.
    if (pointers.size === 2) return;
    // A mouse that was let go outside the stage never said so; what it did then is over.
    if (pointers.has(event.pointerId)) end();
    const { clientX: x, clientY: y } = event;
    pointers.set(event.pointerId, { x, y, start: { x, y } });
    fingers = Math.max(fingers, pointers.size);
    hold ??= holdAt(x, y, true);
    if (pointers.size === 2) {
      moved = true;
      const between = middle();
      hold ??= holdAt(between.x, between.y, true);
    }
    if (hold === undefined) return;
    stage.style.cursor = 'grabbing';
    // Follow it outside the stage too.
    for (const id of pointers.keys()) stage.setPointerCapture(id);
  });

  stage.addEventListener('pointermove', (event) => {
    const { clientX: x, clientY: y } = event;
    const pointer = pointers.get(event.pointerId);
    if (pointer === undefined) {
      if (event.pointerType === 'mouse' && event.buttons === 0) stage.style.cursor = holdAt(x, y, true) === undefined ? '' : 'grab';
      return;
    }
    if (!moved) {
      if (Math.hypot(x - pointer.start.x, y - pointer.start.y) < STILL[event.pointerType === 'mouse' ? 'mouse' : 'touch']) return;
      moved = true;
    }
    const before = middle();
    Object.assign(pointer, { x, y });
    if (hold === undefined) return;
    const after = middle();
    hold.turn(after.x - before.x, after.y - before.y);
    if (before.apart > 0 && after.apart > 0) hold.zoom(after.apart / before.apart);
  });

  stage.addEventListener('pointerup', (event) => {
    const pointer = pointers.get(event.pointerId);
    if (pointer === undefined) return;
    pointers.delete(event.pointerId);
    // The finger that is left goes on turning.
    if (pointers.size > 0) return;
    const tapped = fingers === 1 && !moved;
    const swiped = event.pointerType !== 'mouse' && fingers === 1 && moved && hold === undefined;
    end();
    if (tapped) return press(event.pointerType === 'mouse' ? 'click' : 'tap');
    if (!swiped) return;
    const dx = event.clientX - pointer.start.x;
    const dy = event.clientY - pointer.start.y;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE) return; // a scroll, not a step
    if (dx > SWIPE) back();
    else if (dx < -SWIPE) next();
  });
  stage.addEventListener('pointercancel', (event) => {
    if (pointers.delete(event.pointerId) && pointers.size === 0) end();
  });

  // Scrolling and selecting are for the rest of the page.
  const ours = (event: Event) => {
    if (hold !== undefined) event.preventDefault();
  };
  stage.addEventListener('touchstart', ours, { passive: false });
  stage.addEventListener('mousedown', ours);

  stage.addEventListener(
    'wheel',
    (event) => {
      const held = holdAt(event.clientX, event.clientY, false);
      if (held === undefined) return;
      event.preventDefault();
      const pixels = event.deltaY * WHEEL_UNITS[event.deltaMode]!;
      held.zoom(Math.exp(-Math.min(300, Math.max(-300, pixels)) * (event.ctrlKey ? TRACKPAD_PINCH : WHEEL)));
    },
    { passive: false },
  );
  return { end };
}
