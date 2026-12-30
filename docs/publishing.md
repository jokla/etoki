# Publishing Etoki

Two steps that do not depend on each other: the repo becomes public, and the packages go to npm. Neither is done yet.

## Making the repo public

A public repo shows every commit with its author's email address, and every issue and pull request. This is hard to take back: GitHub keeps the commits of a pull request even after the history is rewritten.

1. **Permission.** Written, from the employer, if anything in Etoki was built for work ([PLAN.md](../PLAN.md)). This is the author's to confirm.
2. **Make it public,** in the repo's settings, under "Danger Zone".
3. **Protect `master`:** changes only by a squashed pull request that has passed CI, and no force pushes. GitHub refuses this for a private repo without a paid plan. No approval is required, as the author cannot approve their own pull request.

   ```bash
   gh api --method POST repos/jokla/etoki/rulesets --input .github/master-ruleset.json
   ```

4. **Run the workflows once** by hand, and fix what GitHub's machines show. They have only run on the author's computer, or, for iPhone, iPad, Android and Mac, not at all:

   ```bash
   gh workflow run ci.yml
   ```

   ```bash
   gh workflow run devices.yml
   ```

## Publishing on npm

`"private": true` in all three `package.json` files makes `npm publish` refuse. When the day comes:

1. **Names.** `etoki` and `etoki-plugin-3d` were free on npm on 22 December 2026. Check again, and check `etoki-plugin-flow`.
2. **Versions.** Give all three packages the same one, above 0.0.0. `init` asks for exactly these.
3. **Remove `"private": true`** from `package.json`, `plugins/3d/package.json` and `plugins/flow/package.json`, and add `repository`. This also makes `init` install from npm when `--packages` is not given.
4. **Test:** `npm run verify`, and `npm run test:install` with its four parts. Try macOS and Windows, or keep the README's word that they are not tested.
5. **Publish** from `out/packages/`, the Plugins first: `npm publish <file>`. A package's first version has to be published by hand; after that, npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) can do it from GitHub Actions without a token.
6. **README:** the first command becomes `npx etoki init my-video`. Drop `--packages`, `vendor/` and the note about npm, there and in the Director's skill.
