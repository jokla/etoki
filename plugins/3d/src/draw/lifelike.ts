/** Draws an Assembly as the product looks: its materials, in the light of a studio. */
import { WebGLRenderer } from 'three';
import type { AssemblyState } from '../state.ts';
import { prepareRenderer } from './lighting.ts';
import type { Way } from './painter.ts';
import { buildScene } from './scene.ts';

export function openLifelike(canvas: HTMLCanvasElement, first: AssemblyState): Way {
  // On its own background, unless there is something behind it to see, such as the paper of a Style.
  const renderer = new WebGLRenderer({ canvas, antialias: true, ...(first.bare === true ? { alpha: true } : {}) });
  prepareRenderer(renderer);
  return {
    renderer,
    async build(glb) {
      // Each time, because the renderer forgets it when the browser takes WebGL away.
      if (first.bare === true) renderer.setClearColor(0x000000, 0);
      const { scene, camera, boxes, screens, show } = await buildScene(renderer, glb, first.screens, first.bare);
      // Compiled now, so that the first frame that shows it does not keep the presenter waiting.
      await renderer.compileAsync(scene, camera);
      return {
        boxes,
        screens,
        render(state, { whole, x, y, width, height }) {
          show(state);
          camera.aspect = whole.width / whole.height;
          camera.setViewOffset(whole.width, whole.height, x - whole.x, y - whole.y, width, height);
          renderer.render(scene, camera);
        },
      };
    },
  };
}
