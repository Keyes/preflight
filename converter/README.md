# skp2glb converter

Small native program that reads a `.skp` with the SketchUp C SDK and writes a GLB. The Node server spawns it:

```
skp2glb <in.skp> <out.glb>
```

`probe` is a read-only helper that opens a `.skp` and prints face, group, instance and edge counts (including how many edges are soft or smooth, and how sharp the angle between neighbouring faces is for flagged and unflagged edges), plus every material's type and whether it has a texture:

```
probe <file.skp>
```

## The SketchUp SDK

This is only needed for SketchUp files; glTF venues work without it. A small native program in `converter/` (`skp2glb`) reads the `.skp` with Trimble's SketchUp C SDK and writes a GLB model, which the server then serves to the viewer. The SDK is free to download, but its license doesn't let this project ship it, so you download it yourself and unpack it as `SketchUp_SDK/` in the repository root. That folder is git-ignored. Don't commit it or redistribute builds that include it: read Trimble's [developer terms](https://www.trimble.com/legal/developer-terms) and the terms included in the SDK first.

### Getting it

1. Go to the [SketchUp SDK page](https://extensions.sketchup.com/developer_center/sketchup_sdk) in the SketchUp developer center and sign in with a (free) Trimble ID.
2. Download the **SketchUp C SDK** for your platform. Trimble publishes it for **macOS and Windows only**.
3. Use the newest release (version 27 or newer): files saved by a recent SketchUp may not open with an older SDK.

The downloads are sometimes offline for maintenance, or available only through a request form on that page. If you can't get the current version, ask on the [SketchUp developer forum](https://forums.sketchup.com/c/developers/sketchup-sdk/).

### macOS

1. Install the Xcode command line tools (`xcode-select --install`) and CMake (for example `brew install cmake`).
2. Unpack the SDK so that `SketchUp_SDK/SketchUpAPI.framework` exists in the repository root.
3. If macOS refuses to load the library ("code signature not valid", "disallowed by system policy"), clear the download quarantine flag:
   ```
   xattr -dr com.apple.quarantine SketchUp_SDK
   ```
4. Build the converter from the repository root:
   ```
   cmake -S converter -B converter/build -DCMAKE_BUILD_TYPE=Release
   cmake --build converter/build
   ```

If a build that used to work fails after a macOS or Xcode update, delete `converter/build` and build again: CMake remembers the path of the old macOS SDK.

### Windows (untested)

1. Install [Visual Studio 2022](https://visualstudio.microsoft.com) (the free Community edition is enough) with the **Desktop development with C++** workload. It includes CMake and the v143 toolset the SDK is built with. The SDK is 64-bit only.
2. Unpack the SDK so that `SketchUp_SDK\headers` and `SketchUp_SDK\binaries\sketchup\x64\SketchUpAPI.lib` exist in the repository root.
3. Open the **x64 Native Tools Command Prompt for VS 2022** and build from the repository root:
   ```
   cmake -S converter -B converter/build -A x64
   cmake --build converter/build --config Release
   ```
   This writes `converter\build\skp2glb.exe` and copies the SDK's DLLs (`SketchUpAPI.dll` and the others it needs) next to it.
4. If the converter fails to start because `MSVCP140.dll` or a similar file is missing, install the [Microsoft Visual C++ Redistributable](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist) (x64).

### Linux (untested)

Trimble doesn't publish the SketchUp SDK for Linux, so the converter can't be built there. Use glTF venues instead: open the `.skp` in SketchUp (or another program that reads it) on a Mac or Windows machine and export a `.glb`. Or let pre(f)light convert it there and copy the venue over: create and upload the venue on the Mac or Windows machine, then copy its folder `server/data/venues/<id>/` (it holds `venue.json`, `model.skp` and `model.glb`) into `server/data/venues/` on the Linux machine and restart the server.

### Where the programs end up

The programs land in `converter/build/` on every platform (`skp2glb.exe` on Windows, with the SDK's DLLs copied next to it), which is where the server looks for them.

## What it does

- Opens the model and walks groups and component instances recursively, applying their transforms.
- Tessellates faces with the SDK's mesh helper and merges them per tag and material. Each tag becomes its own glTF node named `tag:<name>`, so the viewer can hide it; a part takes the tag of its group or component when it has none of its own ("Untagged" is the default).
- Converts inches to meters, and SketchUp's Z-up axes to glTF's Y-up.
- Faces without a material of their own take the nearest parent group's or component's material, as SketchUp does.
- Exports material colors, opacity and textures (embedded as PNG, with UV coordinates).
- Skips hidden entities and entities on hidden tags (layers).

## Known gaps

- Colorized textures lose their tint.
- A texture inherited from a parent uses a simple planar mapping, which only approximates SketchUp's.
- Repeated components are written out once per use instead of being instanced, so output files can be larger than necessary.
- Shading follows SketchUp: faces joined by soft/smooth edges are shaded smoothly (the SDK's mesh helper already provides those normals), and hard edges stay hard. The curved vault in the venue it was tested with looks faceted because its edges are hard in the model itself, not because information is lost. An optional "auto smooth" by angle would round it but differ from SketchUp; it is not built.

The server caches the result by the SHA-256 of the uploaded file and the identity of the converter build (size and modification time of the binary), so uploading the same file again does not run the converter, but rebuilding the converter makes the next upload convert again. The model URL carries the same identity, so browsers do not keep an old copy.

Venues uploaded as glTF (`.glb`, or a self-contained `.gltf`) don't go through the converter at all: the server checks them and stores them as they are, and the Re-convert button doesn't apply to them. Without `tag:` nodes, the viewer offers the model's top-level nodes as its hideable parts instead.
