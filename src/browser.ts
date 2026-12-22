/** Starting Etoki's Chromium, the headless one its exact Playwright version names, with errors that say what to do. */
import { chromium, type Browser, type LaunchOptions } from 'playwright';

/** Chromium is not there or cannot start on this machine; the message says how to fix it. */
export class BrowserError extends Error {
  /** `missing`: not downloaded yet. `libraries`: the system lacks what it needs. */
  readonly reason: 'missing' | 'libraries';
  constructor(reason: BrowserError['reason'], message: string) {
    super(message);
    this.name = 'BrowserError';
    this.reason = reason;
  }
}

/** Playwright's own errors here are boxes of text over a stack trace, and name a command that may fetch another version. */
export function browserError(error: unknown): unknown {
  const message = error instanceof Error ? error.message : String(error);
  if (/Executable doesn't exist/i.test(message)) {
    return new BrowserError('missing', 'Etoki draws with its own Chromium, which is not on this machine yet. To download it (once), run "npx etoki setup".');
  }
  if (/missing dependencies|error while loading shared libraries/i.test(message)) {
    const libraries = [...new Set(message.match(/\blib[\w.+-]+\.so[\w.]*/g) ?? [])];
    return new BrowserError('libraries', `Etoki's Chromium cannot start: this system lacks libraries it needs${libraries.length > 0 ? ` (${libraries.join(', ')})` : ''}. To install them, run "npx playwright install-deps chromium", which asks for an administrator's password.`);
  }
  return error;
}

export async function launchBrowser(options: LaunchOptions = {}): Promise<Browser> {
  return chromium.launch(options).catch((error: unknown) => {
    throw browserError(error);
  });
}
