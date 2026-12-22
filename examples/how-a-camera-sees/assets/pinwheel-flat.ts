/**
 * Only the pinwheel's wheel, lying flat (facing up), for the video of it: the camera
 * looks straight down and orbits, so the wheel turns in the picture. How it is made: ../footage/scripts/pinwheel.yaml.
 */
import { defineParts } from 'etoki-3d';
import { wheel } from './pinwheel.ts';

export default defineParts(() => wheel('wheel', 55));
