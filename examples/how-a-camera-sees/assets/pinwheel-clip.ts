/**
 * Only the pinwheel's wheel, lying flat (facing up), for the clip of it spinning: the camera
 * looks straight down and orbits, so the wheel turns in the picture. How it is made: ../clip/scripts/pinwheel.yaml.
 */
import { defineParts } from 'etoki-3d';
import { wheel } from './pinwheel.ts';

export default defineParts(() => wheel('wheel', 55));
