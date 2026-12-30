/**
 * The browsers of `npm run test:devices`, behind one small interface: Chrome on Android through
 * Playwright, and Safari on a simulated iPhone or iPad and on a Mac through Apple's own driver, which speaks
 * WebDriver. Playwright cannot drive Safari. Chromium with touch and Firefox stand in for the two
 * ways on a computer that has neither, so that the check itself can be tried there.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { _android, type Browser, type Page } from 'playwright';
import { softwareChromium } from './browsers.ts';

export const DEVICES = ['chromium', 'firefox', 'android', 'ios', 'safari'] as const;
export type DeviceName = (typeof DEVICES)[number];

export interface Device {
  /** What it is, with its version, for the report. */
  name: string;
  /** A touch screen, on which a Presentation plays by itself after the first tap. */
  touch: boolean;
  /** Opens a page of this computer's own server. */
  open: (port: number, path: string) => Promise<void>;
  /** Runs an expression in the page; its value has to survive JSON. */
  evaluate: <T>(expression: string) => Promise<T>;
  /** A tap or click by the browser itself, which lets sound play as a finger does. */
  tap: (selector: string) => Promise<void>;
  /** What one element looks like, in the screen's own pixels. */
  screenshot: (selector: string) => Promise<Buffer>;
  close: () => Promise<void>;
}

export async function startDevice(name: DeviceName): Promise<Device> {
  switch (name) {
    case 'chromium':
      return emulated();
    case 'android':
      return android();
    case 'firefox':
      return webDriver({ command: 'geckodriver', browser: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'] } }, touch: false });
    case 'safari':
      return webDriver({ command: 'safaridriver', browser: { browserName: 'safari' }, touch: false });
    case 'ios': {
      const udid = process.env.ETOKI_DEVICE_UDID;
      if (!udid) throw new Error('Set ETOKI_DEVICE_UDID to the id of a simulator that runs; scripts/devices/ios.sh does both.');
      return webDriver({
        command: 'safaridriver',
        browser: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': udid },
        touch: true,
      });
    }
  }
}

function ofPage(page: Page, rest: Pick<Device, 'name' | 'touch' | 'close'>): Device {
  return {
    ...rest,
    open: async (port, path) => void (await page.goto(`http://127.0.0.1:${port}${path}`)),
    evaluate: (expression) => page.evaluate(expression),
    tap: (selector) => page.locator(selector).tap(),
    screenshot: (selector) => page.locator(selector).screenshot(),
  };
}

async function emulated(): Promise<Device> {
  const browser: Browser = await softwareChromium(['--mute-audio']);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  return ofPage(page, { name: `Chromium ${browser.version()} with touch, not a real phone`, touch: true, close: () => browser.close() });
}

async function android(): Promise<Device> {
  const [device, ...others] = await _android.devices();
  if (device === undefined) throw new Error('No Android phone or emulator is connected: "adb devices" lists none.');
  if (others.length > 0) throw new Error('More than one Android phone or emulator is connected. Leave only one.');
  device.setDefaultTimeout(120_000);
  // Without this, Playwright refuses to tap, though the screen is a touch screen.
  const context = await device.launchBrowser({ hasTouch: true });
  context.setDefaultTimeout(120_000);
  const page = await context.newPage();
  const adb = (...args: string[]) => execFileSync('adb', ['-s', device.serial(), ...args]);
  let forwarded: string | undefined;
  const opened = ofPage(page, {
    name: `Chrome on ${device.model()}`,
    touch: true,
    close: async () => {
      // Each by itself: when Chrome or the emulator has died, that is the error to show, not one of these.
      await context.close().catch(() => undefined);
      try {
        if (forwarded !== undefined) adb('reverse', '--remove', forwarded);
      } catch {
        // Gone with the emulator.
      }
      await device.close().catch(() => undefined);
    },
  });
  return {
    ...opened,
    open: async (port, path) => {
      // The phone's own 127.0.0.1 then leads to this computer.
      const wanted = `tcp:${port}`;
      if (forwarded !== wanted) adb('reverse', wanted, wanted);
      forwarded = wanted;
      await opened.open(port, path);
    },
  };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/** The key under which WebDriver hands out elements, from its standard. */
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';

async function webDriver({ command: program, browser, touch }: { command: string; browser: Record<string, unknown>; touch: boolean }): Promise<Device> {
  const port = await freePort();
  const driver = spawn(program, ['--port', String(port)], { stdio: 'ignore' });
  // Where a system does not let it be stopped, as with Ubuntu's own Firefox, it must not keep the tests from ending.
  driver.unref();
  let failed: Error | undefined;
  driver.on('error', (error) => (failed = error));
  driver.on('exit', (code) => (failed ??= new Error(`${program} ended with ${code}`)));

  const call = async <T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> => {
    // A new simulator can take minutes to start Safari for the first time.
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(240_000) });
    const { value } = (await response.json()) as { value: T & { error?: string; message?: string } };
    if (!response.ok) throw new Error(`${program} answered ${method} ${path} with "${value.error}": ${value.message}`);
    return value;
  };

  try {
    for (let tries = 0; ; tries++) {
      if (failed !== undefined) throw failed;
      if (await call<{ ready: boolean }>('GET', '/status').then(() => true, () => false)) break;
      if (tries === 60) throw new Error(`${program} did not start within 15 s`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const begin = () => call<{ sessionId: string; capabilities: Record<string, string> }>('POST', '/session', { capabilities: { alwaysMatch: browser } });
    // On a slow Mac, Safari on a simulator that has just started can take longer to answer than Apple's driver waits.
    const { sessionId, capabilities } = await begin().catch(begin).catch(begin);
    const session = `/session/${sessionId}`;
    const element = async (selector: string) => `${session}/element/${(await call<Record<string, string>>('POST', `${session}/element`, { using: 'css selector', value: selector }))[ELEMENT]}`;
    let touched = false;
    /**
     * A tap as iOS's driver needs it. It holds back the lifting of a finger until its next input, also in its own click, so that a tap
     * would never end. After the first tap of a session that has to be a move, and after later ones the call that lets go of everything:
     * others found the driver to hang on anything else (scripts/real-mobile-nav.mjs in etelford32/ParkersPhysics).
     */
    const finger = async (box: { x: number; y: number; width: number; height: number }) => {
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + box.height / 2);
      const input = (actions: unknown[]) => call('POST', `${session}/actions`, { actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions }] });
      const move = (to: number) => ({ type: 'pointerMove', origin: 'viewport', x: to, y, duration: 0 });
      await input([move(x), { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }]);
      if (touched) await call('DELETE', `${session}/actions`);
      else await input([move(x + 1)]);
      touched = true;
    };
    return {
      name: [capabilities.browserName, capabilities.browserVersion, 'on', capabilities['safari:deviceName'] ?? capabilities.platformName, capabilities['safari:platformVersion'] ?? ''].join(' ').trim(),
      touch,
      open: (page, path) => call('POST', `${session}/url`, { url: `http://127.0.0.1:${page}${path}` }),
      evaluate: (expression) => call('POST', `${session}/execute/sync`, { script: `return (${expression});`, args: [] }),
      tap: async (selector) => (touch ? finger(await call('GET', `${await element(selector)}/rect`)) : call('POST', `${await element(selector)}/click`, {})),
      screenshot: async (selector) => Buffer.from(await call<string>('GET', `${await element(selector)}/screenshot`), 'base64'),
      close: async () => {
        await call('DELETE', session).catch(() => undefined);
        driver.kill();
      },
    };
  } catch (error) {
    driver.kill();
    throw error;
  }
}
