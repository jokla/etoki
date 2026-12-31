# Fun sounds

Sound effects for a light explainer: a talk with friends, a team's celebration, a lesson with a joke in it. The author put this Plugin in the project, so they like such sounds; still, a joke works once. Leave them out where the subject is serious.

| Name | Lasts | For |
| --- | --- | --- |
| `{sound fun/applause}` | 5 s | something was achieved |
| `{sound fun/applause-long}` | 10 s | the end of the explainer |
| `{sound fun/cheer}` | 6 s | a big success |
| `{sound fun/wow}` | 0.7 s | one surprising number or picture |
| `{sound fun/oooh}` | 3 s | a crowd is impressed |
| `{sound fun/drum-roll}` | 5.5 s | before something is revealed: the roll lasts 2.6 s and ends on a cymbal, so show it 2.65 s after this Cue |
| `{sound fun/joke-drum}` | 3 s | right after a joke |
| `{sound fun/boing}` | 2 s | something bounces, or goes wrong in a funny way |
| `{sound fun/sad-horn}` | 5 s | a failure that nobody minds |

A length makes one shorter: `{sound fun/applause 3s}`. The long ones go on under the voice; where they should be heard by themselves, put the Cue after the last word of a Beat and give the Beat a `hold`.
