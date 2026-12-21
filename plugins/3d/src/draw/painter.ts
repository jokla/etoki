/** Draws an Assembly with three.js, in the page. The only state it keeps between frames is what it has loaded. */
import type { Box, OpenFile, Painter } from 'etoki';
import { WebGLRenderer } from 'three';
import type { AssemblyState } from '../state.ts';
import { prepareRenderer } from './lighting.ts';
import { buildScene } from './scene.ts';

export async function openAssembly(first: AssemblyState, openFile: OpenFile): Promise<Painter<AssemblyState>> {
  const glb = await (await openFile(first.file)).arrayBuffer();
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  prepareRenderer(renderer);
  const { scene, camera, show } = await buildScene(renderer, glb);
  let state = first;

  return {
    ready: async (next) => void (state = next),
    draw(ctx, box) {
      const seen = visible(ctx, box);
      if (seen === undefined) return;
      const { whole, x, y, width, height } = seen;
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
      show(state);
      camera.aspect = whole.width / whole.height;
      camera.setViewOffset(whole.width, whole.height, x - whole.x, y - whole.y, width, height);
      renderer.render(scene, camera);
      ctx.save();
      ctx.resetTransform();
      ctx.drawImage(canvas, x, y);
      ctx.restore();
    },
    close() {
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
