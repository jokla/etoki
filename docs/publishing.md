# Publishing Etoki

Not done yet: the repo is private, and `"private": true` in all three `package.json` files makes `npm publish` refuse. When the day comes:

1. **Permission.** Written, from the employer, if anything in Etoki was built for work ([PLAN.md](../PLAN.md)). Look through the history too, not only the files: a public repo shows every commit and its author's email address.
2. **Names.** `etoki` and `etoki-plugin-3d` were free on npm on 22 December 2026. Check again, and check `etoki-plugin-flow`.
3. **Versions.** Give all three packages the same one, above 0.0.0. `init` asks for exactly these.
4. **Remove `"private": true`** from `package.json`, `plugins/3d/package.json` and `plugins/flow/package.json`, and add `repository`. This also makes `init` install from npm when `--packages` is not given.
5. **Test:** `npm run verify`, and `npm run test:install` with its four parts. Try macOS and Windows, or keep the README's word that they are not tested.
6. **Publish** from `out/packages/`, the Plugins first: `npm publish <file>`. A package's first version has to be published by hand; after that, npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) can do it from GitHub Actions without a token.
7. **README:** the first command becomes `npx etoki init my-video`. Drop `--packages`, `vendor/` and the note about npm, there and in the Director's skill.
8. Make the repo public.
