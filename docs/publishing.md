# Publishing Etoki

The repo has been public since 30 December 2026. The packages are not on npm yet.

`master` changes only by a squashed pull request that has passed CI. The rule is kept in `.github/master-ruleset.json`; what is in force is in the repo's settings, under "Rules". No approval is required, as the author cannot approve their own pull request.

## Publishing on npm

`"private": true` in all three `package.json` files makes `npm publish` refuse. When the day comes:

1. **Names.** `etoki` and `etoki-plugin-3d` were free on npm on 22 December 2026. Check again, and check `etoki-plugin-flow` and `etoki-plugin-fun`.
2. **Versions.** Give all three packages the same one, above 0.0.0. `init` asks for exactly these.
3. **Remove `"private": true`** from `package.json`, `plugins/3d/package.json`, `plugins/flow/package.json` and `plugins/fun/package.json`, and add `repository`. This also makes `init` install from npm when `--packages` is not given.
4. **Test:** `npm run verify`, and `npm run test:install` with its five parts. Try macOS and Windows, or keep the README's word that they are not tested.
5. **Publish** from `out/packages/`, the Plugins first: `npm publish <file>`. A package's first version has to be published by hand; after that, npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) can do it from GitHub Actions without a token.
6. **README:** the first command becomes `npx etoki init my-video`. Drop `--packages`, `vendor/` and the note about npm, there and in the Director's skill.
