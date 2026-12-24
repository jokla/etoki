/** Draws an Assembly as the product looks: its materials, in the light of a studio. */
import { WebGLRenderer } from 'three';
import type { AssemblyState } from '../state.ts';
import { prepareRenderer } from './lighting.ts';
import type { Built, Way } from './painter.ts';
import { buildScene } from './scene.ts';
import { warmStates, WARM } from './warm.ts';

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
      const render: Built['render'] = (state, { whole, x, y, width, height }) => {
        show(state);
        camera.aspect = whole.width / whole.height;
        camera.setViewOffset(whole.width, whole.height, x - whole.x, y - whole.y, width, height);
        renderer.render(scene, camera);
      };
      for (const state of warmStates(first)) {
        // With its light and as it will be seen, as both are compiled into the shaders; beside the page's own work, where the browser can.
        show(state);
        await renderer.compileAsync(scene, camera);
        render(state, WARM, 1, false);
      }
      return { boxes, screens, render };
    },
  };
}
