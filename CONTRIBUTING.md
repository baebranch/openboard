# Contributing to OpenBoard

Thanks for your interest in OpenBoard. Bug reports, ideas and pull requests are all welcome.

## Getting started

Requires Node.js 22 and npm.

```
npm ci
npm run build          # builds dist/
npm run watch          # rebuilds on change
```

Press `F5` in VS Code to launch an Extension Development Host (see `.vscode/launch.json`).

### Website and web demo

The GitHub Pages site (landing page plus a live demo of the editor) lives in `site/` (static HTML and CSS) and `src/web/` (the demo: an in-page host for the shared editor UI and tool registry, plus the WebMCP adapter).

```
npm run build:site     # builds dist-site/ (add :prod for a minified build)
npm run serve:site     # serves it at http://localhost:5173/openboard/
```

Or run the **Demo Site (Chrome)** / **Demo Site (Edge)** launch configuration, which builds, serves and opens the demo with breakpoints in the TypeScript sources. Code shared by VS Code and the web stays platform-neutral: hosts pass in their services (rasterizing, files, font decompression, the QuickJS wasm loader), and `test/web/bundle.test.ts` fails if the demo bundle pulls in Node built-ins. The `Site` workflow deploys `main` to Pages (set **Settings > Pages > Source** to **GitHub Actions** once).

The site uses the brand red of the store icon (`#c01f2e`; `site/assets/logo.svg` is the same mark as `media/icon.png`) and the extension's corner radii (6px for surfaces, 4px for controls). The product shots in `site/assets/shot-*.png` (light and dark) are screenshots of the built demo at 1440x900 and 1.5x scale, with the demo bar hidden, and `site/assets/tour-light.gif` and `tour-dark.gif` are the use-case tour on the site and in the README. `node scripts/capture-site-assets.mjs` retakes the mobile, flyer and presentation shots and rebuilds both GIFs: it builds and serves the site, drives a local Chrome or Edge over the DevTools protocol, and needs Python with Pillow for the GIFs (it still writes the frames to `temp/tour-frames` without it). Use `--scene dashboard,flow` to also replace the dashboard and flowchart shots; the other options are described at the top of the script. The scenes are the demo's **Samples** menu (`src/web/samples.ts`), so a change to a sample shows in the next capture. Retake them when the editor UI or a sample changes noticeably.

## Before you open a pull request

```
npm run typecheck
npm run lint
npm test
npm run check:manifest
```

- `npm run check:manifest` verifies that the generated parts of `package.json` (the language model tools) are in sync. If it fails, run `npm run gen:manifest` and commit the result.
- `npm run test:integration` runs the suite inside a real VS Code. It downloads VS Code on first run.
- Add or update tests for behavior changes, and add an entry under **Unreleased** in `CHANGELOG.md`.
- Keep pull requests focused. Describe what changed and why.

## Reporting bugs

Open an issue with the OpenBoard and VS Code versions, your OS, steps to reproduce, and a minimal `.openboard` file if the problem is file-specific. For security problems, see [SECURITY.md](SECURITY.md) instead.

## Releasing (maintainers)

1. Move the **Unreleased** entries in `CHANGELOG.md` under a new version heading with the date, and update the compare links at the bottom.
2. Bump `version` in `package.json` (`npm version <patch|minor|major> --no-git-tag-version`).
3. Commit and push to `main`. Do not create the tag yourself: the workflow releases only versions that have no `vX.Y.Z` tag yet, and creates the tag when it succeeds.
4. The **Release** workflow verifies and packages one `.vsix`, publishes that exact file to the Visual Studio Marketplace and Open VSX (the SHA-256 is checked before each upload), then creates the `vX.Y.Z` tag and the GitHub release with the `.vsix`, its checksum and notes taken from the changelog. The `VSCE_PAT` and `OVSX_PAT` repository secrets are required. If a job fails, use **Re-run failed jobs**: a store that already has the version is skipped and the release assets are replaced with the same files.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
