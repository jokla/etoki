/** What a Script may not do to a Shell, which cannot be opened or seen into. */
import type { CheckedBeat, CheckFinding, DrawContext, ResolvedCue } from 'etoki';
import { holds, longestAxis, moved, overlap, union } from './box.ts';
import type { PreparedAssembly, PreparedPart } from './model.ts';
import { assemblyAt } from './state.ts';
import { VIEW_ACTIONS } from './views.ts';

/** What is wrong with a Cue that would open a Shell or see into it, if anything. */
export function checkShellCue(assembly: PreparedAssembly, part: string | undefined, action: string): string | undefined {
  const shell = assembly.parts.find(({ name, shell }) => name === part && shell === true);
  if (shell === undefined) return undefined;
  if ((action === 'explode' || action === 'assemble') && shell.open === null) {
    const axis = longestAxis(union(assembly.parts.map(({ box }) => box))) === 1 ? 'x' : 'y';
    return `"${shell.name}" is a Shell (keep: shell), which stays whole and in place; to open it, give it "keep: all" in the Model, or "explode: { axis: ${axis} }" to move it as one piece`;
  }
  if (action === 'xray') return `"${shell.name}" is a Shell (keep: shell), whose insides are gone, so there is nothing to see through it; give it "keep: all" in the Model`;
  return undefined;
}

/** A Part this heavy, and at least this share of the Assembly, gets a suggestion to keep only its Shell if it is never opened. */
const HEAVY = { triangles: 1000, share: 0.1 };

/** The words of a Cue as the Script writes them. */
const written = (target: string, { action, args }: ResolvedCue) => `{${[target, action, ...args].join(' ')}}`;

/**
 * What the Script does wrong with Shells, Beat by Beat at their settled frames: a Cue aimed at a
 * Part that a Shell hides, and a camera inside a Shell. And suggestions: `keep: none` for a Part
 * inside a Shell that is never shown, `keep: shell` for a heavy Part that is never seen into.
 */
export function checkShells(assembly: PreparedAssembly, beats: readonly CheckedBeat[], at: (time: number) => DrawContext<unknown>): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const shells = assembly.parts.filter(({ shell }) => shell === true);
  const shown = new Set<string>();
  const seenInto = new Set<string>();
  let before = -Infinity;
  for (const beat of beats) {
    const context = at(beat.settled);
    const state = assemblyAt(context);
    const boxOf = ({ name, box }: PreparedPart) => moved(box, state.parts[name]!.position);
    const seen = (name: string) => state.parts[name]!.look.opacity > 0;
    const shellNamed = (name: string) => assembly.parts.find((part) => part.name === name)!;
    /** The Shell that hides a Part now, if one does. */
    const hiding = (part: PreparedPart) => (part.inside !== undefined && seen(part.inside) && overlap(boxOf(shellNamed(part.inside)), boxOf(part)) ? part.inside : undefined);
    const inBeat = (part?: string) => context.cues(part).filter((cue) => cue.time > before);

    const camera = state.camera.position;
    for (const part of assembly.parts) if (holds(boxOf(part), camera)) seenInto.add(part.name);
    const around = shells.find((shell) => seen(shell.name) && holds(boxOf(shell), camera));
    const views = [undefined, ...assembly.parts.map(({ name }) => name)].flatMap((part) => inBeat(part).filter((cue) => VIEW_ACTIONS.includes(cue.action)).map((cue) => ({ part, cue })));
    const view = views.sort((a, b) => a.cue.time - b.cue.time).at(-1);
    if (around !== undefined && view !== undefined) {
      const subject = view.part ?? 'the Assembly';
      findings.push({ beat: beat.id, problem: `${written(view.part ?? context.id, view.cue)} puts the camera inside the Shell "${around.name}"; give "${around.name}" "keep: all" in the Model, or show ${view.part === undefined ? subject : `"${subject}"`} from outside` });
    }

    for (const part of assembly.parts) {
      if (part.inside !== undefined && seen(part.name) && hiding(part) === undefined) shown.add(part.name);
      for (const cue of inBeat(part.name)) {
        if (cue.action === 'xray') seenInto.add(part.name);
        const shell = hiding(part);
        if (shell === undefined || ['explode', 'assemble', 'hide'].includes(cue.action) || (cue === view?.cue && around !== undefined)) continue;
        findings.push({ beat: beat.id, problem: `${written(part.name, cue)} is aimed at "${part.name}", which is inside the Shell "${shell}", so nobody can see it; give "${shell}" "keep: all" in the Model and open it, or take "${part.name}" out first (e.g. {${part.name} explode})` });
      }
    }
    before = beat.settled;
  }

  for (const part of assembly.parts) {
    if (part.inside !== undefined && !shown.has(part.name)) findings.push({ advice: `"${part.name}" is inside the Shell "${part.inside}" and no Beat shows it; "keep: none" would leave it out` });
  }
  const all = assembly.parts.reduce((sum, { triangles }) => sum + triangles, 0);
  for (const { name, shell, triangles } of assembly.parts) {
    if (shell === true || triangles < HEAVY.triangles || triangles < HEAVY.share * all || seenInto.has(name)) continue;
    findings.push({ advice: `"${name}" has ${triangles} triangles and is never opened or seen into; "keep: shell" would keep only what can be seen of it` });
  }
  return findings;
}
