# Running pre(f)light from source

How to run it, test it, and build the desktop app. For how the code is organized, see [architecture.md](architecture.md).

- [Requirements](#requirements)
- [Install and run](#install-and-run)
- [Network access](#network-access)
- [Without the development server](#without-the-development-server)
- [Build the desktop app](#build-the-desktop-app)
- [Tests](#tests)
- [Where data is stored](#where-data-is-stored)
- [Updating the fixture catalog](#updating-the-fixture-catalog)
- [The website](#the-website)

## Requirements

- [Node.js](https://nodejs.org) 22 or newer (with npm).
- A recent desktop browser with WebGL 2 (Chrome, Edge, Safari or Firefox). A dedicated or Apple silicon GPU helps with large rigs.
- Only for SketchUp files: the SketchUp C SDK, CMake 3.20 or newer and a C++20 compiler (macOS and Windows only). See [The SketchUp SDK](../converter/README.md#the-sketchup-sdk). glTF venues need none of this.

It is developed on macOS. Running it on Windows and Linux is untested.

## Install and run

```
git clone https://github.com/Keyes/preflight.git
cd preflight
npm install
npm run dev
```

1. Open http://localhost:5173. If that port is taken, Vite picks the next free one and prints it.
2. Click **Open the demo club** to look around a ready-made venue.
3. For your own venue, create one in the Venues window and upload a `.glb` file (see [Venue models](guide.md#venue-models)).

The server runs on port 3001. To use another port, set `PORT` for both, for example `PORT=3002 npm run dev`; the client follows it.

## Network access

There is no login, so the client and the server only accept connections from the same machine by default.

**To reach pre(f)light from another device,** run these in two terminals, in place of `npm run dev`:

```
npm run dev:server
npm run dev -w client -- --host
```

The client then listens on your network and passes API calls to the server on the same machine. **Only do that on a network you trust, since anyone who can reach it can change every venue.** Set `HOST=0.0.0.0` only if something else must talk to the server directly.

**To open it by a host name** instead of an IP address (such as `studio-mac.local`), list that name in both places:

- `PREFLIGHT_ALLOWED_HOSTS` (comma-separated) for the server
- Vite's [`server.allowedHosts`](https://vite.dev/config/server-options#server-allowedhosts) for the client

This is needed because the server refuses requests from other websites: a request must be addressed to this machine or an IP address, and come from the page it is sent to.

## Without the development server

The server also serves the client once that is built, so one process and one address are enough:

```
npm run build -w client
npm run start -w server
```

Then open http://localhost:3001. Build the client again after you change or update it.

## Build the desktop app

```
npm run build -w desktop
```

This builds pre(f)light as an app with its own window, for the kind of computer it is built on. It needs no Node or browser to run. Linux is not set up yet.

| | Apple silicon Mac | Windows |
|---|---|---|
| App | `desktop/dist/preflight-darwin-arm64/preflight.app` | `desktop\dist\preflight-win32-x64\preflight.exe` |
| Venues | `~/Library/Application Support/preflight/venues/` | `%APPDATA%\preflight\venues\` |

- Its settings are beside its venues, and both are apart from those of the development server. To bring your own venues over, quit the app and copy the folders from `server/data/venues/` there.
- It cannot convert SketchUp files, because the SDK's license does not allow including it. Upload glTF, or copy over a venue that was converted already.
- It uses port 47321, on this machine only, and does not start when another program has that port.

How a release is made is in [CONTRIBUTING.md](../CONTRIBUTING.md#releasing-the-desktop-app).

## Tests

| Command | What it runs |
|---|---|
| `npm test -w shared`<br>`npm test -w server`<br>`npm test -w client` | Unit tests. The server's include its routes, tested over HTTP. |
| `npm run test:e2e` | Browser tests. Install the browser once with `npx playwright install chromium`. |
| `npm run check` | Everything CI runs except the browser tests: formatting, lint, unused code, type checks, unit tests and the client build. |

The browser tests open the demo club in a headless Chromium, check that it renders, and use the view as a person would (moving the camera, selecting and aiming lights, placing one, placing and dragging an artist, drawing a crowd zone, the rider wizard's plan view). Another opens the website and its demo from plain files, with no server behind them. They fail on any error the page logs. They start their own server and client on ports 3199 and 5199, with a scratch data folder, so your venues are never touched, and serve the website on port 5198.

## Where data is stored

Each venue is a folder `server/data/venues/<id>/` (git-ignored):

- `venue.json`: name, order, saved cameras with their info for the crew, fixtures, artists, crowd, haze and room light. Fixture parameters are normalized values from 0 to 1, like DMX channels, which keeps the door open for live DMX input.
- `model.glb`: the model the viewer loads, either a glTF upload as it was uploaded or a converted SketchUp upload.
- `model.skp`: the uploaded file, for SketchUp venues. Uploading an identical file again skips the conversion, unless the converter has been rebuilt since.

Viewer preferences (FOV, exposure, bloom, resolution options) and the remembered camera positions are stored in the browser, not on the server.

SketchUp files and the `venues/` folder for local samples are git-ignored too: a venue model is usually someone else's property, so keep it out of the repository.

## Updating the fixture catalog

`server/catalog/` holds a snapshot of the [Open Fixture Library](https://open-fixture-library.org), plus `custom.json` for fixtures that aren't in the library yet. To refresh the snapshot, run this and restart the server:

```
npm run import-fixtures -w server -- --download
```

It clones only the library's `fixtures/` folder into a temp folder and rebuilds the catalog. To use an existing checkout, pass its path instead of `--download`.

## The website

`site/` is the project's page on GitHub Pages: plain HTML and CSS, with no build step. Open `site/index.html` in a browser to see it.

Its main button opens the demo: the client without a server, in the demo club, which saves nothing (see [how it differs](architecture.md#the-demo-on-the-website)). To see the page with the demo in it, run these and open http://localhost:4173/preflight/:

```
npm run build:demo -w client
npm run preview:demo -w client
```

The demo is built into `site/demo/`, which is git-ignored. Build it again after a change.

[`website.yml`](../.github/workflows/website.yml) builds the demo and publishes the folder when a change to either reaches `main`, so the demo can be ahead of the latest release. This needs **Settings > Pages > Source: GitHub Actions** in the repository, once.

The pictures are the demo club: `camera-1.jpg` to `camera-4.jpg` are its saved cameras, and `plan.png` is the first of them as a line drawing. The lens, height and tilt over the camera pictures are the values the app shows for those cameras, so change them together.
