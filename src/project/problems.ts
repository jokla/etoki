/**
 * Problems found while loading a project, each prefixed with where it is
 * (file and field) and worded so a person or the Director can fix it directly.
 */
export class ProjectError extends Error {
  readonly problems: string[];
  /** Files that were read or looked for in vain beside the project's own (absolute): a change to one may solve a problem. */
  readonly files: readonly string[];
  constructor(problems: string[], files: readonly string[] = []) {
    super(`The project has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ProjectError';
    this.problems = problems;
    this.files = files;
  }
}
