# pre(f)light

Plan stage lighting in 3D: load your venue, hang real fixtures and see their beams in haze. See what it looks like on the [website](https://keyes.github.io/preflight/).

![The demo club in pre(f)light: washes, front light and crossing beams in haze above a crowd](docs/images/demo-club.png)

It is a **planning tool** first: image quality comes before frame rate, and using it live is a bonus. It runs on your own machine as a desktop app or in the browser, and keeps your venues there. There is no hosted version, but you can [try the demo club in your browser](https://keyes.github.io/preflight/demo/) with nothing to install. The demo saves nothing.

## Download

**[Download the latest version](https://github.com/Keyes/preflight/releases/latest)** for macOS (Apple silicon) or Windows (x64, preview). To try the newest changes, there is an untested [nightly build](https://github.com/Keyes/preflight/releases/tag/nightly).

The app is not signed yet, so your computer warns you the first time you open it.

**macOS**

1. Unzip it and move `preflight.app` to Applications.
2. Open it. macOS refuses the first time: close the message.
3. Go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway**.

**Windows**

1. Unzip the whole folder and start `preflight.exe` in it.
2. If SmartScreen appears, click **More info**, then **Run anyway**.

Then click **Open the demo club** to look around. To update, quit the app and replace it with the new one: your venues and settings are kept.

The app opens glTF models (`.glb`). For a SketchUp model, [export a `.glb` from SketchUp](docs/guide.md#from-sketchup) and load that. To convert SketchUp files (`.skp`) directly, or to use pre(f)light on Linux or an Intel Mac, [run it from source](#run-it-from-source).

## Features

- **Your venue:** load a glTF model (`.glb`), which Blender, SketchUp Pro and most 3D programs export.
- **Real fixtures:** about 640 from the [Open Fixture Library](https://open-fixture-library.org), with their beam angles, pan/tilt travel and light output.

  ![The fixture picker: a search for "robin", filtered to moving heads with zoom, and the data of the chosen fixture](docs/images/fixture-picker.png)

- **Realistic light:** beams in haze, soft edges, bloom, and shadows from up to 10 lights.
- **Quick aiming:** press T and click where the selected lights should point.

  ![Aiming four beams in the demo club: each click on the stage points all of them at that spot](docs/images/aim-lights.gif)

- **Artists and crowd:** place people on stage by hand and fill the floor with a crowd, to see how the light falls on them.
- **Camera planning:** save positions with height, zoom and focus, note the gear and operator for the crew, and export 16:9 screenshots.

  ![Looking through a saved camera at the bar of the demo club: a 16:9 frame over the view, with height, zoom, focus and the info for the crew beside it](docs/images/camera-frame.png)

- **Export:** a light plan and a camera plan to scale, a fixture list with totals and a page for each camera as PDF, and the lists as CSV.
- **Tech rider import (optional, AI):** draft the lights from a PDF, using your own Anthropic API key. Nothing else needs a key.

The [user guide](docs/guide.md) covers all of it, including [how to export a venue model](docs/guide.md#venue-models).

## Main keys

| Key | Action |
|---|---|
| W A S D, Q / E, drag | Fly and look around |
| 1-9 | Look through a saved camera |
| G / R | Move / rotate the selected lights |
| T, then click | Aim the selected lights |
| Ctrl/Cmd+Z | Undo |
| ? | List every shortcut |

## Limits to know about

- **Platforms:** developed and tried out on macOS. The Windows app passes automated checks but has not been tried on a real PC yet, and running from source on Windows and Linux is untested.
- **Brightness is approximate:** it is not a photometric simulation.
- **glTF models must be a single file:** a `.glb`, or a `.gltf` with everything embedded.
- **No login:** anyone who can reach the server can change every venue. By default only your own machine can.

[All limits](docs/guide.md#limits-to-know-about) are in the guide.

## Planned

- DMX patch data with conflict checks
- Rig import from MVR files
- More detail in beams and haze
- Seated crowds
- Much later: live Art-Net / sACN input, scenes and cue lists

Details are in the [roadmap](docs/roadmap.md).

## Run it from source

You need [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/Keyes/preflight.git
cd preflight
npm install
npm run dev
```

Then open http://localhost:5173 and click **Open the demo club**.

- [Running from source](docs/development.md): ports, network access, tests, building the desktop app
- [The SketchUp SDK](converter/README.md#the-sketchup-sdk): only needed to convert SketchUp files (`.skp`) directly
- [Architecture](docs/architecture.md): how the code is put together
- [Engineering guidelines](docs/engineering.md): what a change is reviewed against

## Contributing

Bug reports, ideas and pull requests are welcome, and so are test results from Windows and Linux. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started and [SECURITY.md](SECURITY.md) to report a security problem.

## License

pre(f)light is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE): you may use, change and share it, and if you run a changed version as a service for others, you have to offer them its source code. The SketchUp converter in `converter/` is under the [MIT License](converter/LICENSE), because it links Trimble's proprietary SketchUp SDK. The fixture catalog in `server/catalog/` comes from the Open Fixture Library under its [MIT License](server/catalog/OFL-LICENSE.txt). The Barlow font in `site/fonts/` is under the [SIL Open Font License](site/fonts/OFL.txt).

pre(f)light is not affiliated with Trimble or SketchUp. SketchUp is a trademark of Trimble Inc.
