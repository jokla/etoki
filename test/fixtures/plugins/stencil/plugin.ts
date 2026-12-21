import { definePlugin } from 'etoki';
import { sheet, SheetModel } from './src/sheet.ts';

export default definePlugin({
  name: 'stencil',
  models: { sheet: { schema: SheetModel } },
  components: [sheet],
});
