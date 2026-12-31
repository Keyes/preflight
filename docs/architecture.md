# Architecture

Status: describes the code as of November 2026. [Direction](#direction) is a plan; everything in it is built; what is still open is in [Known problems](#known-problems). Update this file when a change moves a boundary between the parts below, so it stays a map you can trust.

pre(f)light is two programs: a browser client that draws the venue and lets you place and edit lights, and a small Node server that stores venues, converts models and reads tech riders. They talk over a JSON API under `/api`; in development Vite passes `/api` and `/ws` on to the server (`client/vite.config.ts`), otherwise the server serves the built client itself. The desktop app (`desktop/`) is an Electron window around the two: its main process starts the server on a port of its own and opens the client from it. The shape of what they exchange, and the maths both apply to it, are in a third package, `shared/`.

```mermaid
flowchart TB
  subgraph client["client/ (browser)"]
    App["App.vue<br/>layout, windows"]
    UI["components/<br/>panels, windows, inspector"]
    Viewer["components/Viewer.vue<br/>wires stores to the scene"]
    Stores["stores/<br/>state, undo, autosave, click mode"]
    Input["input/<br/>keymap, shortcuts"]
    Scene["scene/<br/>Babylon: one controller per job<br/>(camera, model, look, gizmo, rig, crowd…)"]
    Domain["domain/<br/>profiles, fixture bodies, gobos, crowd,<br/>venue check, undo history, limits"]
    Api["api.ts<br/>one function per endpoint"]
  end
  subgraph server["server/ (Node)"]
    Index["index.ts<br/>origin check, route table"]
    Routes["routes/<br/>venues, models, rider, catalog"]
    Http["http.ts, upload.ts, router.ts<br/>bodies, uploads, routing"]
    Services["services/<br/>venue storage, model upload,<br/>glTF checks, catalog, demo"]
    Pipeline["rider/<br/>patch, vision, placement, mapping, draft"]
  end
  App --> UI & Viewer & Input
  UI & Viewer --> Input
  Input --> Stores
  UI --> Stores
  Viewer --> Stores
  Viewer --> Scene
  Stores --> Domain
  Stores --> Api
  Scene --> Domain
  Api -- "HTTP /api" --> Index
  Index --> Routes
  Routes --> Http & Services & Pipeline
  Pipeline --> Services
  Pipeline --> Vision["vision model<br/>(VisionProvider)"]
  Services --> Converter["converter/skp2glb<br/>(SketchUp SDK)"]
  client & server --> Shared["shared/ (@preflight/shared)<br/>types and request schemas,<br/>plan-to-venue maths"]
```

Arrows point from the code that imports to the code it uses.

## The repository

| Folder | What is in it |
|---|---|
| `client/` | The browser client: Vue 3, Vite, TypeScript, Pinia and Babylon.js. |
| `server/` | The Node server: a REST API, and a WebSocket reserved for live DMX later. |
| `server/catalog/` | A snapshot of the [Open Fixture Library](https://open-fixture-library.org) (about 640 fixtures, with the library's MIT license next to it), plus `custom.json` for fixtures that aren't in it yet. [How to update it](development.md#updating-the-fixture-catalog). |
| `shared/` | Types, request schemas and plan-to-venue maths that both sides use. |
| `desktop/` | The Electron app: a window around the same server and client, the bridge that makes the export's PDF (`preload.ts`), and the script that packages it. |
| `converter/` | The native SketchUp-to-GLB program, only needed for SketchUp files (see [its README](../converter/README.md)). |
| `samples/` | The demo club (`demo-club.glb` and `demo-club.json`), made by `npm run demo-venue -w server` from `server/src/tools/demoVenue.ts`. The model is original and covered by the project's license. |
| `e2e/` | The browser tests. |
| `site/` | The website, and the demo once it is built (`site/demo/`, git-ignored). |

## The client

| Layer | Where | What it does | May import |
|---|---|---|---|
| Shell | `main.ts`, `App.vue` | Mounts the app, lays out the sidebar, view and inspector dock, and opens windows (picker, venues, rider import, transfer) when a store says so. | everything below |
| Components | `components/*.vue` (34) | Panels, windows and the inspector. They read stores and call store actions, and ask the view things through the viewer store. Most of their length is CSS: the larger ones have 170 to 240 lines of script. | stores, `input/keymap.ts`, domain, `shared/` |
| Viewer | `components/Viewer.vue` | Makes the engine and the scene controllers, passes store state to them in watchers, turns their callbacks and the clicks in the view into store actions (routing a click by the click mode), and disposes them. It builds no Babylon objects itself but the engine and the depth pass. | stores, scene, domain, `input/keymap.ts` |
| Input | `input/` | `keymap.ts` lists every app-wide shortcut and gesture with its help text, and matches key presses (plain TypeScript). `shortcuts.ts` is the one key listener for the app, set up by `App.vue`, which runs the matching store action. | stores (`shortcuts.ts` only) |
| Stores | `stores/` (15 Pinia stores) | What the app knows: venues, the lights of the open venue with selection and undo, the fixture catalog and its profiles, crowd, artists, rider import, the saved camera looked through (`cameras`), settings, layout, and what the next click in the view does (`interaction`). Every part of a venue they change goes to the server through one autosave (`autosave.ts`). What they need from the view (the ceiling height, aiming, the ground under a camera) they ask through the viewer store (`viewer.ts`). | domain, `api.ts`, `shared/`; scene types only (`CameraState`, `RotationReadout`, `AimResult`) |
| Scene | `scene/` | Babylon, one controller per job, each a class that builds its objects, takes plain data and callbacks (no stores) and has a `dispose`: `FixtureRig` (lights, beams, shadows, gobos), `Crowd`, `Artists`, `ViewerCamera` (walking, jumps, the field of view, the pose remembered per venue), `VenueModel` (loading, parts, everything about what is under the pointer), `Look` (post-processing, focus blur, fog, room light), `SelectionGizmo`, `AimCursor`, `ZoneOutlines`, `RiderPlanView`, `RiderMarkers`. Beside them the flat floor plan for paper (`floorPlan.ts`), the beam shader, gobo patterns, fixture body models, adaptive render size, screenshots, and plain maths (`planClutter.ts`, aiming). | domain, `shared/` |
| Domain | `domain/` | Rules and maths about lights, crowds and venues, with no Vue, Pinia or Babylon: fixture profiles (what a catalog fixture can do), fixture bodies (kind, size, lens), gobo patterns, the crowd model, the venue check, the undo history, the light limits, a saved camera's lens, height and rotation, the maths of a drawn plan (`plan.ts`), the export's lists (`exportLists.ts`), atmosphere defaults. | `shared/` |
| API | `api.ts` | One function per endpoint. In [the demo on the website](#the-demo-on-the-website), `api.demo.ts` takes its place. | `shared/` |

The `venues` store is the hub: it holds every venue record, and the `rig`, `crowd`, `artists` and `rider` stores work on parts of the open one (`venues.current.fixtures`, `.groups`, `.crowd`, `.artists`). Settings, layout, the open venue, camera positions and the vision API key are kept in the browser's `localStorage`; everything else is saved on the server.

### The demo on the website

The [website](development.md#the-website) has a demo of the client that runs without a server: `npm run build:demo -w client` builds it with `api.demo.ts` in the place of `api.ts` (an alias in `client/vite.config.ts`).

- `api.demo.ts` offers the same functions, which a line in its test checks. It holds one venue, the demo club from `samples/`, and reads the catalog from files beside the page.
- Its saves do nothing, and its uploads and everything else that needs the server fail with a message. No code that calls `/api` is in that build.
- The build also takes `localStorage` away, so nothing outlives a reload. Code that uses it has to work without it, as it does in a browser that blocks it.
- `DEMO`, which both files export, is how a component leaves out what the demo cannot do.

A new function in `api.ts` needs its counterpart in `api.demo.ts`.

## The server

| Module | What it does |
|---|---|
| `index.ts` | The entry: refuses requests from other sites (`origin.ts`), hands `/api` to the route table and everything else to the built client (`routes/client.ts`), turns an `HttpError` into its status and message, and opens the WebSocket (reserved for live DMX). |
| `router.ts` | The route table: `{ method, path, handler }` entries with `:name` parts in the path; 404 for an unknown path, 405 for a method a path does not take. |
| `http.ts` | `HttpError`, `sendJson`, and `readBody`, which checks a JSON body against its schema from `shared/` and answers 400 with what does not fit and where. |
| `upload.ts` | `receiveFile`: streams a raw upload to disk, hashing it and checking its size and first bytes as it arrives. Models and rider PDFs both use it. |
| `routes/` | One file per area, each a list of routes: `venues.ts` (the venue and what is saved with it), `models.ts` (upload, convert again, fetch the GLB), `rider.ts` (the tech rider import), `catalog.ts`. A handler finds the venue (`venueOf`, a 404 when there is none), reads its body, calls a service and sends the answer. |
| `services/` | What the routes do, with no HTTP in it. `venues.ts` is venue storage: one folder per venue, writes to a venue queued one after another and replaced in one step. `modelUpload.ts` puts an uploaded model in place in its three cases (glTF, a first SketchUp file, a replacement) and converts a stored one again. `model.ts` checks glTF and packs a `.gltf` into a `.glb`, `convert.ts` runs the native `skp2glb` converter, `catalog.ts` loads the fixture catalog (the Open Fixture Library snapshot plus `custom.json`), and `demo.ts` makes the demo club from `samples/`. |
| `rider/` | The tech rider pipeline. `patch.ts` reads the patch table from the PDF's text, `vision/` reads the plan page with a vision model behind the `VisionProvider` interface, `placement.ts` works out where and how a light drawn on the plan hangs, `mapping.ts` matches rider names to catalog fixtures, and `draft.ts` turns all of it into proposed lights. |
| `tools/` | Command-line scripts (`npm run import-fixtures`, `demo-venue`, `read-rider` and others) that reuse the modules above. |

Each venue is a folder `server/data/venues/<id>/` with `venue.json` (everything but the files), `model.glb`, `model.skp` for SketchUp uploads, and `rider.pdf` and `rider.json` once a rider is imported. New files are written next to the old ones and renamed over them only when they are complete, so a failed upload or conversion leaves the venue as it was. The desktop app keeps the same folders in its own data folder (`VENUES_DIR`).

## Shared code

`shared/` is the npm workspace `@preflight/shared`, which both the client and the server depend on. It holds what both sides must agree on, so it is declared once:

| Module | What it holds |
|---|---|
| `venue.ts` | A venue and what it contains: lights (`Fixture`) and their patch, groups, saved cameras (`views`), haze and room light, the crowd, the artists. What the client sends is a zod schema, and its type is inferred from it; `Venue` itself, which only the server makes, is an interface. |
| `requests.ts` | The body of every JSON request, by route, as a schema; and `check`, which returns a value as its schema makes it (names trimmed, rotations at length 1) or what is wrong with it and where. |
| `catalog.ts` | The fixture catalog as the server sends it. |
| `rider.ts` | The rider file (with a schema that checks the parts the import reads), and the drafts of lights the server makes from it. |
| `similarity.ts` | The map from plan pixels to venue meters: the client works it out from the two calibration points, the server places the lights with it. |

It is plain TypeScript with no build step: its `package.json` points at `src/index.ts`, which Vite, `tsx` and both type checkers read directly. Its one dependency is [zod](https://zod.dev); nothing in it may import Node, the DOM, Vue or Babylon, so it runs the same on both sides. It is marked free of side effects, so the client's build leaves out the schemas it does not use (today all of them: the client imports types and the calibration maths). Its tests run on `node:test`, like the server's.

## How a change travels

Changing a light's dimmer in the inspector:

1. The inspector calls `rig.setValue(id, 'dimmer', 0.8)`.
2. `rig` calls `touch()`, which records an undo step at the end of the current tick, then changes the fixture inside `venues.current.fixtures` and schedules a save.
3. `rig` hands the save to the autosave, which sends every light and group of the venue with `PUT /api/venues/<id>/fixtures` 500 ms after the last change. If that fails, the sidebar says the change is not saved yet, and the autosave tries again 5 s later and with the next change.
4. The route in `routes/venues.ts` reads the body with `readBody(req, fixturesBody)`, which checks every field against the schemas in `shared/` and returns them tidied; it drops group members that are not among the lights, and `updateVenue` writes `venue.json`.
5. Meanwhile a watcher in `Viewer.vue` sees the fixtures change and calls `fixtureRig.sync(fixtures, haze)`, which creates, updates or removes Babylon nodes to match, and another puts the selection gizmo back on the selected lights.

The other direction: a click in the view goes to `Viewer.vue`'s pointer handler, which reads `interaction.mode`, the one value that says what the next click does (place a light or an artist, aim, a crowd zone corner or facing point, a rider calibration point). It passes the point to the store that started that mode (`rig.placeAt`, `rig.aimAt`, `artists.placeAt`, `crowd.finishZone`, `rider.deliverWorld`…), which ends it; with no mode on, the click selects. The point comes from `VenueModel`, which knows what is under the pointer. A finished gizmo drag reaches `SelectionGizmo`'s `onMoved` callback, which calls `rig.update()` with each light's new position or rotation. A key press goes to the one listener in `input/shortcuts.ts`, which looks it up in `input/keymap.ts` and calls the store action.

The rider import runs across both programs: the server reads the patch table from the uploaded PDF and, on request, the plan with a vision model; the client shows the plan picture, the user clicks two points on the plan and the same two in the venue, the client works out the transform from those pairs, the server builds drafts of the lights from it, `RiderMarkers` previews them as spheres in the venue (while `RiderPlanView` looks down on it during calibration), and `rider.importNow()` adds them through `rig.importLights()` as one undo step.

## Patterns to follow

- **The scene follows the state.** `FixtureRig` is about 1,000 lines behind a small interface: `sync(fixtures, haze)` makes the scene match the data, and `rootOf`, `pivotOf` and `dispose` cover the rest. Nothing outside it has to know how lights, shadows and gobos are built.
- **A controller per job in the scene.** New scene code is a class in `scene/` like the others: it builds its Babylon objects in its constructor, takes plain data (`show(preview)`, `attach(ids)`) and reports through callbacks given to it, knows no store, and releases everything in `dispose`. `Viewer.vue` adds one variable, one line where the scene is made, its watchers and one line in the teardown. Its maths go in plain functions beside it, tested without a scene; the class itself can be tested on Babylon's `NullEngine` (see `SelectionGizmo.test.ts`).
- **One way to ask the view.** Whatever the rest of the app needs from the 3D view (camera moves, screenshots, the floor plan, the height of the ceiling over a spot, the ground under a camera, how to aim lights) is a method of `ViewerApi`, which `Viewer.vue` registers in the viewer store: `useViewer().api?.…`. The view never reaches into a store; it follows their state in watchers.
- **Babylon objects stay out of Vue's reactivity.** `Viewer.vue` keeps the engine and the controllers in plain variables, and the viewer store holds its API in a `shallowRef`. Vue would otherwise wrap every engine object in a proxy, which is slow and breaks identity checks.
- **Logic that needs no framework lives without one.** `FixtureHistory` is a plain class that the `rig` store drives, so undo can be tested without Vue. The keymap's matching is plain too.
- **Paper is a page of the app.** `ExportWindow` gathers the data, and `ExportPages` lays it out as HTML and SVG that only shows in print, with the paper sizes in its CSS. A browser prints it; the desktop app turns the same pages into a file. A new page is a new `<section>` there.
- **One value for what a click does.** A new kind of click is a new case of `ClickMode` in `stores/interaction.ts`: the store that starts it also finishes it, the viewer's pointer handler gets one more `case`, and the edit bar's hint one more line. Starting a mode ends the one before, and Esc or opening another venue ends it, so two can never be on at once.
- **Keys live in the keymap.** A new app-wide shortcut is an entry in `input/keymap.ts` (keys, help text, group) and a handler in `input/shortcuts.ts`; the help panel, the empty inspector and button titles pick it up. A test fails if two shortcuts, or a shortcut and the camera, share a key. Only keys that mean something inside one window or field stay with it, and that window stops them from reaching the app.
- **Pipelines of plain functions.** The server's rider import is a chain of small stages with data in and data out, and the vision model is an interface with one implementation per vendor. Most of the server's tests are here, because this shape makes testing easy.
- **One way to save.** A change to a part of a venue (its lights and groups, haze and room light, crowd, artists, views, hidden model parts) shows at once and goes to the server through `useAutosave().schedule(key, save)`: 500 ms after the last change to that part, one save at a time per part. A save that fails keeps the change on screen, puts one "not saved yet" line in the sidebar, and is tried again 5 s later and with the next change. Duplicating a venue sends its waiting saves first; deleting it drops them. A new saved part of a venue joins with a `partKey` and one `schedule` call.
- **Check data where it enters.** Every JSON body goes through `readBody` and its schema in `shared/requests.ts` before a route uses it, and every upload through `receiveFile` as it streams in. Requests from other sites are refused before routing.
- **Routes are tables, services do the work.** A file in `server/src/routes/` is a list of `{ method, path, handler }`; a handler finds the venue, reads its body, calls a service in `services/` and sends the answer. A new endpoint is a new entry, and its body a new schema in `shared/requests.ts`.
- **Replace files in one step.** Uploads and conversions are written next to the old file and renamed over it only when they worked.

## Known problems

What is still open, most noticeable first.

1. **A change in the last half second before the page closes is lost.** The autosave sends it 500 ms after the change with an ordinary request, which a closing page cancels. `keepalive` requests, sent when the page hides, would carry it. The desktop app is not affected: its window stays open, hidden, until the save is through.
2. **The plan view does not fit the venue beside the rider wizard in a small window.** It fits the venue into the part of the view the wizard leaves free, but counts that part at least half as wide as high, so in a narrow view part of the venue lies under the wizard or outside the view.
3. **`noUncheckedIndexedAccess` is off.** It would find about 270 places, most of them array maths in `scene/planClutter.ts` and `scene/Crowd.ts` and the rider patch reader.

The client's tests cover its plain logic (undo, profiles, crowd, venue check, aiming, the keymap, a saved camera's lens and height, the plan view's fit and clutter cut, camera poses, how a light sits on a surface; plan calibration is tested in `shared/`), the stores (the click mode across `rig`, `crowd` and `rider`, the autosave and how a venue's parts are saved, the catalog's profiles, aiming through the view, saved cameras, placing and undoing artists), and the camera, artists, selection gizmo and rider markers on Babylon's `NullEngine`, but no component. The browser tests (`e2e/`) open the demo club and drive the view the way a person does: the camera, saved cameras, selecting and the gizmo, aiming, placing lights and artists, drawing a crowd zone, hiding model parts, a screenshot, and the rider wizard's plan view and markers. Before a refactor moves code, it needs tests around what it moves.

## Direction

Where the code should go, so that each problem above has a home:

```
shared/            types, request schemas and plan-to-venue maths (done)
client/src/
  domain/          profiles, crowd model, venue check, fixture history: no Vue, no Babylon, unit-tested (done)
  scene/           one controller per job (camera, model, look, gizmos, rider plan, crowd zones), each with dispose (done)
  stores/          one value for what a click does (done); one autosave helper (done)
  input/           one keymap that the handlers and the help panel both read (done)
  components/      Viewer.vue only wires stores to scene controllers (done)
server/src/
  routes/          venues.ts, models.ts, rider.ts, catalog.ts (done)
  services/        venue storage, model upload and conversion, catalog (done)
  rider/           the pipeline, unchanged
```

Dependencies point down only: components → stores → domain and `shared/`; the viewer → scene → domain and `shared/`; server routes → services → `shared/`. ESLint checks this (`layer(...)` in `eslint.config.js`): an import that goes up fails the lint with a message saying which way it should go.

Suggested order, smallest risk first:

1. **`shared/` workspace** for the types and the plan-to-venue maths. Done: the client and the server no longer keep copies that drift apart.
2. **One interaction mode and one keymap.** Done: what the next click does is one value in `stores/interaction.ts`, and every app-wide key is in `input/keymap.ts`.
3. **Split the server's routes, checks and upload handling.** Done: routes are tables in `routes/`, the work is in `services/`, request bodies are checked against schemas in `shared/`, and one streaming check takes models and PDFs.
4. **Split `Viewer.vue` into scene controllers.** Done: browser tests for each interaction came first, then one controller at a time, each step tested in the browser. It turned up a bug on the way: the plan view hid the whole floor of a model drawn without an index buffer.
