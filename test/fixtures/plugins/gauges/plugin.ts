import { definePlugin } from 'etoki';
import { meter, MeterModel } from './src/meter.ts';

export default definePlugin({
  name: 'gauges',
  models: { meter: { schema: MeterModel } },
  components: [meter],
  actions: ['fill'],
});
