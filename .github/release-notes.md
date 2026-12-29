## Opening the app

The apps are not signed, so your computer warns about them the first time.

- **macOS (Apple silicon):** unzip, move `preflight.app` to Applications and open it. When macOS refuses, go to System Settings > Privacy & Security, scroll down and click **Open Anyway**.
- **Windows (x64, preview):** unzip the whole folder and start `preflight.exe` in it. When SmartScreen steps in, click **More info**, then **Run anyway**.

**Updating:** quit the app and replace it with the new one. Your venues and settings are kept outside it.

The apps open glTF models (`.glb`). For a SketchUp model, [export a `.glb` from SketchUp](https://github.com/Keyes/preflight/blob/main/docs/guide.md#from-sketchup) and load that. Only pre(f)light run from source, with the SketchUp SDK, can convert SketchUp files (`.skp`) directly.
