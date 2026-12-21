/** What a Script may not do to a Shell, which cannot be opened or seen into. */
import { longestAxis, union } from './box.ts';
import type { PreparedAssembly } from './model.ts';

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
