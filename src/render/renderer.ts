/** Which drawing hardware a render uses (`output.renderer`, `--gpu`). */
export type Renderer = 'software' | 'gpu';

/**
 * Chromium arguments that choose the renderer explicitly, so that what the browser picks on its
 * own (and so the machine's graphics card) cannot change a software render's bytes.
 * `--disable-gpu` matters: without it Chromium rasterises 2D canvas partly on a card when it finds one,
 * and a frame differs by a few levels from one without (measured: PSNR 55 dB, different MP4).
 * WebGL still runs, in SwiftShader, which is what 3D Assemblies are drawn with.
 */
export function rendererArgs(renderer: Renderer): string[] {
  return renderer === 'software'
    ? ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl'];
}

/** Whether a WebGL renderer string (the unmasked one) names drawing on the processor, not a graphics card. */
export function isSoftwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen|\bcpu\b/i.test(name);
}

/** The browser's unmasked WebGL renderer, or undefined when it has no WebGL. Run in the page. */
export function webglRenderer(): string | undefined {
  const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
  if (gl === null) return undefined;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL));
}

/** `--gpu` was asked for and the browser has no usable graphics card. */
export class GraphicsError extends Error {
  constructor(graphics: string | undefined) {
    super(
      `--gpu: the browser could not use a graphics card (${graphics === undefined ? 'WebGL is not available' : `it drew with "${graphics}", which is software`}). ` +
        'Etoki does not fall back, so nothing was rendered. Render without --gpu (and without "renderer: gpu" in etoki.yaml), or make a graphics card available to Chromium.',
    );
    this.name = 'GraphicsError';
  }
}
