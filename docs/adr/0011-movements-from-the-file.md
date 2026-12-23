# An Assembly's Movements come from its file

Cues could only slide Parts apart. Hinges, wheels and gears also turn, and some things change size. That motion is not described in the Script: glTF, which every Assembly passes through ([ADR 0007](0007-threejs-occt-wasm-replicad.md)), already carries named animations, so the 3D Plugin keeps them as **Movements** and one Cue plays them: `{device play open}`, with `back` and a duration if wanted.

The Script gains one action, a word it already has for Footage, and no numbers for angles or sizes. This is hard to take back once Scripts use it.

## Considered Options

- **`turn` and `size` Cues for single Parts:** a real mechanism would need dozens, and would still not move along the right path.
- **Named poses in the Model:** they say where Parts end up, but the way between two poses is what matters.
- **Movement written as code:** code from a project would then run in every output ([ADR 0004](0004-plugins-outside-core.md)).

## Consequences

Preparing turns each animation into plain data: where each whole Part is, how it is turned and how large, over time, in Assembly units and from its place in the closed Assembly. The nodes of the file are gone by then, so a Movement can only move whole Parts. Skinned meshes, morph targets and skewed Parts are not supported.

One thing moves a Part at a time. A Movement starts where the file puts the Parts, or goes back from its own end, and nothing else moves them in between; `etoki check` reports what breaks this. Movements therefore never have to be blended with each other or with `explode`.

Many files hold animations that nobody meant for Etoki. One that cannot be played is an error only for the Cue that plays it, so such files can still be shown.

Only GLB files have Movements. STEP files and Parts as code have none.
