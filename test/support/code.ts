/** Parts written as code, for the tests. */

/** Two blocks side by side, 20 × 10 × 10 mm, and a post on top of the second. */
export const TOWER = `
import { makeBox } from 'replicad';
import { defineParts } from 'etoki-3d';

export default defineParts(() => [
  { name: 'base', colour: '#c00000', shape: makeBox([0, 0, 0], [20, 10, 10]) },
  { name: 'tower/post', colour: '#00a000', shape: makeBox([20, 0, 0], [30, 10, 40]) },
]);
`;
