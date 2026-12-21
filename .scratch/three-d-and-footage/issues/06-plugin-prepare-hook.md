# 06: A prepare hook for Plugins

**What to build:** A Plugin's manifest may name a prepare module that runs in Node, gets a Model and the project folder, may ask for a page in the pinned browser, and returns files plus plain data. Results are cached in `.etoki/`. `render`, `check`, `snapshot` and `preview` prepare first and report it. Files reach the Plugin's Components in the render page and the Presentation. Proved with a small fixture Plugin that turns a text file into an image.

**Blocked by:** 01

**Status:** resolved

- [x] The prepare module and its dependencies are not in the page bundle
- [x] A second run prepares nothing; changing the source file, the Model or the Plugin's version prepares again
- [x] An error in the hook becomes a check error naming the Model
- [x] Plugins without the hook work as before

## Comments

**21 December 2026.** Done.

- `etoki.prepare` in a Plugin's manifest names the module. It is one function for all the Plugin's Model types; it gets `type`, `model`, `project`, `source(path)` and `openPage()`, and returns `{ data, files }`. Components receive `data` **as their Model**, so elements, checks, pictures and drawing all see it without a new parameter.
- Also added, because Plugins had no way to draw a picture: `etoki.painters` names a module, run only in the page, with a painter per Component. It is minified, and carried only when the stage shows one of the Plugin's pictures. Issue 07 puts three.js there.
- `source(path)` is how the cache knows what a Model depends on. A hook that reads a file without it is not prepared again when that file changes. Issue 19 has to call it for every file a code Part imports.
- The cache key also covers the prepare code and the versions of the packages it imports directly, not only the Plugin's version. Entries unused for a day are deleted when their Model is next loaded.
- Packages are imported from where they are installed. One that is imported with `import()` and is missing fails only when used, which is what the optional CAD libraries need (17, 19).
- When a Model fails, `check` no longer adds errors about its instance and Cues that only follow from it.
- Not there yet: warnings or figures from the hook, which issue 18 needs for its report on Shells.
