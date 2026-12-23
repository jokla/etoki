/** Draws an Assembly with three.js, in the page. The only state it keeps between frames is what it has loaded, and what a presenter did by hand. */
import type { OpenFile, Painter, SurfacePicture } from 'etoki';
import { WebGLRenderer, type Box3 } from 'three';
import { Hand } from '../hand.ts';
import { placed } from '../pose.ts';
import type { AssemblyState } from '../state.ts';
import { softened, softMask, visible, within, type Seen } from './canvas.ts';
import { openLifelike } from './lifelike.ts';
import type { Screen } from './screens.ts';
import { openStyled } from './styled.ts';

/** An Assembly on the graphics card, as one way of drawing it has built it. */
export interface Built {
  /** The box around each Part while the Assembly is closed. */
  boxes: ReadonlyMap<string, Box3>;
  /** The faces that pictures are drawn on, by Part. */
  screens: ReadonlyMap<string, Screen>;
  /** Draw a state onto the renderer's canvas. `scale` is how many pixels one unit of the frame has; `quick` as in `Painter.draw`. */
  render(state: AssemblyState, seen: Seen, scale: number, quick: boolean): void;
}

/** One way of drawing: as the product looks, or in the project's Style. */
export interface Way {
  renderer: WebGLRenderer;
  /** Again after the browser took WebGL away. */
  build(glb: ArrayBuffer, first: AssemblyState): Promise<Built>;
}

export async function openAssembly(first: AssemblyState, openFile: OpenFile, changed: () => void): Promise<Painter<AssemblyState>> {
  const glb = await (await openFile(first.file)).arrayBuffer();
  const canvas = document.createElement('canvas');
  // Which way it is drawn does not change, nor which Parts carry pictures, so the first state says it for good.
  // Throws where there is no WebGL.
  const { renderer, build: buildIt } = (first.styling !== undefined ? openStyled : openLifelike)(canvas, first);
  let built: Built | undefined;
  let closed = false;
  // The browser may take WebGL away at any time, e.g. when the device sleeps, and give it back. What was on the graphics card is gone then.
  canvas.addEventListener('webglcontextlost', () => {
    built = undefined;
    if (!closed) changed();
  });
  let state = first;
  let surfaces: readonly SurfacePicture[] = [];
  const build = async () => {
    const made = await buildIt(glb, first);
    built = renderer.getContext().isContextLost() ? undefined : made;
  };
  // If it cannot be built again, the stills stay.
  canvas.addEventListener('webglcontextrestored', () => void build().then(changed, () => undefined));
  await build();
  let hand = new Hand();
  const soft = document.createElement('canvas').getContext('2d')!;

  /** What the last `draw` showed, where the hand turned the camera from the Script's. */
  let turned: AssemblyState | undefined;

  /** Draw the state that was made ready onto the renderer's canvas, or say that it cannot be. */
  const paint = (seen: Seen, scale: number, quick: boolean): boolean => {
    if (built === undefined) return false;
    const { boxes, screens, render } = built;
    const { whole, width, height } = seen;
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    const aspect = whole.width / whole.height;
    const parts = [...boxes].flatMap(([name, { min, max }]) => {
      const { look, pose, box } = state.parts[name]!;
      return look.opacity > 0 ? [box ?? placed({ min: min.toArray(), max: max.toArray() }, pose)] : [];
    });
    const drawn = { ...state, camera: hand.camera({ camera: state.camera, aspect, parts }) };
    turned = drawn.camera === state.camera ? undefined : drawn;
    for (const [name, shown] of screens) shown.show(surfaces.find((picture) => picture.element === name));
    render(drawn, seen, scale, quick);
    return true;
  };
  /** Which edges of what is seen lie inside the frame. */
  const inside = ({ x, y, width, height }: Seen, frame: { width: number; height: number }) => ({ left: x > 0, top: y > 0, right: x + width < frame.width, bottom: y + height < frame.height });

  return {
    async ready(next, _running, pictures) {
      state = next;
      surfaces = pictures;
      if (built === undefined) throw new Error('The browser stopped drawing 3D');
    },
    draw(ctx, box, quick = false) {
      const seen = visible(ctx, box);
      if (seen === undefined || !paint(seen, ctx.getTransform().d, quick)) return;
      ctx.save();
      ctx.resetTransform();
      ctx.drawImage(softened(canvas, soft, inside(seen, ctx.canvas)), seen.x, seen.y);
      ctx.restore();
    },
    drawOwn(pixels, scale, box, quick) {
      const seen = within(pixels, box);
      // On all of the frame, though only this part of it is shown: the box grows and shrinks with a zoom, and new memory on the graphics card for every frame of that would make them late.
      if (seen === undefined || !paint({ whole: box, x: 0, y: 0, width: pixels.width, height: pixels.height }, scale, quick)) return undefined;
      const mask = softMask(seen, inside(seen, pixels));
      return { canvas, area: { x: seen.x, y: seen.y, width: seen.width, height: seen.height }, ...(mask !== undefined ? { mask } : {}) };
    },
    byHand: {
      holds: (x, y) => built !== undefined && hand.holds(x, y),
      holdsAny: () => built !== undefined && hand.holdsAny(),
      turn: (right, down) => hand.turn(right, down),
      zoom: (by) => hand.zoom(by),
      wayBack: () => hand.wayBack(),
      back: (share) => hand.release(share),
      shown: () => turned,
    },
    rest() {
      hand = new Hand();
      turned = undefined;
    },
    close() {
      closed = true;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
