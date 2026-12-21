# 08: Parts and their states

**What to build:** The Model's `parts` map: `from` patterns, labels, grouping of what nobody claims. Parts are Elements with `appear`, `hide`, `highlight`, `dim`, `colour` and `xray`. `keep: none` leaves a Part out.

**Blocked by:** 07

**Status:** resolved

- [x] Seam A: patterns group shapes as written; a shape claimed twice and a pattern that matches nothing are errors
- [x] Seam A: each Part's state at any time follows its Cues
- [x] Seam B: each action shows in the pixels
- [x] A Part with `keep: none` is absent from the prepared file, name included

## Comments

**21 December 2026.** Done.

- **Patterns** match names at any depth, and what lies under a name goes with it. `*` stays within one name; `/` joins a name to the one directly around it. The file's root that holds everything is not part of any path.
- **Ids.** Unclaimed groups get an id made from their name, because Cues can only write lowercase ids: `Body_0437` is `body-0437`, a repeated one gets `-2`. The name in the file is kept as the `label`.
- **`keep`** also works for the whole Assembly, where `none` leaves out all that does not say `all`. `shell` is an error that says so until issue 18.
- **Names.** Material and texture names, and notes in the file, are removed from the prepared GLB too: they could name a Part that was left out.
- **`colour`** takes names, never numbers: `own`, the theme's `accent`, `warning`, `ink` and `surface`, and twelve plain colours. **`xray`** takes `off`. `{device dim}` ends highlights and dims but not these two.
- **Dim** makes a Part fade to 30%, as everywhere else in Etoki. A fading Part shows what is behind it but not its own insides; xray shows those.
- With elements, `{device dim}` no longer fades the whole Assembly. That is how the spec has it.
- The colours, the highlight and the xray look are first choices. Issue 11 is a good moment to judge them next to real materials.
- **In the core:** a prepare function may throw an `AggregateError` to report several problems, and Plugins can import `closest` for "did you mean".
