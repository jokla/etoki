/**
 * Problems found while loading a project, each prefixed with where it is
 * (file and field) and worded so a person or the Director can fix it directly.
 */
export class ProjectError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`The project has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ProjectError';
    this.problems = problems;
  }
}
