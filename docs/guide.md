# Using pre(f)light

What each part of the app does, in the order you meet it. To install it, see [Download](../README.md#download) in the README.

- [Venues](#venues)
- [Venue models](#venue-models)
- [The window](#the-window)
- [Camera](#camera)
- [Fixture library](#fixture-library)
- [Lights](#lights)
- [Tech rider import](#tech-rider-import)
- [Atmosphere and look](#atmosphere-and-look)
- [Shadows](#shadows)
- [Artists](#artists)
- [Crowd](#crowd)
- [Render quality and speed](#render-quality-and-speed)
- [Screenshots](#screenshots)
- [Controls](#controls)
- [Limits to know about](#limits-to-know-about)

## Venues

The venue is the project: it holds the 3D model of the room with its lights, groups, camera views, haze and room light.

- **The demo club** is a ready-made venue: a small club with a stage, a truss rig and 18 lights already hung and aimed, with haze, a crowd and saved views (keys 1-4). Click **Open the demo club**, or add it again at any time from the bottom of the Venues window.
- **The Venues window** opens from the venue name at the top of the sidebar. There you create, switch, rename, reorder (drag) and delete venues, and replace their model.
- **Copying lights:** lights and groups can be copied to another venue and keep their coordinates. Right-click a selection or a group, or use "Import from another venue…" in the ⋯ menu next to "+ Place light".
- **Saving** is automatic, a moment after each change. If the server cannot be reached, a line under the venue name says the changes are not saved yet, and they are sent as soon as it can be.

## Venue models

### glTF (`.glb`), works everywhere

Export from Blender with File > Export > glTF 2.0, format "glTF Binary (.glb)", and the default "+Y Up".

- Model the room at real size in meters. glTF is in meters with Y up, which is what the viewer expects.
- A `.gltf` works too when its data and textures are embedded in it. One that refers to separate `.bin` or image files is refused, so export a `.glb` instead.
- Lights, cameras and animations in the file are ignored.
- The file is checked and stored as it is, with no conversion.

### From SketchUp

The downloaded app can't open SketchUp files (`.skp`). Export a `.glb` and upload that:

- **SketchUp Pro or Studio:** File > Export > 3D Model, type "GLTF Binary File (*.glb)" (see [SketchUp's help](https://help.sketchup.com/en/sketchup/working-gltf-files)).
- **SketchUp Go** has no glTF export. Export OBJ or FBX, import it in [Blender](https://www.blender.org) (free), and export a `.glb` from there as described above. Check the room's size afterwards: the sidebar shows it in meters.

To upload `.skp` files directly, [run pre(f)light from source](development.md) and build the converter with [the SketchUp SDK](../converter/README.md#the-sketchup-sdk) (macOS and Windows only). It turns inches into meters and SketchUp's Z-up into Y-up, and keeps materials, textures and tags.

### Hiding parts

The Scene tab lists the parts of the model so you can hide some, such as a ceiling in the way.

- For a `.skp` file that pre(f)light converted, these are its SketchUp tags.
- For a glTF model they are its top-level objects (in Blender: the objects that have no parent), or the children of the one object that holds everything when there is only one. Name and group the objects in Blender the way you want to switch them.

## The window

### Sidebar (left)

The open venue, in three pages:

- **Lights:** fixtures and groups. Each light shows the outline of its body type in its color (dimmer as brightness) and, when it came from a rider patch, its DMX universe and address. With more than 8 lights a filter box appears (by name or fixture type).
- **Scene:** the artists on stage, crowd zones with the crowd's density and movement, and the parts of the model.
- **Cameras:** the saved cameras.

Each section folds with its title, which the browser remembers. "+ Place light" opens the fixture library; the ⋯ next to it imports a tech rider or lights from another venue.

### Inspector (right)

What it shows depends on what is active:

- **Lights selected:** their settings in four parts (Output, Beam, Position, Setup). The numbers next to dimmer, zoom, focus, pan and tilt can be typed, in %, degrees or meters (Enter sets, Esc puts it back).
- **An artist selected:** the way they face and how tall they are.
- **Nothing selected, looking through a saved camera:** the settings of that camera (see [Camera](#camera)).
- **Neither:** the main keys. The arrow folds the panel to give the view more room.

### In the view

- **Bottom middle:** undo, redo and the tools for the selection (Move, Rotate, Aim). A line above them says what the next click in the view does (placing a light or an artist, aiming, drawing a zone, focusing), with a Cancel button. Short messages such as "Deleted 3 lights · Undo" appear there too: deleting asks nothing, the message offers Undo.
- **Top right:** buttons to jump the camera, save a screenshot, show or hide the crowd, list every keyboard shortcut (?) and open the settings.
- **Nothing to show yet** (no venue, or a venue without a model): the view says so and offers the next step.

### Settings

Grouped into Camera, Atmosphere, Look, Quality and Preferences (the last two start folded). Values marked "venue" are saved with the venue, the rest in the browser.

The small ⓘ icons next to section titles and settings explain them in a tooltip (hover or Tab to them; a click shows it on a touch screen, and Esc closes it). Messages that tell you what to do right now, and warnings, stay visible.

## Camera

Fly through the room with WASD or the arrow keys, Q and E for down and up, Shift for fast, and drag to look. The field of view is adjustable. A venue reopens where you left the camera.

**Saved cameras** belong to the venue, and the keys 1-9 look through them. Each has its own:

- place and direction
- height over whatever is below it (2.50 m over the floor, 20 cm over a table), measured straight down to the first surface of the model that is shown
- rotation about the lens
- zoom, as the focal length on a full-frame camera
- focus, with what is nearer or farther blurred as at f/2.8. "Click to focus" focuses on what you click next.
- info for the crew: camera, lens, support (tripod, clamp), operator, recording settings and notes. It is only text: a lens typed here does not change the zoom.

The sliders for height, rotation, zoom and focus save as you move them, and the info as you type. Fly or drag away and the saved camera stays as it was: "Update camera" saves the new place, "Go back" returns to the saved one.

A 16:9 frame shows what the camera films, which is also what a [screenshot](#screenshots) saves.

![Looking through a saved camera at the bar of the demo club: a 16:9 frame over the view, with height, zoom, focus and the info for the crew beside it](images/camera-frame.png)

## Fixture library

"Place light" opens a picker with about 640 fixtures from the [Open Fixture Library](https://open-fixture-library.org). A generic moving head is always at the top of the list.

![The fixture picker: a search for "robin", filtered to moving heads with zoom, and the data of the chosen fixture](images/fixture-picker.png)

- **Find:** search by name or manufacturer. Filter by type, by manufacturer and by what a fixture has (pan/tilt, zoom, focus, color, gobo, prism, strobe). Its specs and DMX modes show before you place it.
- **Real data:** each fixture brings its beam angle range, pan/tilt travel and light output into the preview, and the inspector only offers the controls it has. Fixtures without focus optics get a soft beam edge, softer the wider the beam.
- **Bodies:** each fixture is drawn as a simple body from its type and real dimensions (a moving head with a yoke, a scanner, a can-style par, a panel, a bar or a box), so a big wash and a small spot differ in size and shape.

Fixtures that are not moving heads are simplified:

| Fixture | Placed as |
|---|---|
| Fixed lights | A fixed light with a spot-style beam |
| Bars and panels | A fixed light with a flat sheet of light, which casts its shadows from the middle when it has a shadow slot |
| Smoke machines, hazers, fans, dimmer packs, stands | A plain body that lights nothing |

## Lights

- **Place** fixtures on any surface (ceiling, truss, wall, floor) by clicking.
- **Set** dimmer, color, zoom, focus, pan and tilt. Focus is the distance at which the beam edge is sharpest; it is softer nearer and farther.
- **Move and rotate** with a gizmo (G / R). Hold Shift to snap rotation to 5 degrees.
- **Aim** with T and a click on a surface or an artist. With several lights selected, the Spread and Fan sliders then spread the beams out.

  ![Aiming four beams in the demo club: each click on the stage points all of them at that spot](images/aim-lights.gif)

- **Group** a selection with "+ From selection" in the Groups section. Clicking a group selects its lights, in the group's order.
- **Duplicate, rename and delete** from the right-click menu.

## Tech rider import

Optional, and uses AI. The ⋯ next to "+ Place light" reads a PDF tech rider (patch table and lighting plan) and drafts the lights from it. You review the drafts, match them to fixtures from the library and adjust them by hand before they are placed.

Reading the plan uses the Anthropic API with your own API key, entered in that window and kept in your browser (or set as `ANTHROPIC_API_KEY` for the server). The rest of the app needs no key, and no internet connection except for [compressed glTF models](#limits-to-know-about).

## Atmosphere and look

- **Haze** makes beams visible in the air and thins out distant surfaces with a light fog. Each beam is a smooth volume that starts at the lens and widens at the zoom angle, with soft edges, brighter when you look down it, and cut by surfaces.
- **Haze wisps** makes the haze drift and vary along the beams.
- **Room light** stands in for house lights.
- **Surface light** (in stops) sets how strongly lights illuminate surfaces, separately from how visible the beams are. It helps with dark materials.
- **Tone mapping** keeps overlapping beams from clipping to white. Neutral keeps colors true, ACES is the filmic curve. **Exposure** is a slider in stops.
- **Bloom** gives lenses and bright pools a soft glow.

## Shadows

Up to 10 lights at once cast real shadows, on surfaces and in the haze (objects block beams, with light shafts between table legs). The other lights are unshadowed.

You choose which lights under "Casts shadows" in the light's panel, and there is a master switch in the settings.

## Artists

Place the people on stage one at a time, to see how the light falls on them: "+ Place artist" under Artists in the sidebar (Scene), then click where they stand. They stand on whatever is there (floor, stage or riser) and face the camera. They are blue, so they stand out from the dark crowd.

- **Move:** drag an artist in the view, and they walk over what is under their feet. The move gizmo (G) also lifts them.
- **Turn and size:** the panel on the right sets which way they face and how tall they are. The rotate gizmo (R) turns them too.
- **Rename, duplicate, delete:** right-click an artist in the list. The eye hides one.

They are saved with the venue, and undo covers them like the lights. C hides only the crowd. They are not on the exported plans, and "Copy to another venue" leaves them behind.

## Crowd

Draw a zone with "+ Zone" under Crowd in the sidebar. Density and movement are below the zones. C, or the crowd button at the top right, shows or hides the crowd.

## Render quality and speed

- **Render size:** your display's native resolution by default, or 3/4, 2/3, 1/2, 1/3 or 1/4 of it.
- **While things move,** the size is lowered briefly, only if needed to stay near 30 fps, and no lower than a second size you choose (1/4 by default). Both dropdowns show the resulting pixel size.
- **Also in the settings:** the small frame-rate counter (bottom right, refreshed every second) and the soft fade of beams where they meet surfaces can be switched off.

Measured on an M1 Pro with 120 lights:

| Look | Speed |
|---|---|
| Plain clustered lighting | roughly 55-60 fps |
| Full look (bloom, tone mapping, anti-aliasing) at native resolution on a Retina display | roughly 11 fps idle, at a lower render size while moving |

A typical rig is much lighter.

## Screenshots

The camera button saves a high-resolution PNG that is always 16:9, at 1x, 2x or 4x the view's pixel density (capped by GPU limits). It is the middle part of what you see, with the same bloom and fog: a window wider than 16:9 loses its left and right edges, a narrower one its top and bottom.

## Export: plans, lists and camera sheets

"Export…" at the top of the view makes what you hand to other people. Tick what the PDF should have in it:

| Part | Paper | What is on it |
|---|---|---|
| Light plan | A3 | The venue from above, to scale, with each light's number, height over the floor and the way it points, and a legend of the fixtures. What the lights hang from is drawn in blue. |
| Fixture list | A4 | Every light with its fixture, mode, DMX address, truss, height, position, power and weight, and the totals by fixture and by truss |
| Camera plan | A3 | The same plan with the numbered cameras, the angle each one films, and its gear and operator |
| Camera sheets | A4 | A page for each camera: the picture through it, a small camera plan with this camera in blue and the others in gray, its setup, and its info and notes for the crew |

- **Saving:** the desktop app saves the PDF. In a browser the print window opens: choose "Save as PDF" there. Printed at 100 %, the plans are to the scale they name.
- **Which way is up:** the side with most of the lights is at the top. "Turn the plan" turns it by a quarter.
- **Heights:** the lights' heights count from the floor, which is found by itself. If it is wrong (a venue with a cellar, say), type the floor's height in the model into "Floor at".
- **Numbers:** a light from a tech rider keeps its number. The others are numbered in the order of the list, so their numbers change when lights are added or removed before them.
- **Totals:** a light whose power or weight the fixture library does not know is counted as unknown, not as zero. The figures are for the lights alone, without clamps and cables.
- **CSV:** the lights and the cameras as lists for a spreadsheet. Tick "Decimal comma" if yours writes 1,5 and not 1.5, or it can take heights for dates.

Everyone who gets the PDF or the camera list can read the operators' names and your notes.

## Controls

The **?** button in the app lists the keyboard shortcuts too.

### Camera

| Input | Action |
|---|---|
| W A S D / arrow keys | Move |
| Q / E | Down / up |
| Shift (while moving) | Faster |
| Drag | Look around |
| 1-9 | Look through a saved camera |

### Selecting

| Input | Action |
|---|---|
| Click a light or an artist | Select it |
| Ctrl-click or Cmd-click, Shift-click (in the list or the 3D view) | Add a light to the selection or take it out (Shift-click in the list selects a range) |
| Ctrl+A / Cmd+A | Select all lights |
| Click a group (Ctrl/Cmd-click to add) | Select the lights of a saved group |
| Esc | Close the open popover, else cancel what the next click would do (place a light or an artist, aim, focus, draw a zone, pick a point for a rider plan), else deselect, else leave the saved camera |

### Editing

| Input | Action |
|---|---|
| G / R | Move / rotate gizmo for the selection (several lights turn about the middle of the selection) |
| Drag an artist | Move them over the floor or stage |
| Shift (while rotating) | Snap to 5 degrees |
| T, then click a surface or an artist | Aim the selected lights at that point, shown by a crosshair (moving heads by pan and tilt, other lights by turning them). Esc cancels |
| Delete | Remove the selection (the message that follows offers Undo) |
| Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z (or Ctrl+Y) | Undo and redo edits to the lights, groups and artists |

### View

| Input | Action |
|---|---|
| C | Show or hide the crowd |
| P | Pause or resume every animation (crowd movement, haze drift, strobe flashes, gobo spin; also "Animations" in Settings) |
| ? | List every keyboard shortcut |

### Right-click

| On | Offers |
|---|---|
| A venue | Rename |
| A saved camera | Rename, update to the current view, delete |
| An artist in the list | Rename, duplicate, delete |
| A light in the list | Rename, duplicate, delete (with several selected: duplicate or delete all) |

## Limits to know about

- **Brightness is approximate.** Intensity is compressed so zoom changes stay visible without clipping, so it is not a photometric simulation. Exposure is a slider, not a calibrated camera.
- **Camera height** is measured from the model only, so a table that is not modeled is not seen.
- **Camera blur** follows a real lens at f/2.8, but slight blur and the blur of a long lens far out of focus look sharper than they would be, and a light beam is blurred as what is behind it.
- **Screenshots** take a few seconds at the larger sizes (the view is re-rendered at that size), and very large sizes depend on the GPU.
- **Shadows:** only 10 lights can cast them at once. Thin shadows in the haze (like table legs far from the light) show as fine grain rather than clean sheets, while large ones (a table, a person) have crisp edges.
- **Beams** stop at floors, walls and ceilings, but through an opening such as an arch a beam keeps going for its full 25 m length. They cost a few milliseconds per frame (about 4 ms with 13 lights at native resolution on an M1 Pro), more with many overlapping wide beams.
- **SketchUp files** (`.skp`) don't open in the downloaded app: [export a `.glb`](#from-sketchup) instead. Converting them directly takes running from source with the SketchUp SDK, which exists for macOS and Windows only.
- **glTF models** must be a single file (`.glb`, or `.gltf` with everything embedded). Models compressed with Draco or meshopt load the decoder from Babylon.js's CDN, so they need an internet connection.
- **No login and no user separation:** anyone who can reach the server can see and change every venue.
