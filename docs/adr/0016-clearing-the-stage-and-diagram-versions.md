# One Cue clears the stage, and a diagram moves between Versions

Changing the picture took a `hide` for every instance, and a structure that changes had to be drawn as two diagrams, one replaced by the other. The eye had to find its way again each time. Scripts will depend on how both are written, so it is hard to take back.

## Decisions

- **Clearing the stage is a Cue.** `{all hide}` takes away everything on the stage except what appears on the same word, so `{all hide} {after appear}` puts one picture in the place of another, between two Chapters as well as within one. It takes a duration as every Cue does, and `0s` is a cut. `all` already means the whole stage, for the camera.
- **The old picture goes first, then the new one builds itself up.** It goes in 0.25 s, or as long as the Cue says. What appears on that word waits until the old one is gone, together with every other Cue at it, and then arrives as it always does in its Style. What was already on the stage and appears on that word stays as it is. With a cut, what comes is whole at once.
- **A diagram has Versions.** A `graph` lists them, `versions: [before, after]`, and a node or connection says with `in` which ones it belongs to, or nothing if it is always there. A label, note, icon, tone or lane may be a map with one value for each Version, as in [ADR 0015](0015-charts-counters-and-versions.md). `{tree show after}` goes there.
- **It goes in three steps that overlap a little:** what leaves fades out, then what stays glides to its new place, then what is new fades in. Each step starts just before the last one ends, so nothing waits, and old and new are never seen over each other. The less what stays has to move, the sooner what is new comes; a step with nothing to do gives its time to the others. It takes 1.8 s, longer than the 1.2 s of a `show` elsewhere, because it is three steps and not one.
- **The diagram is in one Version as a whole.** `show` works on the instance, not on a node: half a structure means nothing.
- **Each Version has its own layout, all at one scale.** What is left closes up and is centred again, while text keeps its size.
- **No trace.** The old positions, drawn faintly, would lie under the new ones. The Snapshot of the Beat before shows the first Version.

## Considered Options

- **A transition on the Chapter or the Beat:** the stage belongs to the whole Script, so the engine cannot know which instances a Chapter wants gone. It would also be the only change of picture that does not happen on a word.
- **A Style that decides it:** a Style says how things look, not when they change, and one Script needs both cuts and fades.
- **A crossfade, both pictures at once:** built first, and dropped after comparing it at 0.2 to 0.8 s with a cut and with this. Where two pictures have nothing in common, their lines and words lie through each other for a moment, and it looks as if the video stuttered. Google's Material guidelines have the same rule for contents that are not related: out first, then in ("fade through").
- **A whole graph for each Version:** what stays would be written twice, and a misspelt id would silently become one node that leaves and another that comes.
- **One layout that holds all Versions:** nothing moves, but a pruned tree keeps the holes, which hides that it is now simple.
- **All of a diagram's change at once:** built first. Old and new, with their labels, lay over each other halfway and could not be read. What stays then has to be found among both.
- **Three separate steps:** this is the order that research on changing network diagrams uses ([GraphDiaries](https://ieeexplore.ieee.org/document/6658746), [staged animation of networks](https://arxiv.org/pdf/2009.02005)), and it is kept here. But strictly one after the other it stops between the steps, and where little moves it seems to wait. [Heer and Robertson](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf) found that people prefer simple steps to everything at once, and that too many steps make them err more. The small overlap is our own; the author chose it after seeing all of these on three diagrams.
- **Two Models, compared by the engine:** a later step for data from real files. It can produce these Versions.

## Consequences

The Versions of a diagram are listed, unlike those of a value, because a node that is in only one of them cannot show which others exist or which comes first.

The frame is empty for a moment between two pictures. That moment is short and falls on the word that brings the new one.

A Chapter's clip begins with the last picture of the Chapter before it going away, as clips always began with what was on the stage.
