import { definePlugin } from 'etoki';
import { title } from './title.ts';

// The jingle in `sounds/` Etoki finds by itself. The logo and its movement are ../sensui.yaml.
export default definePlugin({ name: 'intro', components: [title] });
