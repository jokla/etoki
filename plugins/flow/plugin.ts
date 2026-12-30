import { definePlugin } from 'etoki';
import { line } from './src/line.ts';
import { FlowModel } from './src/model.ts';

export default definePlugin({
  name: 'flow',
  models: { flow: { schema: FlowModel } },
  components: [line],
});
