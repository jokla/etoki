/** Draws an Assembly with three.js, in the page. The only state it keeps between frames is what it has loaded, and what a presenter did by hand. */
import type { Box, OpenFile, Painter, SurfacePicture } from 'etoki';
import { WebGLRenderer } from 'three';
import { moved } from '../box.ts';
import { Hand } from '../hand.ts';
import type { AssemblyState } from '../state.ts';
import { prepareRenderer } from './lighting.ts';
import { buildScene, type AssemblyScene } from './scene.ts';

export async function openAssembly(first: AssemblyState, openFile: OpenFile, changed: () => void): Promise<Painter<AssemblyState>> {
  const glb = await (await openFile(first.file)).arrayBuffer();
  const canvas = document.createElement('canvas');
  // Throws where there is no WebGL.
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  prepareRenderer(renderer);
  let built: AssemblyScene | undefined;
  let closed = false;
  // The browser may take WebGL away at any time, e.g. when the device sleeps, and give it back. What was on the graphics card is gone then.
  canvas.addEventListener('webglcontextlost', () => {
    built = undefined;
    if (!closed) changed();
  });
  let state = first;
  let surfaces: readonly SurfacePicture[] = [];
  const build = async () => {
    // Which Parts carry pictures does not change, so the first state says it for good.
    const scene = await buildScene(renderer, glb, first.screens);
    // Compiled now, so that the first frame that shows it does not keep the presenter waiting.
    await renderer.compileAsync(scene.scene, scene.camera);
    built = renderer.getContext().isContextLost() ? undefined : scene;
  };
  // If it cannot be built again, the stills stay.
  canvas.addEventListener('webglcontextrestored', () => void build().then(changed, () => undefined));
  await build();
  let hand = new Hand();
  const soft = document.createElement('canvas').getContext('2d')!;

  /** What the last `draw` showed, where the hand turned the camera from the Script's. */
  let turned: AssemblyState | undefined;

  return {
    async ready(next, _running, pictures) {
      state = next;
      surfaces = pictures;
      if (built === undefined) throw new Error('The browser stopped drawing 3D');
    },
    draw(ctx, box) {
      const seen = visible(ctx, box);
      if (seen === undefined || built === undefined) return;
      const { scene, camera, boxes, screens, show } = built;
      const { whole, x, y, width, height } = seen;
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
      const aspect = whole.width / whole.height;
      const parts = [...boxes].flatMap(([name, { min, max }]) => {
        const { look, position } = state.parts[name]!;
        return look.opacity > 0 ? [moved({ min: min.toArray(), max: max.toArray() }, position)] : [];
      });
      const drawn = { ...state, camera: hand.camera({ camera: state.camera, aspect, parts }) };
      turned = drawn.camera === state.camera ? undefined : drawn;
      show(drawn);
      for (const [name, shown] of screens) shown.show(surfaces.find((picture) => picture.element === name));
      camera.aspect = aspect;
      camera.setViewOffset(whole.width, whole.height, x - whole.x, y - whole.y, width, height);
      renderer.render(scene, camera);
      ctx.save();
      ctx.resetTransform();
      ctx.drawImage(softened(canvas, soft, { left: x > 0, top: y > 0, right: x + width < ctx.canvas.width, bottom: y + height < ctx.canvas.height }), x, y);
      ctx.restore();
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

/** Of the picture's shorter side, how far from an edge inside the frame it begins to fade: no further than the room a view leaves around the whole Assembly (FILL). */
const FADE = 0.07;

/**
 * The picture, fading out towards those of its edges that lie inside the frame, such as the one
 * above the captions: there is nothing there to be seen that would cut a Part off in a straight
 * line. `into` is kept from frame to frame, for it to be drawn in.
 */
function softened(picture: HTMLCanvasElement, into: CanvasRenderingContext2D, edges: Record<'left' | 'top' | 'right' | 'bottom', boolean>): HTMLCanvasElement {
  if (!Object.values(edges).includes(true)) return picture;
  const { width, height } = picture;
  if (into.canvas.width !== width || into.canvas.height !== height) Object.assign(into.canvas, { width, height });
  into.globalCompositeOperation = 'copy';
  into.drawImage(picture, 0, 0);
  into.globalCompositeOperation = 'destination-in';
  const reach = FADE * Math.min(width, height);
  const fade = (from: [number, number], to: [number, number]) => {
    const gradient = into.createLinearGradient(...from, ...to);
    // Slow at both ends, so that neither shows as a line.
    for (let i = 0; i <= 8; i++) gradient.addColorStop(i / 8, `rgb(0 0 0 / ${(i / 8) ** 2 * (3 - i / 4)})`);
    into.fillStyle = gradient;
    into.fillRect(0, 0, width, height);
  };
  if (edges.left) fade([0, 0], [reach, 0]);
  if (edges.top) fade([0, 0], [0, reach]);
  if (edges.right) fade([width, 0], [width - reach, 0]);
  if (edges.bottom) fade([0, height], [0, height - reach]);
  return into.canvas;
}

/** The whole pixels of the canvas that show some of `box`, and all of the box (`whole`) in the same pixels. Drawing only these keeps a close-up as quick as the rest. */
function visible(ctx: CanvasRenderingContext2D, box: Box): (Box & { whole: Box }) | undefined {
  const { a: sx, d: sy, e: dx, f: dy } = ctx.getTransform();
  const whole = { x: box.x * sx + dx, y: box.y * sy + dy, width: box.width * sx, height: box.height * sy };
  const x = Math.max(0, Math.floor(whole.x));
  const y = Math.max(0, Math.floor(whole.y));
  const width = Math.min(ctx.canvas.width, Math.ceil(whole.x + whole.width)) - x;
  const height = Math.min(ctx.canvas.height, Math.ceil(whole.y + whole.height)) - y;
  return width > 0 && height > 0 ? { whole, x, y, width, height } : undefined;
}
