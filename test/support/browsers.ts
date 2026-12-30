/** Starting the browsers of `npm run test:browsers`, which Etoki itself does not need. */
import { existsSync } from 'node:fs';
import { chromium, firefox, webkit, type Browser, type BrowserType, type LaunchOptions } from 'playwright';

/** Like `type.launch`, but says how to get a browser that is not there. */
export async function launch(type: BrowserType, options: LaunchOptions = {}): Promise<Browser> {
  return type.launch(options).catch((error: unknown) => {
    const message = String(error);
    if (/Executable doesn't exist/i.test(message)) throw new Error(`This needs the ${type.name()} of this Playwright version. To download it (once), run "npx playwright install ${type.name()}".`);
    if (/missing dependencies|error while loading shared libraries/i.test(message)) throw new Error(`This system lacks libraries that ${type.name()} needs. To install them, run "npx playwright install-deps ${type.name()}", which asks for an administrator's password.`);
    throw error;
  });
}

// 3D is drawn in software everywhere, so that neither the graphics card nor its driver makes a difference. With some
// drivers, WebKit on Linux shows no video at all.
const MESA = '/usr/share/glvnd/egl_vendor.d/50_mesa.json';
const SOFTWARE = { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', ...(existsSync(MESA) ? { __EGL_VENDOR_LIBRARY_FILENAMES: MESA, __GLX_VENDOR_LIBRARY_NAME: 'mesa' } : {}) } as Record<string, string>;

export const softwareChromium = (extraArgs: readonly string[] = []): Promise<Browser> =>
  launch(chromium, { channel: 'chromium', args: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...extraArgs] });

/** On a machine without any graphics card, Firefox has WebGL only when told to, and with a screen: `xvfb-run` gives it one. */
export const softwareFirefox = (prefs: Record<string, string | number | boolean> = {}): Promise<Browser> =>
  launch(firefox, { firefoxUserPrefs: { 'webgl.forbid-hardware': true, 'webgl.force-enabled': true, ...prefs }, env: SOFTWARE });

export const softwareWebkit = (): Promise<Browser> =>
  launch(webkit, { env: SOFTWARE });
