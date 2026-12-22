import { closest } from 'etoki';
import type { AssemblyFile } from '../model.ts';

/** Throws an AggregateError with every view that looks at a Part that is not there. */
export function checkLooks(views: AssemblyFile['views'], parts: readonly string[]): void {
  const problems = Object.entries(views).flatMap(([name, { look = [] }]) =>
    [look].flat().filter((part) => !parts.includes(part)).map((look) => {
      const near = closest(look, parts);
      return new Error(`views.${name}.look: no Part "${look}"${near !== undefined ? `; did you mean "${near}"?` : ` (Parts: ${parts.join(', ')})`}`);
    }),
  );
  if (problems.length > 0) throw new AggregateError(problems);
}
