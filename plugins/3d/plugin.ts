import { definePlugin } from 'etoki';
import { assembly } from './src/component.ts';
import { AssemblyModel } from './src/model.ts';

export default definePlugin({
  name: '3d',
  models: { assembly: { schema: AssemblyModel } },
  components: [assembly],
});
