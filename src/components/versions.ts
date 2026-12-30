/**
 * Values that Cues change (ADR 0015): `{rounds show after}` brings a value to another of its Versions
 * and `{rounds reveal}` lets it grow from nothing, aimed at one Element or at the whole instance.
 * What a value is (a number, a list of points, on or off) and how it is drawn is its Component's.
 */
import { closest } from '../project/closest.ts';
import { Id } from '../script/schema.ts';
import { ease, isDuration, transitionLength, type ResolvedCue } from '../stage/state.ts';
import type { CheckedBeat, CheckFinding, DrawContext } from './component.ts';

/** A value, or one for each Version: `2.08` or `{ before: 2.08, after: 1.32 }`. */
export type Versioned<T> = T | Readonly<Record<string, T>>;

export const hasVersions = <T>(value: Versioned<T>): value is Readonly<Record<string, T>> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Everything a value can be, in the order its Versions are written. */
export const everyVersion = <T>(value: Versioned<T>): T[] => (hasVersions(value) ? Object.values(value) : [value]);

/** The same with the name of each, which one without Versions does not have. */
export const byVersion = <T>(value: Versioned<T>): [version: string | undefined, one: T][] => (hasVersions(value) ? Object.entries(value) : [[undefined, value]]);

/** What a value is in a Version; one without Versions is the same in all. */
export const valueIn = <T>(value: Versioned<T>, version: string | undefined): T => (hasVersions(value) ? value[version!]! : value);

/** An Element whose value Cues change. */
export interface Changing {
  id: string;
  /** The names of its Versions, the one shown at the start first; none when its value is fixed. */
  versions: readonly string[];
  /** Whether `reveal` lets it grow from nothing. */
  grows: boolean;
  /** Seconds a `show` takes where its Cue does not say; 1.2 unless given. */
  takes?: number;
}

/** Where a value is on its way at one moment. */
export interface Change {
  /** The Versions it comes from and goes to; undefined for a fixed value. */
  from: string | undefined;
  to: string | undefined;
  /** 0..1, eased: how far it is from the one to the other. */
  progress: number;
  /** 0..1: how much of the time it takes to get there has passed. */
  passed: number;
  /** When it sets out and when it is there, in seconds. */
  during: readonly [number, number];
  /** 0..1, eased: how much of it has grown since its `reveal`; 1 without one. */
  grown: number;
  /** 0..1: how far it has left its first Version, for the trace of where it started. */
  away: number;
}

/** Seconds a `show` takes where its Cue does not say. */
const DEFAULT_SHOW_TRANSITION = 1.2;

/** Seconds a `show` with these arguments takes. */
export const showLength = (args: readonly string[], takes = DEFAULT_SHOW_TRANSITION): number => (args.some(isDuration) ? transitionLength(args) : takes);
const changes = (cue: Pick<ResolvedCue, 'action'>) => cue.action === 'show' || cue.action === 'reveal';

/** Seconds a `show` or `reveal` takes, for `Component.cueLength`; undefined for other actions. */
export function changeLength({ action, args }: { action: string; args: readonly string[] }, takes?: number): number | undefined {
  return changes({ action }) ? showLength(args, takes) : undefined;
}

/** Where a value is at the time of `context`: from the Cues before it alone, so any moment can be asked for on its own. */
export function changeAt({ cues, time }: Pick<DrawContext<never>, 'cues' | 'time'>, { id, versions, takes }: Changing): Change {
  const first = versions[0];
  const change: Change = { from: first, to: first, progress: 1, passed: 1, during: [0, 0], grown: 1, away: 0 };
  for (const cue of [...cues(), ...cues(id)].filter(changes).sort((a, b) => a.time - b.time || a.order - b.order)) {
    const length = changeLength(cue, takes)!;
    const passed = length <= 0 ? 1 : Math.min(1, Math.max(0, (time - cue.time) / length));
    const progress = ease(passed);
    if (cue.action === 'reveal') change.grown = progress;
    else if (versions.includes(cue.args[0]!)) Object.assign(change, { from: change.to, to: cue.args[0], progress, passed, during: [cue.time, cue.time + length] });
  }
  return { ...change, away: awayBy(change, (version) => version !== first) };
}

/** 0..1: how far a change has left where the value started, by which of its Versions are `elsewhere`. */
export function awayBy({ from, to, progress }: Pick<Change, 'from' | 'to' | 'progress'>, elsewhere: (version: string | undefined) => boolean): number {
  const [before, after] = [Number(elsewhere(from)), Number(elsewhere(to))];
  return before + (after - before) * progress;
}

/** A value on its way between its Versions; `mix` gives what lies between two of them. */
export function between<T>(value: Versioned<T>, { from, to, progress }: Change, mix: (from: T, to: T, progress: number) => T): T {
  if (!hasVersions(value)) return value;
  return progress >= 1 ? value[to!]! : mix(value[from!]!, value[to!]!, progress);
}

/** A number on its way between its Versions, and grown from zero. */
export const numberAt = (value: Versioned<number>, change: Change): number => between(value, change, (from, to, progress) => from + (to - from) * progress) * change.grown;

// What `etoki check` says.

/** What is wrong with a value, for the `error` of its schema: a map whose Versions cannot be read, else `otherwise`. */
export function versionedProblem(value: unknown, otherwise: string): string {
  if (!hasVersions(value)) return otherwise;
  for (const [name, one] of Object.entries(value)) {
    const id = Id.safeParse(name);
    if (!id.success) return `Version "${name}": ${id.error.issues[0]!.message}`;
    if (typeof one === 'string') return `Version "${name}" is a text; write it as a number, with what goes around it in "prefix" and "suffix"`;
  }
  return otherwise;
}

/** The names of an instance's Versions, in the order the first of its values writes them, which all values then follow. */
export const versionNames = (values: readonly Versioned<unknown>[]): string[] => Object.keys(values.find(hasVersions) ?? {});

/** What is wrong with the names of the Versions in an instance, by the value it is wrong in: they all have to be the same. */
export function versionNameProblems(values: readonly { id: string; value: Versioned<unknown> }[]): { index: number; problem: string }[] {
  const named = values.map(({ value }) => (hasVersions(value) ? Object.keys(value) : undefined));
  // The names most values have are the ones meant; of two values, those of the first.
  const like = (a: readonly string[], b: readonly string[] | undefined) => b !== undefined && a.length === b.length && a.every((name) => b.includes(name));
  const votes = (names: readonly string[]) => named.filter((other) => like(names, other)).length;
  const meant = named.reduce<string[]>((best, names) => (names !== undefined && (best.length === 0 || votes(names) > votes(best)) ? names : best), []);
  return named.flatMap((names, index) => {
    if (names === undefined) return [];
    if (names.length === 0) return [{ index, problem: 'name at least one Version, such as { before: 2.08, after: 1.32 }' }];
    const { id } = values[index]!;
    const extra = names.filter((name) => !meant.includes(name));
    const lacking = meant.filter((name) => !names.includes(name));
    const typos = lacking.map((name) => closest(name, extra));
    const others = extra.filter((name) => !typos.includes(name));
    return [
      ...lacking.map((name, i) => `"${id}" has no Version "${name}"${typos[i] !== undefined ? `; did you mean that by "${typos[i]}"?` : ', which others have; every value has the same Versions, or none'}`),
      ...others.map((name) => `"${id}" has a Version "${name}" that others lack; every value has the same Versions (here: ${meant.join(', ')})`),
    ].map((problem) => ({ index, problem }));
  });
}

/** What to say of a name that is not among the `versions`. */
export function noSuchVersion(version: string, versions: readonly string[]): string {
  const near = closest(version, versions);
  return `there is no Version "${version}"${near !== undefined ? `; did you mean "${near}"?` : ''} (Versions: ${versions.join(', ')})`;
}

/**
 * What is wrong with a `show` or `reveal`, for `Component.checkCue`. `instead` says what to do
 * where there is nothing to show or to grow, which only the Component knows.
 */
export function changeProblem({ element, action, args }: { element: string | undefined; action: string; args: readonly string[] }, changing: readonly Changing[], instead: { show: string; reveal: string }): string | undefined {
  if (!changes({ action })) return undefined;
  const aimedAt = changing.filter(({ id }) => element === undefined || id === element);
  if (action === 'reveal') {
    if (!aimedAt.some(({ grows }) => grows)) return `${element === undefined ? 'nothing in it can' : `"${element}" cannot`} grow from zero; ${instead.reveal}`;
    return args.length > 1 || args.some((arg) => !isDuration(arg)) ? '"reveal" takes only how long it lasts, e.g. "reveal 1s"' : undefined;
  }
  const versions = aimedAt.find((one) => one.versions.length > 0)?.versions;
  if (versions === undefined) return `${element === undefined ? 'nothing in it has' : `"${element}" has no`} Versions to show; ${instead.show}`;
  const [version, ...rest] = args;
  const such = `e.g. "show ${versions.at(-1)} 1s"`;
  if (version === undefined || isDuration(version)) return `say which Version to show (${versions.join(', ')}), ${such}`;
  if (!versions.includes(version)) return noSuchVersion(version, versions);
  return rest.length > 1 || rest.some((arg) => !isDuration(arg)) ? `write the Version and, if wanted, how long it takes, ${such}` : undefined;
}

const EPSILON = 1e-6;
/** Rounded up, so that adding it is enough. */
const seconds = (length: number) => `${Math.ceil(length * 100 - EPSILON) / 100}s`;
/** A Cue as its author wrote it, but for the name of its target. */
export const writtenCue = ({ key, action, args }: ResolvedCue) => `{${[key, action, ...args].join(' ')}}`;

/**
 * What is wrong with the `show` and `reveal` Cues of an instance together, for `Component.check`:
 * one that has not ended when its Beat settles, one that cuts another short, and a `reveal` of
 * what is already seen. Cues at the instance and at the Element count alike.
 */
export function changeFindings({ beats, at }: { beats: readonly CheckedBeat[]; at(time: number): Pick<DrawContext<never>, 'state'> }, changing: readonly Changing[]): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const moves = (cue: ResolvedCue, { id, versions, grows }: Changing) => (!cue.key.includes('.') || cue.key.endsWith(`.${id}`)) && (cue.action === 'reveal' ? grows : versions.length > 0);
  const endOf = (cue: ResolvedCue) => cue.time + changeLength(cue, changing.find((one) => moves(cue, one))?.takes)!;
  const cues = beats.flatMap((beat) => (beat.targeted ?? []).filter(changes).map((cue) => ({ beat, cue, end: endOf(cue) }))).sort((a, b) => a.cue.time - b.cue.time || a.cue.order - b.cue.order);
  cues.forEach(({ beat, cue, end }, i) => {
    const moved = changing.filter((one) => moves(cue, one));
    if (end > beat.settled + EPSILON) {
      findings.push({ beat: beat.id, problem: `${writtenCue(cue)} is still moving when the Beat settles (${seconds(end - beat.settled)} left); add that much to the Beat's "hold" or make the Cue shorter` });
    }
    // One is enough to say: what holds for one value of an instance mostly holds for all.
    for (const one of moved) {
      const last = cues.slice(0, i).findLast((earlier) => moves(earlier.cue, one));
      if (last === undefined || last.end <= cue.time + EPSILON) continue;
      findings.push({ beat: beat.id, problem: `${writtenCue(cue)} starts before ${writtenCue(last.cue)} has ended (${seconds(last.end - cue.time)} left), and both change "${one.id}"; let that one finish, or make it shorter` });
      break;
    }
    if (cue.action !== 'reveal' || cue.time <= 0) return;
    const { state } = at(cue.time);
    const before = cue.time - EPSILON;
    const seen = state(undefined, before).opacity > 0 ? moved.find(({ id }) => state(id, before).opacity > 0) : undefined;
    if (seen !== undefined) findings.push({ beat: beat.id, problem: `${writtenCue(cue)} comes when "${seen.id}" is already on screen, so it would jump back to nothing; put it on the word where it appears, or leave it out` });
  });
  return findings;
}
