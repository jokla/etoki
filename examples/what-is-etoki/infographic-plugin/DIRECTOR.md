# Infographic

Illustrated scenes: icons placed by hand and joined by curved arrows. Use it when a plain `graph` looks too bare and the subject has things a viewer recognises.

## Component `infographic/scene`

- `items`: each has `id`, `icon`, and its centre `x`, `y` as fractions of the area. Optional: `size` (pixels, default 220), `tone` (`blue`, `coral`, `violet`, `teal`, `amber`, `grey`), `tile: true` (a coloured tile behind a simple icon), `crossed: true`, `label`, `note`, `labelSize`. Items are drawn in order, so list a `laptop` before what goes on its screen.
- `links`: `from` and `to`, optional `id` (default `from-to`), `bend` (-1 to 1) and `label` (a bubble on the arrow).
- `title`: a heading, shown by `{<instance>.title appear}`.
- Items take `appear`, `hide`, `highlight`, `dim`, `pulse`, `focus` and `play`; links take `flow` instead of `play`.
- `{<item> play 2s}` moves an icon: `script` writes its lines, `edit` changes one line, `gears` turn, `voice` moves its sound wave, `video` runs its progress bar, `workflow` sends its steps down, `code` opens its brackets, `folder` takes a Script in, `plugin` drops into place, `process` goes round, `machine` lifts, `idea` shines. Others stand still.
- Give one colour one meaning through the whole Script (here blue is the Script, coral the video). In a project with a Style, `blue`, `teal`, `amber`, `coral` and `violet` are its tones 1 to 5.
- Nothing is laid out for you: look at every Snapshot for overlaps. Labels need about 80 pixels under an icon.

Icons: `pipeline`, `workflow`, `code`, `document`, `script`, `edit`, `blank`, `robot`, `person`, `gears`, `video`, `voice`, `laptop`, `docs`, `slides`, `presenter`, `picture`, `scissors`, `recorder`, `pencil`, `process`, `machine`, `idea`, `film`, `folder`, `plugin`.
