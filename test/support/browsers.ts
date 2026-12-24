/** Starting the browsers of `npm run test:browsers`, which Etoki itself does not need. */
import type { Browser, BrowserType, LaunchOptions } from 'playwright';

/** Like `type.launch`, but says how to get a browser that is not there. */
export async function launch(type: BrowserType, options: LaunchOptions = {}): Promise<Browser> {
  return type.launch(options).catch((error: unknown) => {
    const message = String(error);
    if (/Executable doesn't exist/i.test(message)) throw new Error(`This needs the ${type.name()} of this Playwright version. To download it (once), run "npx playwright install ${type.name()}".`);
    if (/missing dependencies|error while loading shared libraries/i.test(message)) throw new Error(`This system lacks libraries that ${type.name()} needs. To install them, run "npx playwright install-deps ${type.name()}", which asks for an administrator's password.`);
    throw error;
  });
}
