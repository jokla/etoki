# 06: A prepare hook for Plugins

**What to build:** A Plugin's manifest may name a prepare module that runs in Node, gets a Model and the project folder, may ask for a page in the pinned browser, and returns files plus plain data. Results are cached in `.etoki/`. `render`, `check`, `snapshot` and `preview` prepare first and report it. Files reach the Plugin's Components in the render page and the Presentation. Proved with a small fixture Plugin that turns a text file into an image.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The prepare module and its dependencies are not in the page bundle
- [ ] A second run prepares nothing; changing the source file, the Model or the Plugin's version prepares again
- [ ] An error in the hook becomes a check error naming the Model
- [ ] Plugins without the hook work as before
