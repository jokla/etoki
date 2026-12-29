# One Cue clears the stage, and a diagram moves between Versions

Changing the picture took a `hide` for every instance, and a structure that changes had to be drawn as two diagrams, one replaced by the other. The eye had to find its way again each time. Scripts will depend on how both are written, so it is hard to take back.

## Decisions

- **A crossfade is a Cue.** `{all hide}` takes away everything on the stage except what appears on the same word, so `{all hide} {after appear}` is a crossfade, between two Chapters as well as within one. It takes a duration as every Cue does, 0.4 s by default, and `0s` is a cut. `all` already means the whole stage, for the camera.
- **What a crossfade brings in comes whole.** In a Style, things that appear arrive piece by piece. By then the old picture would be gone and the frame nearly empty, so here they only fade in.
- **A diagram has Versions.** A `graph` lists them, `versions: [before, after]`, and a node or connection says with `in` which ones it belongs to, or nothing if it is always there. A label, note, icon, tone or lane may be a map with one value for each Version, as in [ADR 0015](0015-charts-counters-and-versions.md). `{tree show after 1.2s}` goes there: what leaves fades out, what stays glides to its new place, and what is new fades in.
- **The diagram is in one Version as a whole.** `show` works on the instance, not on a node: half a structure means nothing.
- **Each Version has its own layout, all at one scale.** What is left closes up and is centred again, while text keeps its size.
- **No trace.** The old positions, drawn faintly, would lie under the new ones. The Snapshot of the Beat before shows the first Version.

## Considered Options

- **A transition on the Chapter or the Beat:** the stage belongs to the whole Script, so the engine cannot know which instances a Chapter wants gone. It would also be the only change of picture that does not happen on a word.
- **A Style that decides it:** a Style says how things look, not when they change, and one Script needs both cuts and fades.
- **A whole graph for each Version:** what stays would be written twice, and a misspelt id would silently become one node that leaves and another that comes.
- **One layout that holds all Versions:** nothing moves, but a pruned tree keeps the holes, which hides that it is now simple.
- **Two Models, compared by the engine:** a later step for data from real files. It can produce these Versions.

## Consequences

The Versions of a diagram are listed, unlike those of a value, because a node that is in only one of them cannot show which others exist or which comes first.

A Chapter's clip begins with the fade from the Chapter before it, as clips always began with what was on the stage.
