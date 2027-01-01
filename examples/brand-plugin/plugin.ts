import { definePlugin } from 'etoki';
import { logo } from './logo.ts';

// The Sound effects in `sounds/` and the Score in `music/` Etoki finds by itself.
export default definePlugin({ name: 'acme', components: [logo] });
