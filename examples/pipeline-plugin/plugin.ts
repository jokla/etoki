import { definePlugin } from 'etoki';
import { diagram } from './src/diagram.ts';
import { frameLoad } from './src/frame-load.ts';
import { latencyBar } from './src/latency-bar.ts';
import { schedule } from './src/schedule.ts';
import { PipelineModel } from './src/model.ts';

export default definePlugin({
  name: 'pipeline',
  models: { pipeline: { schema: PipelineModel } },
  components: [diagram, latencyBar, schedule, frameLoad],
});
