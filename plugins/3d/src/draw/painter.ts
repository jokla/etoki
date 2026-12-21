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
      show({ ...state, camera: hand.camera({ camera: state.camera, aspect, parts }) });
      for (const [name, shown] of screens) shown.show(surfaces.find((picture) => picture.element === name));
      camera.aspect = aspect;
      camera.setViewOffset(whole.width, whole.height, x - whole.x, y - whole.y, width, height);
      renderer.render(scene, camera);
      ctx.save();
      ctx.resetTransform();
      ctx.drawImage(canvas, x, y);
      ctx.restore();
    },
    byHand: {
      holds: (x, y) => built !== undefined && hand.holds(x, y),
      turn: (right, down) => hand.turn(right, down),
      zoom: (by) => hand.zoom(by),
      back: (share) => hand.release(share),
    },
    rest() {
      hand = new Hand();
    },
    close() {
      closed = true;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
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
