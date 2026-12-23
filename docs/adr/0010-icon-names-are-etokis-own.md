# Icon names are Etoki's own, drawn from Tabler

A Script says `icon: camera`. The name is Etoki's, from a short list by meaning, mapped to the drawings of [Tabler Icons](https://github.com/tabler/tabler-icons) (MIT). Names in the Script format are hard to remove later, and icon sets rename theirs between versions; with a list of our own, only the mapping changes. All of Tabler's outline icons can still be named, as `tabler:<name>`, and a project's `icons/<name>.svg` comes before both.

Tabler was chosen for its size (over 5,000 outlines), its one set of drawing rules (a 24 grid, lines 2 wide, paths only) and its licence. The rules matter more than the drawings: a material redraws an icon from its lines, by pencil, as a cut-out or as a solid object, so every icon has to be made the same way. A project's own icons are held to the same rules, and `etoki check` says which one is broken.

## Consequences

The package carries Tabler's outlines and tags as data, about 1.6 MB, for `etoki icons` and for loading a project. An output holds only the icons its Script uses.
