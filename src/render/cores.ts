/**
 * Keeps the number of processor cores out of a video's bytes. Chromium's software H.264 encoder cuts
 * each frame into one slice per core (up to 2 from 640×480, 4 from 1280×720, 8 from 1920×1080), and with 2 to 4
 * slices it moves their edges by how long each took, so even two renders on one machine differ. A page cannot choose
 * the number. So the page's process starts on one core, which is when Chromium counts them, once, and then gets them all.
 * Linux only: it needs `taskset` (util-linux).
 */
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import type { Browser } from 'playwright';

/** Frames with fewer pixels than this are encoded whole, however many cores there are. */
const SLICED_FROM = 640 * 480;

/** Whether the encoder cuts frames of this size by the number of cores it counts. */
export const dependsOnCores = (width: number, height: number): boolean => width * height >= SLICED_FROM;

/** The cores this process may use, as `taskset` lists them ("0-3,8"), or undefined where they cannot be chosen. */
export function usableCores(): string | undefined {
  if (process.platform !== 'linux') return undefined;
  try {
    const cores = /^Cpus_allowed_list:\s*(\S+)$/m.exec(readFileSync('/proc/self/status', 'utf8'))?.[1];
    if (cores === undefined) return undefined;
    execFileSync('taskset', ['-c', firstOf(cores), 'true'], { stdio: 'ignore' });
    return cores;
  } catch {
    return undefined;
  }
}

const firstOf = (cores: string): string => /^\d+/.exec(cores)![0];

/** Chromium arguments that start the processes of its pages on one core. */
export const oneCoreArgs = (cores: string): string[] => [`--renderer-cmd-prefix=taskset -c ${firstOf(cores)}`];

/** Let the open pages use all `cores`; Chromium has counted by now and keeps its count. */
export async function useCores(browser: Browser, cores: string): Promise<void> {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  await session.detach();
  // A process that has just ended, such as the blank page's, is no loss; one left on one core is only slower.
  await Promise.all(processInfo.filter((p) => p.type === 'renderer').map((p) => promisify(execFile)('taskset', ['-a', '-c', '-p', cores, String(p.id)]).catch(() => undefined)));
}
