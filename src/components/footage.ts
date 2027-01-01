import { z } from 'zod';
import { closest } from '../project/closest.ts';
import { Duration, Id, parseDuration } from '../script/schema.ts';
import { ACTION_PRESETS, type CoreAction, type ResolvedCue } from '../stage/state.ts';
import { defineComponent, type Media } from './component.ts';

const Params = z
  .object({
    /** The video file, relative to the Script: an MP4 with H.264 video. */
    file: z.string().min(1).describe('The video file, relative to the Script: an MP4 with H.264 video'),
    marks: z.record(Id, Duration).default({}).describe('Marks: named moments of the video, e.g. { lid-off: 4.2s }, that a play Cue stops at'),
    start: Duration.default('0s').describe('Where the video stands before its first play'),
    fit: z.enum(['contain', 'cover']).default('contain').describe('contain shows the whole video in the area; cover fills the area and crops the rest'),
    sound: z
      .union([z.boolean(), z.literal('alone')])
      .default(false)
      .describe("true plays the video's own sound while the video plays, under the voice; alone plays it at its full level, and the Bed stops for it"),
  })
  .strict();

type FootageParams = z.infer<typeof Params>;

/** What Footage shows at one moment, for its painter. */
export interface FootageFrame {
  /** The video file, as the Script writes it. */
  file: string;
  /** Seconds into the file. */
  time: number;
  /** Whether the video is on its way to a Mark (or its end), rather than standing still. */
  playing: boolean;
  fit: 'contain' | 'cover';
  /** Whether the video's own sound is heard while it plays. */
  sound: boolean;
  /** Set when nothing else is heard with it, so that it keeps its full level. */
  alone?: true;
  /** Where in the file that sound begins, in seconds; absent when it does from the start. */
  soundBegins?: number;
}

export const FOOTAGE_ACTIONS = [...ACTION_PRESETS.instance, 'play'] as const satisfies readonly CoreAction[];

/** One stretch of playing: the video leaves `from` at `time` (on the Script's clock) and freezes at `to`. */
interface Run {
  time: number;
  from: number;
  to: number;
}

const standsAt = (run: Run, time: number): number => Math.min(run.to, run.from + Math.max(0, time - run.time));

/**
 * What each `play` does, in order. A play carries on from where the video stands, even mid-run.
 * One to an earlier Mark (a check error) leaves the video where it stands.
 */
function runs(cues: readonly Pick<ResolvedCue, 'action' | 'args' | 'time'>[], params: FootageParams, media: Media): Run[] {
  const out: Run[] = [];
  let stood: Run = { time: 0, from: parseDuration(params.start), to: parseDuration(params.start) };
  for (const cue of cues) {
    if (cue.action !== 'play') continue;
    const from = standsAt(stood, cue.time);
    stood = { time: cue.time, from, to: Math.max(from, targetOf(cue.args, params, media)) };
    out.push(stood);
  }
  return out;
}

/** Where a play stops, in seconds of the video: its Mark, or the end. */
function targetOf(args: readonly string[], params: FootageParams, media: Media): number {
  const mark = args[0] === undefined ? undefined : params.marks[args[0]];
  return mark === undefined ? (media[params.file]?.duration ?? Infinity) : parseDuration(mark);
}

/** Seconds as an author writes them, rounded up so that adding them is enough. */
const upSeconds = (s: number) => `${Math.ceil(s * 100 - 1e-6) / 100}s`;
const seconds = (s: number) => `${Math.round(s * 100) / 100}s`;

/**
 * A finished video, such as a recording or a cinematic render. `{<id> play <mark>}` plays it at
 * normal speed from where it stands up to a Mark, where it freezes; `{<id> play}` plays it to its end.
 */
export const footage = defineComponent<FootageParams>({
  type: 'footage',
  params: Params as z.ZodType<FootageParams>,
  actions: FOOTAGE_ACTIONS,
  files: ['file'],
  checkCue({ action, args, params }) {
    if (action !== 'play' || args.length === 0) return undefined;
    if (args.length > 1) return `"play" takes one Mark, or none to play to the end; it plays at normal speed, so leave out ${args.slice(1).map((a) => `"${a}"`).join(', ')}`;
    const mark = args[0]!;
    if (Object.hasOwn(params.marks, mark)) return undefined;
    const known = Object.keys(params.marks);
    if (known.length === 0) return `there is no Mark "${mark}"; add it to the instance's params, e.g. marks: { ${mark}: 1.5s }`;
    const near = closest(mark, known);
    return `there is no Mark "${mark}"${near !== undefined ? `; did you mean "${near}"?` : ''} (Marks: ${known.join(', ')})`;
  },
  cueLength({ action, args, params, media, time, earlier }) {
    if (action !== 'play') return undefined;
    const run = runs([...earlier, { action, args: [...args], time }], params, media).at(-1)!;
    return Number.isFinite(run.to) ? run.to - run.from : undefined;
  },
  check({ params, media, beats }) {
    const problems: { beat?: string; problem: string }[] = [];
    const length = media[params.file]?.duration;
    if (length === undefined) return [];
    if (params.sound !== false && media[params.file]?.sound !== true) return [{ problem: `params.sound: "${params.file}" has no sound; leave out "sound: ${params.sound}", or use a file that has it` }];
    const outside = (at: string) => parseDuration(at) > length + 1e-3;
    if (outside(params.start)) problems.push({ problem: `params.start: ${params.start} is past the end of the video, which is ${seconds(length)} long` });
    for (const [mark, at] of Object.entries(params.marks)) {
      if (outside(at)) problems.push({ problem: `params.marks.${mark}: ${at} is past the end of the video, which is ${seconds(length)} long` });
    }
    // Where the video stands makes no sense until its times do.
    if (problems.length > 0) return problems;
    const played: ResolvedCue[] = [];
    for (const beat of beats) {
      let last: Run | undefined;
      for (const cue of beat.cues) {
        if (cue.action !== 'play') continue;
        played.push(cue);
        last = runs(played, params, media).at(-1)!;
        const mark = cue.args[0];
        if (mark !== undefined && targetOf(cue.args, params, media) < last.from - 1e-3) {
          problems.push({ beat: beat.id, problem: `{play ${mark}} goes back: the Mark is at ${params.marks[mark]} and the video already stands at ${seconds(last.from)}; Footage only plays forwards, so play to a later Mark, or show the earlier moment with a second Footage instance` });
        }
      }
      const over = last === undefined ? 0 : last.time + (last.to - last.from) - beat.settled;
      if (over > 1e-6) {
        problems.push({ beat: beat.id, problem: `the video still plays when the Beat ends, for ${upSeconds(over)} more; add that much to the Beat's "hold", or play to an earlier Mark` });
      }
    }
    return problems;
  },
  picture({ params, media, area, cues, time }) {
    const run = runs(cues(), params, media).at(-1);
    const at = run === undefined ? parseDuration(params.start) : standsAt(run, time);
    const data: FootageFrame = { file: params.file, time: at, playing: run !== undefined && at < run.to, fit: params.fit, sound: params.sound !== false, ...(params.sound === 'alone' ? { alone: true } : {}) };
    const begins = media[params.file]?.soundBegins;
    if (params.sound !== false && begins !== undefined) data.soundBegins = begins;
    return { box: area, data };
  },
  sound({ params, media, cues }) {
    if (params.sound === false) return [];
    const played = runs(cues, params, media);
    // A play that interrupts another carries on from there.
    return played.map((run, i) => ({ file: params.file, time: run.time, from: run.from, duration: Math.min(run.to - run.from, (played[i + 1]?.time ?? Infinity) - run.time), ...(params.sound === 'alone' ? { alone: true as const } : {}) })).filter((run) => run.duration > 0);
  },
  draw: () => ({ kind: 'group', children: [] }),
});
