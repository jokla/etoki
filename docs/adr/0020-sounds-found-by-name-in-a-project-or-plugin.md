# Sounds are found by name, in a project's folder or a Plugin's

Nine Sound effects cannot serve everyone, and a company wants its own sound in every video. Etoki cannot ship them all: each needs a licence that lets anybody pass it on, which most well-known ones do not have. So the core stays small, and projects and Plugins bring their own. How a Script names them is hard to take back once Scripts exist.

## Decisions

- **A file in a folder is enough.** `sounds/<name>.wav` in a project is `{sound <name>}`, as `icons/<name>.svg` is an icon. In a Plugin the folders are `sounds/` and `music/`, and the name begins with the Plugin's: `{sound acme/chime}`, `score: acme/morning`. Nothing has to be listed anywhere.
- **A Script says what a sound means, `etoki.yaml` says how that sounds here.** `effects.replace: { success: acme/chime }` changes every Script of a project at once. A Plugin replaces nothing by itself: what is heard changes only in a file that the project's author wrote.
- **A project's file with the name of one of Etoki's takes its place,** as with icons.
- **Etoki sets how loud a sound of others is and when it begins, never what it is.** It is brought to the loudness of Etoki's own, and silence at its start is left out, for a sound begins together with its picture. It is not moved to the Bed's key, not varied and not filtered: a brand's sound is always the same.
- **WAV only,** as for finished music. Node decodes nothing else, and one command converts a file.

## Considered Options

- **Sounds in `definePlugin({ sounds })`:** a Plugin's code runs in the browser too and cannot read files, so they would have to be inside the code.
- **A Plugin that replaces Etoki's sounds as soon as it is listed:** one line less, but two such Plugins would fight, and nobody could see from the project why it sounds different.
- **A path in the Cue, `{sound assets/bell.wav}`:** every Script would name files, and a sound could not be exchanged in one place.

## Consequences

The name of a Cue action cannot be the name of a project's sound, for `{sound pulse}` may already mean an element called `sound`. Whoever adds a sound needs the right to pass it on, because it is inside every video and Presentation: Etoki cannot check that, and says so in the docs.
