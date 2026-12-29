# Contributing to pre(f)light

Thanks for helping. Bug reports, ideas, testing on other platforms and pull requests are all welcome.

## Reporting a problem or an idea

Open an issue. For a bug, say what you did, what you expected and what happened, plus your OS, browser and GPU. Rendering problems are much easier to follow with a screenshot. For a security problem, don't open a public issue: see [SECURITY.md](SECURITY.md).

Results from **Windows and Linux** are especially useful, since only macOS has been tested so far: whether the converter builds, whether the app runs, and what you had to change.

## Setting up

Follow [Running pre(f)light from source](docs/development.md). You can work on most of the client and server without the SketchUp SDK; you only need it to import venues or to work on `converter/`.

[docs/architecture.md](docs/architecture.md) shows how the client and server are put together and which way dependencies should point. Read it before a change that moves code between layers, and update it when your change moves a boundary.

## Before you open a pull request

Run the checks that CI runs (formatting, lint, unused code, types, tests and the client build):

```
npm run check
```

`npm run format` fixes the formatting, and `npx eslint . --fix` fixes the lint findings that have an automatic fix. For a change to the client, also run the browser tests, `npm run test:e2e` (the first time, `npx playwright install chromium` downloads the browser). Then try the change in the running app (`npm run dev`), especially anything that renders.

What the checks enforce, and what a review looks at beyond them, is in [docs/engineering.md](docs/engineering.md).

- Keep a pull request to one change, and say in its description what it does and how you checked it. A screenshot helps for anything visible.
- Write code that reads like the code around it: the same naming, structure and amount of comments. Comments explain why something is done, not what the next line does.
- Add or update tests next to the code (`*.test.ts` in `server/src/`, `client/src/` or `shared/src/`) when you change logic, and in `server/src/index.test.ts` when you change what a route accepts. Test data must be made up.
- Update [docs/guide.md](docs/guide.md) (and `docs/roadmap.md`) when you change what the app can do, and [docs/development.md](docs/development.md) when you change how it's set up. The README stays short: change it only when its own lines are no longer true.
- Commit messages are one plain sentence that says what the change does, for example "Hide small floor objects while the rider plan is being placed".

## Releasing the desktop app

Push a version tag (`git tag v1.2.3`, then `git push origin v1.2.3`). [`release.yml`](.github/workflows/release.yml) builds the macOS and Windows apps, tries each zip (it starts, makes the demo club, and keeps venues and settings through an update) and puts both in a **draft** release. Try the downloads, then publish the draft. The same build and checks, without a release, run for a pull request that touches `desktop/` or the workflow, and from "Run workflow" on the Actions page. To run them on your own machine: `npm run build -w desktop`, then `npm run release -w desktop`.

[`nightly.yml`](.github/workflows/nightly.yml) does the same with `main` every night something other than documentation (`*.md` files and `docs/`) and the website (`site/`) has changed since the last one, and publishes the result right away as the pre-release `nightly`, in place of the one before. "Run workflow" on the Actions page does this now, by the same rule.

The app's name and port, and the shape of `venue.json`, have to stay readable for the next version: the name decides the folder with the user's data, the port decides which browser settings the app finds.

## Keep other people's files out

Don't commit venue models (`.skp`, `.glb` of real venues), tech riders, patch plans or the SketchUp SDK. They usually belong to someone else, and the SDK's license doesn't allow redistributing it. `.gitignore` covers the usual paths; check `git status` before you commit anyway.

## License

By contributing, you agree that your contributions are licensed under the project's licenses: the [AGPL-3.0-or-later](LICENSE) for everything except `converter/`, which is under the [MIT License](converter/LICENSE).
