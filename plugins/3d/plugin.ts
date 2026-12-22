import { definePlugin } from 'etoki';
import { ACTIONS, assembly } from './src/component.ts';
import { AssemblyModel } from './src/model.ts';

export default definePlugin({
  name: '3d',
  models: { assembly: { schema: AssemblyModel } },
  components: [assembly],
  actions: ACTIONS,
});
