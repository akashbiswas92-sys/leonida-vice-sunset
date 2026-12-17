# Leonida: Vice Sunset — Mobile Realism Edition (Modular)

A GTA-style open-world mini game built on Three.js (r187, bundled with Vite), refactored from a single
3,336-line HTML file into a modular project, with bugs fixed and a graphics
realism pass.

## Running it

The game is built with [Vite](https://vite.dev). You need Node.js 20 or newer.

```powershell
cd game
npm install          # once
npm run dev          # play while you edit: http://localhost:8123/ (reloads on save)
npm run build        # the finished game in dist/
npm run preview      # play the built game: http://localhost:4173/
```

- `src/main.js` is the entry point. It loads three.js r187 (bundled from npm, no CDN at start-up),
  then every module in `js/` in order. Each module registers itself on `window.LVS`.
- Models, textures and `sw.js` are copied into `dist/` (`vite.config.js`). On the way every `.glb`
  is compressed (`tools/compress-assets.mjs`, about 3 s): geometry with meshopt, losslessly (the
  numbers stay 32-bit floats and vertices keep their order, so saved weight and soft-part paint
  still line up), textures as WebP at quality 85. 58 models: 30.9 MB → 18.6 MB; the whole first
  visit: 57.6 MB → 41.2 MB. Every GLTF loader in the game decodes them (`src/three-global.js`).
  `LVS_NO_COMPRESS=1 npm run build` skips it. `npm run dev` serves the originals.
- MediaPipe (MoCap), the AI (Gemini) and the sample soldier model still come from the internet.
- The built game needs a web server; it doesn't open from `file://`.

### Moving from three.js r128 to r187 (`src/three-global.js`)

- Textures say `.colorSpace = THREE.SRGBColorSpace` (was `.encoding = THREE.sRGBEncoding`), and the renderer `outputColorSpace`.
- Lights are in physical units now: every light's intensity is written `× Math.PI`, which keeps the old brightness.
- `THREE.ColorManagement.enabled = false`: hex colours mean what they meant in r128 (the game converts to linear itself where it wants to).
- `SkinnedMesh.applyBoneTransform(i, v)` (was `boneTransform`) skins the position already in `v`: load it first with `v.fromBufferAttribute(geometry.attributes.position, i)`.
- Materials have no `skinning` / `morphTargets` flags any more: a skinned mesh is always skinned.
- Shadows: `PCFShadowMap` (r187's soft PCF; `PCFSoftShadowMap` was removed). The water shader includes `colorspace_fragment` (was `encodings_fragment`).

### ⚙ Graphics and drawing cost (`js/01b-quality.js`)

🎛 Studios → **⚙ Graphics** (tap to step through Auto, Low, Medium, High; kept in `lvs-quality`).

| | Shadows | Pixel ratio | Plants and props drawn to |
|---|---|---|---|
| Low | off | 1 | 40 % of their distance (city props never under 60 %) |
| Medium | 1024 map | up to 1.25 | 70 % |
| High | 2048 map | up to 1.5 | all of it |

**Auto** picks by device (a phone with 6 GB+ and 8 cores: Medium; other phones: Low;
computers: High) and steps down one level when the game runs under 26 fps for 8 s.

Measured at the start street (draw calls / triangles a frame): before this work
2,130 / 2.33 M; High now 1,571 / 2.32 M; Medium 1,432 / 2.06 M; Low 741 / 0.93 M.
Where the savings came from:
- the temple's inner hall (~300 draw calls, walled in) is only drawn within 90 m of it;
- a car was ~40 parts, ~75 draw calls: the parts that never move on their own are
  merged into one mesh per material when it's built, and each wheel the same
  (it still turns), ~21–29 a car (`mergeStatic`, js/04-vehicles.js);
- Low and Medium draw the islands' plants and the city's props less far, and Low has no shadow pass.

👥 **Cheaper crowds** (js/06-pedestrians.js): people were a third of every frame
(256 draw calls, 740 k triangles at the start street); now 95 and ~315 k. With them the
whole frame on High is 1,405 / 1.89 M.
- A crowd model came in 8–14 pieces over 2–4 materials. Its triangles are now put in
  material order, so each walker is one draw call per material (`packGroups`).
- From 22 m away people wear a simpler version: about a quarter of the triangles, same
  skeleton and skin weights. It's made in the browser by meshoptimizer's simplifier,
  fetched on its own (54 kB) once the crowd has loaded (`makeLod`, `lodSwap`).
  - Walking 3D characters get one too. It shares their vertex data, so clothing
    cut-outs and soft parts still work.
  - A body goes back to full detail the moment you play it, or a resident moves into it.
- People past the drawing distance aren't drawn and their animation waits: 80 m on
  High, 56 m on Medium, 44 m on Low; 3D characters 1.6× that. Past 30 m they cast no shadow.

📦 **Loaded when needed** (first visit 41.2 → 38.3 MB before the game starts):
- The temple (1.9 MB) loads when you come within 200 m, when a resident sets off to
  pray, or after the first minute and a half, whichever is first (js/03e-temple.js).
- A model two parts of the game both ask for is downloaded once (tree.glb was fetched
  twice: 1.2 MB). The shared GLTF loader keeps a file for a minute after the last ask
  (src/three-global.js).

**What step 2 left out, on purpose:**
- **A Web Worker for the simulation:** the measured cost of all the people's thinking,
  the traffic and the world is ~5 ms a frame, so moving it off the main thread would
  gain little. Drawing was the cost, and that's what was cut.
- **Rapier physics:** the game's walls, doors and people are flat 2D circles and
  rectangles, which cost well under a millisecond. A 3D physics engine would add ~2 MB
  of download for things the game doesn't do yet (ragdolls, stacking, rolling cars).
  Worth it the day those are wanted.
- **WebGPU:** three.js's WebGPU renderer needs its own shader language. 19 hand-written
  shader changes would all have to be rewritten: water, glass reflections, clothing
  cut-outs, soft parts, faces, island plants and more. WebGL2 runs on every phone, and
  the savings above came without it.

### Checks (run automatically on every push)

```powershell
npm run lint         # undeclared names, duplicate keys, unreachable code
npm test             # the auto-rigger's weight regression test
npm run smoke        # plays the built game headless: needs `npm run preview` running and Playwright
```

GitHub Actions (`.github/workflows/pages.yml`) runs all three on every push and pull request.
The game goes live on GitHub Pages only when they pass.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Move | W A S D / arrows | left joystick |
| Sprint | Shift | 🏃 button |
| Jump | Space | ⤴ button |
| Drive: accelerate | W / ↑ | ⛽ GAS (the Sprint button while you're at the wheel; hold it) |
| Drive: brake, then reverse | S / ↓ / Space | 🛑 BRAKE (the Jump button at the wheel; hold it to stop, keep holding to reverse) |
| Drive: steer | A D / ← → | the joystick, left and right only |
| Fight pad A / B / X / Y | Q / R / C / V | the pad |
| Camera round, up and down | drag | drag a finger that starts on the city |
| Zoom | mouse wheel, + / − | pinch with two fingers |
| Tilt the camera | Page Up / Page Down | drag up or down |
| Camera view | B (📷 Chase, Wide, Front, Top, First person) | 📷 button |
| Doors and windows | O open/close, L lock | the buttons next to one |
| Use what's in front of you (ATM, a table, a water cooler, a film, a desk…) | U | ✋ button (shows when there's something to use) |
| Full screen (hides the browser's bars) | ⛶ Full screen button | ⛶ button; on a phone or tablet the game goes full screen when you tap ▶ ENTER VICE CITY |

Driving is weighty: each kind of vehicle has its own pull, top speed, brakes and turning
circle (an auto is nippy but slow, a bus or the fire engine heavy and wide-turning, a police
jeep the quickest). The wheel turns over a moment, gives full lock at a crawl and less as you
speed up, and a vehicle coasts down when you let go of ⛽ GAS. At the ferry's helm ⛽ GAS sails
for the far shore and 🛑 BRAKE slows her, then goes astern.

Taking a car with someone at the wheel (🚗 ENTER VEHICLE) hauls them out, GTA style, and you
drive off. What the owner does depends on who they are: a fearful one runs off shouting for
the police; a brave one picks themselves up and runs after you. If you sit there going nowhere
they drag you back out; if you get out near them they fight; if you get away they remember
your face, and the next time they see you on foot (looking like you) they come for you.

In 🛠 Edit, touch a thing and drag: it moves with your finger (or the mouse) at once, the spot
you grabbed staying under it; over the sky or far off it slides along the ground at the pace
your finger moves.

One ✋ button (U) does whatever is in front of you: 🪑 SIT on any chair, sofa, bench, cot or
swing (move or press 🚶 GET UP to stand; you face away from the backrest), 🛏 REST on a bed,
🚽 USE TOILET, 🚿 SHOWER (you just freshen up, dressed), 🚰 WASH at a sink or bucket, 🥤 take a
drink from a fridge, 🍎 PICK FRUIT at a market crate or the seafront fruit stalls (₹20; the pile
gets smaller and fills up again), as well as eating, drinking, the ATM and the big buildings.

🧗 Climbing (`js/11e-climb.js`), on the same button: **CLIMB OVER** a low wall, fence, divider or
crate up to 2.6 m (up, over, and down the far side); **CLIMB TREE** (push the stick forward to go
up, back to come down, ⬇ CLIMB DOWN to slide down); **CLIMB THE PIPE** up a building's wall where
there's a storey inside above you, and level with it **🪟 IN THROUGH THE WINDOW** puts you on that
floor (⬇ LET GO drops you).

🏝 The land and the coast (`js/03r-terrain.js`, `js/03f-water.js`, `js/03g-islandlife.js`): the
islands' ground is shaded from real CC0 ground scans laid in world space: dry sand above the tide line
and darker damp sand at the water's edge, meadow grass, leaf-litter forest floor under the trees, and
bare rock on anything steep (mapped from three sides so it never smears). The island model's painted
atlas only says what grows where. The sea is turquoise over sandy shallows and deepens to blue, with
foam along the waterline; its colour follows a smoothed seabed so the shallows shelve off gently.
Coconut palms lean out over the beaches with rounded boulders at the shore, ferns grow under the
forest canopy, and bark and rock use scanned textures.

🌴 Your plant models (`assets/veg/`, `tools/prepare-veg.mjs`): the island palms, coconut trees,
forests, meadow grass and grass tufts are the supplied low-poly models (two palms, a woodland and a
tropical tree cluster, golden meadow grass, a grass cluster and a sod block). Each is drawn at random,
turned, sized and shaded a little differently, so no two stands look alike; small shrubs are the
tropical cluster scaled down. The same palms line the seafront promenade (leaning out over the sea) and the
civic gardens. `tools/prepare-veg.mjs` bakes each model's texture into vertex
colours and writes a near and a far level of detail (1.1 MB for all seven), and the forest
colliders are taken from where each model's own trunks meet the ground. If they fail to load,
the hand-built plants are used instead.

🏖 The seafront (`js/03-world.js`): the beach's waterline wanders in coves and points instead of a
ruler line; the sand falls gently to it, darker where the waves keep it wet, and shelves away under
the sea, with broken white water lapping along the edge and a line of breakers further out. Your
feet, wading, swimming and the water's colour all follow the same shore. Real four-legged concrete
tetrapods are heaped past the sea wall. The seafront buildings have window surrounds, sills,
shutters and glass that catches the sky standing out of the wall, a ledge at every floor and a
cornice, and canvas awnings sloping out on steel ribs. Past the district's west wall (1.1 m: jump
it or ✋ climb over) a path runs along broken rock down into the sea; the stand-in tower blocks that
stood in the water are gone. Rocks and island boulders are faceted, broken stone with the scanned
rock face laid on from three sides (`js/03r-terrain.js`). A bench or plant moved in ✏️ Edit sits
on the ground where you put it (the promenade, the sloping sand), never floating.

🛣 The island roads (`js/03d-islands.js` buildTracks): real two-lane roads, 9 m kerb to kerb, not
paint over the hills. Each keeps a gentle grade (8.5 %): through a ridge it runs in a cutting, under
a high hill through a lit, lined tunnel with concrete portals, over a hollow on an embankment behind
black-and-white crash barriers, or on a viaduct on piers. The land is graded to the road like a real
earthworks job (`buildField`, a 1 m grid): a level verge each side, then soil banks that slope up
into the hill (about 1 : 1.3) or down from an embankment (1 : 1.8) and blend into the hillside, with
no rock walls or holes; the sea link's landing at the harbour is graded to its deck the same way.
Feet and tyres follow the road surface, over a tunnel the hilltop stays the hilltop, and in a tunnel
the camera stays inside the bore. The island's sharp pyramid peaks and dunes are rounded off once
the towns and villages have been pressed flat (`smoothPeaks`, on a finer island surface), so the
flats stay as they are. At Dakshin Jetty the road ends at a timber stair down the quay to a landing
stage on piles at the water (walkable, with rails, bollards and tyre fenders). The north outskirts
round the temple have groves of trees, palms on the sand by the ferry ghat, bushes, ferns and grass,
and the temple forecourt is laid in sandstone flags. On a phone the island ground uses fewer textures at once (and steps down by itself if
the GPU still can't build it), so it never goes missing.

🏢 Real buildings (`js/03t-blocks.js`): the seafront row, the islands' apartment blocks and the
office towers are built storey by storey. Windows are real openings with glass in aluminium frames
and sills outside. A hinged main door opens into the stair hall. On the ground floor the shop has its
shutter rolled up, its sign and a striped awning. A staircase turns at every landing up to the roof
terrace (water tank, clothes line, stair-head door), and wide blocks have a lift. Every storey has a
flat: a front door off the landing, a living room (sofa, TV, dining table), a bedroom and a kitchen.
Towers have open-plan offices instead. Blocks on sloping plots get steps down to the street. Far
away each block is one simple mesh with dark windows; near it, its storeys appear. In 📷 Top view,
the storeys above you lift away.

🏗 World Studio has all of it to place by hand: blocks of flats and office towers (＋/－ Floor),
broken boulders, rock slabs and piles, tetrapods, striped crash barriers, grass, meadow and ferns.
⛰ Land → 🛣 Build a road: set points along the way and the road is built like the island roads,
graded, cut into hills, tunnelled under high ones, on embankments with barriers or viaducts. Trees
on its way are cleared. Your roads are saved and travel with Export / Import world.

🌉 The Sagar Setu sea link has twin cable-stayed towers like Mumbai's sea link: an inverted Y whose
legs stand clear of the deck either side, rising as one tall mast with two fans of real cables down
to the deck edges, concrete crash barriers with a steel rail, hammerhead piers. Over the seafront
road runs an elevated concrete corridor on piers in the divider (`js/03s-flyover.js`), and the
divider kerbs are painted in black-and-yellow stripes.

🚗 Solid ground (`js/04-vehicles.js`, `js/03d-islands.js`): a vehicle's whole body collides, nose to
tail, so trunks, posts, the temple's walls and the sea link's railings stop it; a head-on hit stops
it dead, a glancing one scrapes along. It can't climb a slope steeper than about 32°. Drive into a
lake, a river or off the shore and it floods and sinks; you get out through the window and swim (the
sea) or wade to the bank (inland water). Only boats and the ferry float. Walkers keep inside the
bridge railings, and on island roads your feet stand on the asphalt, not inside it.

🗺 The map shows a symbol for every useful place (hospital, pharmacy, police, fire station, fuel
pump, restaurants and dhabas, cafés and sweets, bank, ATM, shops, school, cinema, gym, library,
wedding hall, offices, temple, park, bus stops, ferries), including what you build in the World
Studio by its role. The legend on the side counts them; tap a row to hide or show that kind, ➜
to jump to the nearest. "🏠 Show home of…" at the top lists every resident: pick one and their
home is marked with a 🏠 pin, with Navigate and Take an auto there.

Far off, trees stay the real tree (a simplified copy, made in the browser) out into the haze
instead of turning into green blobs.

Keys and buttons combine:

- **Walk and punch, kick or block:** a fight move slows you to about
  half speed but you keep walking, legs stepping under the punch. Being
  hit or knocked down still stops you.
- **Walk and do your own action** (🤝 Action Studio / the pad): the
  action plays on the arms and body, the legs walk.
- **Walk or sprint and jump** over low things: benches, kerb boxes, road
  dividers, rocks, the seafront sea wall, the tetrapods on the shore and
  anything you place in 🏗 World Studio that's lower than 1.1 m. While your feet are above it, it doesn't stop you
  (`h` on a collider, `js/03-physics.js`).
- **Move and turn the camera:** the joystick's finger never turns the
  camera; only a finger that starts on the city does, and two fingers
  pinch to zoom.

**Phone held sideways.** The screen is short, so the top bar packs into two
rows, the joystick and pad shrink a little, and the right-hand buttons
(🎛 Studios, 👗 Outfit, 🛠 Edit, 👥 Cast, 🧠 Minds, 🏛 Society…) fold into one
**☰ Menu** button whenever the column won't fit above the pad
(`sideButton`, js/01-state.js). Tap it and they open in two columns beside
the pad; using one, or tapping anywhere else, folds them away again. They
used to run down over the fight pad and 🚗 ENTER VEHICLE.

The start screen has just **▶ ENTER VICE CITY**; loading characters, MoCap and
the rest are in the game (👥 Cast, 🎬 MoCap, the studios).

## Project structure

```
index.html            page shell: HUD, title screen, studios, script tags
css/styles.css        all styling (extracted from the original <style> block)
js/00-boot.js         zero-dependency bootstrap, error banner/toast, resilient
                      multi-CDN Three.js + GLTFLoader loader
js/01-state.js        shared state container + null-safe DOM helpers + mode switch
js/02-audio.js        procedural Web Audio SFX (steps, engine, siren, rings)
js/03-physics.js      2D colliders (boxes/circles) and floor heights, in a spatial
                      grid, for the world, cars and people
js/03-world.js        Mumbai bayfront: lighting/shadows, road, footpaths,
                      buildings, market, sea wall, beach, ocean, palms, rings
js/03c-worldassets.js swaps in scanned Poly Haven assets as they load: HDRI sky
                      + image lighting, PBR ground/plaster, trees, street props
js/03b-city.js        the city district: street grid, walk-in houses, flats,
                      shops, hospital, school, police station, park
js/03r-terrain.js     the islands' ground shaded from real scans (sand, grass, forest floor, rock)
js/03s-flyover.js     the elevated corridor on piers over the seafront road
js/03d-islands.js     the wider world: north outskirts, Sagar Setu sea link,
                      the Navadweep Islands (island.glb), tracks, places, road graph
js/03e-temple.js      Shri Jagannath Mandir (temple.glb): walk-in passages,
                      the sanctum, the three deities, lamps, bells, incense
js/04-vehicles.js     lofted car bodies (sedan/hatch/SUV/taxi/police), auto-
                      rickshaws, bus; AI traffic, police chase, helicopter
js/04b-autos.js       auto-rickshaws (auto.glb): spinning wheels, drivers,
                      passengers, the auto stand, 🛺 calling and riding one
js/05-character.js    default hero + .glb/.gltf/.obj importer & normalizer
js/05b-wardrobe.js    modern outfits: garment shells, hems, fabric shaders
js/05c-outfitphoto.js outfit generator from a photo (MediaPipe pose + mask)
js/05d-glbcloth.js    3D clothes from GLB files: fitting, soft cloth, heels
js/05e-fashionstudio.js Fashion Studio: wear and fix 3D clothes and shoes, nail polish, makeup
js/06-pedestrians.js  the crowd: realistic skinned people, collisions, animation
js/06b-minds.js       NPC minds: needs, goals, routing, learning, memories, UI
js/06c-cast.js        The cast (Zia, Ria): playable characters who walk the city as NPCs
js/06d-population.js  The people of the district: families, jobs, clock, daily schedules, poses
js/06e-talk.js        faces (blinking, talking, looking) and speech: conversations, talking to you, voices
js/06f-fight.js       hand-to-hand fighting: combos, block, health, reactions, police
js/06g-face.js        facial expressions for the hero, the cast and imports; real eyes and mouths for scans
js/06h-facestudio.js  Face Studio: try every facial action, place a scan's eyes and mouth by hand
js/07-autorigger.js   23+N bone analytical auto-rigger & weight engine (13 core, 10 hand/foot)
js/08-animator.js     hierarchical animator, rest pose, clip sampling
js/08b-studionav.js   shared studio camera: orbit, top/bottom, pan, zoom
js/09-rigstudio.js    360° rigging studio (pins, weight painting, rest pose)
js/10-mocapstudio.js  video motion-capture studio (MediaPipe pose)
js/11-controls.js     keyboard, touch joystick, HUD buttons, minimap
js/11c-worldmap.js    the world map (tap the minimap): zoom, pan, navigate, track, symbols, legend, homes
js/11e-climb.js       climbing: over walls, up trees, up drainpipes and in through windows
js/12-main.js         engine boot, render loop, camera, player update,
                      hero wardrobe, loading progress pill
sw.js                 service worker: caches assets on the device
```

Module order matters: every file attaches one namespace to the global `LVS`
object and later modules call earlier ones. `12-main.js` boots once Three.js
arrives.

## Bugs fixed during the refactor

1. **Shared-geometry double transform** (`05-character.js`, `normalizeModel`):
   the first mesh using a shared geometry mutated it in place with its world
   matrix; every other mesh sharing it then cloned the *already transformed*
   geometry and transformed it again. Imported models with instanced parts came
   in scrambled. Geometries are now always cloned before baking.
2. **MoCap capture could hang forever** (`10-mocapstudio.js`): the `seeked`
   listener was attached *after* setting `video.currentTime` (losing fast
   seeks), and "Capture Pose" seeked to the current time — an event that never
   fires — deadlocking the async loop. Now: listener attached first, no-op seeks
   skipped, 1.5 s timeout fallback, and single-pose capture doesn't seek at all.
3. **Video preview broke after capture**: capture overwrote `video.onseeked`,
   killing the thumbnail-update handler. Capture now uses scoped
   `addEventListener` and leaves the preview handler alone.
4. **Rig studio mutated the live rig even on Cancel** (`09-rigstudio.js`):
   `extraBones` and `coreEdits` were shared by reference with the running
   player config, so painting weights and then cancelling still corrupted the
   in-game character. The studio now deep-copies everything (including the
   painted/erased key Sets) on open.
5. **Three.js was loaded twice**: a deferred `<script>` in `<head>` raced the
   boot loader's own 4-mirror loader. The head tag is gone; the resilient
   loader is the single source.
6. **Wanted level could never decrease** (`04-vehicles.js`): the star timer
   only incremented. Stars now cool down after ~12 s of driving legally.
7. **Exiting a car could strand the player outside world bounds**: exit
   position is now clamped to the same bounds the on-foot movement uses.
8. **Spurious error banners**: opaque cross-origin `"Script error."` reports
   (CDN scripts) no longer trigger the fatal error banner.
9. **Sky gradient wasted below the horizon**: the sunset band of the original
   gradient mapped to the bottom half of the sky sphere, which sits below
   ground — the visible sky was flat purple. The gradient is now compressed
   into the visible hemisphere with the sun disc just above the horizon.
10. **Rig weights misdistributed for non-T-pose bodies**
    (`07-autorigger.js`, `computeCoreWeights`): bone membership was gated by
    hard-coded X-position "walls" that assumed a wide T-pose, ignoring where
    the user actually dragged the joint pins. Arms held close to the body
    (arms-down / A-pose models) were vetoed from the arm bones and welded to
    Spine/Hips; outer thighs/glutes beyond `|x| = 0.168` fell off the leg
    bones; and when every bone was vetoed (a hand below the hip line) the
    vertex was hard-bound to Hips. Membership now also accepts a
    pose-independent relative test (clearly closer to that limb's capsule than
    to the torso and other limbs — driven by the actual joint positions), and
    the empty-weight fallback binds to the globally nearest bone. The
    auto-detector also stops inventing T-pose elbows/wrists when a model has
    no side geometry, placing them along the body instead.
    Regression-tested in `tests/weights.test.cjs` (`npm test`).

## Graphics realism pass

- **Real-time shadows**: PCF soft shadow maps; a warm directional "sun" whose
  2048² shadow frustum follows the player; cars, palms, buildings, pedestrians
  and the hero all cast; road/sidewalk/beach receive.
- **Environment reflections**: a PMREM environment map is generated from the
  sky dome at boot and applied scene-wide, so car paint, chrome and gold rings
  pick up real sunset reflections.
- **Sky**: 1024×512 canvas sky with graded dusk colors, sun disc + halo + glow,
  backlit cloud banks, and stars at the zenith.
- **Materials & textures**: procedural asphalt, concrete-slab sidewalk and
  rippled sand textures; building facades generated per-tint with window grids
  and randomly lit warm windows (emissive at dusk); neon crowns now actually
  glow (emissive); metallic car paint, tinted glass cabins, chrome bumpers,
  rims, emissive head/taillights.
- **Ocean**: vertex-animated swell (two crossing waves) with Phong specular
  sun glint, plus a drifting foam line along the surf.
- **Palms**: curved trunks, eight arched/tapered fronds per crown, coconut
  cluster, and per-tree wind sway.
- **Pedestrians**: rounded torsos, heads with hair, articulated swinging
  arms/legs with a proper walk bob.
- **Hero**: rounded anatomy (cylinders + sphere joints), hair cap, hands and
  sneakers instead of plain boxes.
- **Scene dressing**: distant skyline silhouette row, rooftop blocks, street
  lamps with glowing heads, ACES tone mapping with tuned exposure.

All of it stays inside the original low-RAM budget rules: shared geometries,
canvas textures, no per-frame allocations in hot loops, pixel ratio capped.

## Realistic world and vehicles (scanned assets)

The world first builds from procedural placeholders so it is playable
immediately; `js/03c-worldassets.js` then swaps in real photogrammetry from
`assets/world/` as it downloads (about 11 MB). If anything fails to load, the
placeholder stays.

- **Sky and light**: a Poly Haven HDRI (`kloofendal_48d_partly_cloudy_puresky`)
  is the visible sky. A copy with the sun clamped out lights every material
  (image-based lighting); the shadow-casting sun is aimed where the HDRI's sun
  is, so shadows agree with the sky.
- **Surfaces**: scanned asphalt, interlocking paver-block footpaths, coastal
  sand, concrete for the walls, divider and tetrapods (colour + normal +
  roughness, AO baked into colour). Facades are drawn over scanned plaster.
- **Trees and props**: a decimated scanned tree (1.07M → 26K triangles) as
  the city-side shade trees, with the old low-poly tree as the far LOD; split
  AC units, roller shutters, benches, utility boxes and manhole covers, drawn
  with instancing. Props have colliders.
- **Sea**: reflective water with scrolling wave normals.
- **Vehicles** (`js/04-vehicles.js`): bodies are lofted from per-model roof,
  bonnet, sill and width profiles, with wheel arches cut into the sills, a
  tapered glasshouse and pillars, clear-coat paint, lathe-turned tyres with
  5-spoke alloys, wraparound lamps and a soft contact shadow.

## The hero (`assets/hero.glb`)

The playable hero is an unclothed woman built from MakeHuman's CC0 base mesh:
a young female morph with mixed ethnicity, the high-poly eyes fitted to the
face, and a baked 2048 px skin texture. The texture has tone, pores,
freckles, blush, areolas and nipples (with Montgomery bumps and a small
modelled nipple bump), the navel, trimmed pubic hair, stroke-by-stroke
brows, eyeshadow and lip lines. It also has a 1024 px normal map, a
roughness map (oily T-zone, satin lips) and a clear cornea over each eye
for a wet highlight. The genitals are kept non-explicit: no modelled or
painted anatomy, only natural hair. The eyelashes are alpha cards. The hair
is a combed shell swept back into a ponytail: a tapered tail, loose strand
cards and a hair tie. The whole file is about 2.7 MB.

She also carries MakeHuman's hand-made skin weights (CC0), mapped onto the
game's 13 bones and stored as custom vertex attributes (`_LVSW0`–`_LVSW4`,
normalised bytes). When a model has them, the rigger uses them instead of
its capsule weights, and places every joint where its two bones share
vertices. The Rig Studio heatmap and Flip use them too, and painting edits
still apply on top. She stands 1.65 m tall, like the women in the crowd.
At boot she is rigged through the same pipeline as **Load 3D**.

### Wardrobe (`js/05b-wardrobe.js`)
**👗 Outfit** opens the wardrobe. It has nine modern looks: Street denim,
Hoodie & joggers, Bikini, Athleisure, Office chic, Slip dress, Y2K pleats,
Cargo and Biker. There is also **None** (no clothes). Garments are shells
cut from the body surface and skinned to the same bones, so they move with
every animation. They have:
- smooth hems with stitch lines, cut from a per-vertex field;
- procedural fabrics (cotton, rib, denim with seams, fly and pockets,
  fleece, lycra, satin, leather, suiting, canvas);
- details such as hoodie cords, blazer lapels and buttons, jacket zips,
  cargo pockets, prints and stripes, and sneaker soles and laces.

Over the chest, the shell is Taubin-smoothed so fabric bridges the bust
instead of shrink-wrapping it. Skirts are lathed from the body's waist and
hip profile, then hang and flare; pleats are optional. Covered skin is
hidden so it can't poke through.

### 3D clothes from GLB files (`js/05d-glbcloth.js`)
Outfits can use real 3D garments (`kind: "glb"` pieces). For Anya:
- **Burgundy sequins**: a sequin tank top, a pencil mini skirt and red
  open lace-up block heels whose straps wind up her calves.
- **Burgundy sequins (pumps)**: the same dress with closed pointed pumps.

The files are in `assets/clothes/` (textures recompressed to 1024 px JPEG).
The sequins are tinted to wine (`tint`) and glitter: every little cell of
the texture is its own tilted disc that catches the light (`sequins: 1`).
The top and skirt keep the small gap at the waist that the file has.
Her skin is never hidden under clothes: every piece is laid just clear of
her body instead.

How a garment is fitted:
- **Separate objects.** An outfit file is split by what joins to what, so a
  top and a skirt become two cloth objects (`cloth-top`, `cloth-bottom`).
- **Heights.** The hem, seat, waist, bust and strap heights of the garment
  are matched to hers.
- **Width and depth.** These are set at a few anchor heights per piece and
  blended between them, so a low-poly mesh doesn't ripple.
- **A body-shaped mask.** The garment is first drawn in to her shape, then
  pushed out along its own surface until it is 5 mm clear of her skin
  everywhere. The design (neckline, hems, sequin pattern) is kept. Below the
  crotch a skirt bridges between the legs at her outline instead of going
  in between them.
- **Skinning.** Each point takes its weights from the nearest skin, so it
  moves exactly with her. Under a skirt, points between the legs blend
  both legs and the hips, so the skirt stretches with a walking thigh.
  Every frame each point is also kept over its own patch of skin.

Cloth simulation (soft, not stiff): Verlet integration with:
- stiffness 0.12 (a soft spring home);
- damping 0.3;
- gravity × 1.25;
- 2 solver iterations;
- stretch held within 3 %.

The skirt gets freer from the hips to the hem; the top's hem can swing; the
waistband and straps stay put. Leg capsules follow the flesh's own centre
line (a thigh isn't centred on its bone), and each point may come no closer
to a leg than it sits at rest. The settings are in `LVS.GlbCloth.CLOTH`.

The cloth is computed in the scene's `onBeforeRender`. Three r128 uploads
each object's geometry before that object's own `onBeforeRender` runs, so
cloth computed there would be drawn a frame late and her moving legs would
show through it.

Shoes, "a slightly bigger mask of the foot, keeping the design":
- **Heel angle.** It is read from the shoe's insole (over the heel and
  under the ball). Her feet pitch to it, the toes lie flat, and her hips
  lift by the heel height. Changing outfits undoes the heel pose.
- **Placement.** The shoe's sole is placed under her foot, its back just
  behind the back of her heel. The heel angle is then corrected (up to
  twice) until her heel comes down onto the heel seat: her foot sits down
  inside the shoe, not perched on it.
- **Heel cup.** At each height the back wall is moved back to clear her
  heel by 3 mm (inside and outside alike), so a pump holds the whole heel. The shoe is scaled to
  her foot's length and never made narrower than her foot.
- **Foot mask.** Slice by slice along the foot, the shoe is widened to her
  foot's width plus 3 mm.
- **Closed pumps** (`toeBox: true`, `lenK`). The toe box reaches a little
  further. Each slice is then grown, smoothly, until its outline clears her
  toes' outline by a few mm.
- **Straps up the leg** (lace-ups). They are drawn up to just below her
  knee, then wrapped tight round her calf:
  per height and angle, to the outline of her shin (a convex hull) plus
  3 mm. Each strap is scaled as a whole, so it stays smooth.
- **Skinning.** Each part is weighted from the skin nearest to it (foot,
  toes or shin), so the shoe bends with her toes and the straps move with
  her calves.

### Nail polish
Anya has red nail polish on her toe and finger nails (`nails: true` in
`js/06c-cast.js`; `LVS.Wardrobe.paintNails`). The mask is a per-vertex
attribute (`aNail`) on the body: the last few mm of the tip of each toe,
finger and thumb, on the nail side. Each finger is measured along its own
bones, and the mask is glossy, deep red in the body shader.

### Fashion Studio (`js/05e-fashionstudio.js`)
Open **🎛 Studios → 👠 Fashion Studio** while playing a character. She stands in a grey
studio (the city and the HUD are hidden while it is open) with a 360° camera:
drag to turn, pinch or wheel to zoom, two fingers or right-drag to move.
The buttons give Front, Side, Back, **Top** (straight down) and **Bottom**
(straight up, through the floor) views, close-ups of the face and feet, and
a slow turntable.

- **Her fitting base**: in the studio she starts from her own body, wearing
  only a small seamless grey two-piece (a minimal top and a low-rise brief).
  Then you dress her piece by piece, and each base piece comes off as soon
  as something covers its place: any top replaces the base top, any bottom,
  skirt or dress the brief. Clothes go on her skin, never over it.
- **🚫 None: On / Off** at the top of the Clothes tab switches the base
  layer (studio only) off and on. Her clothes stay on either way. With None
  on, clothes go on her bare body and whatever they leave bare stays bare:
  the sequin top alone leaves her bare from the waist down, a skirt alone
  bare above. Saved like that, the city look is the same (no base layer, and
  her previous outfit doesn't fill in); with nothing on at all the wardrobe
  shows None. It all holds after a reload. "Take all off" at the bottom
  takes the clothes off and leaves the base layer, unless None is on.
- **The base layer fits any body**: it is measured on the body itself, not
  taken from the rig's joints (they sit differently on every model). The
  brief is cut from her crotch height, kept within 44.5-47% of her height
  (high hip joints, as on Anya, or inner thighs that touch, as on Zia and
  Ria, used to throw it off); its rise is measured from there, higher at
  the back over the seat, and its cut is one smooth line over torso and
  legs. The top's cups sit on her bust points, found on her chest and made
  symmetric 7.5-12 cm off the middle (on a small bust the search alone
  landed by the breastbone); its band is taller than a scan's triangles so
  it never breaks into dashes, and cups and band end at her sides, so an
  arm hanging close isn't covered. Both sit 6 mm off the skin, so no skin
  shows through.
- **Length on 3D clothes** works on the piece you're fitting: a top's hem
  moves from the bust down (its straps stay put), a skirt or dress grows
  below the hips. It used to stretch only below the hips, so on a top it
  did nothing and on a whole outfit it changed the skirt.
- **People see what you have on.** Each 3D item is described to the AI
  brains by its name ("Bra (black)" → "black bra"; an upload by its file
  name, "my_red_dress.glb" → "my red dress"), in the slot it covers, so a
  bra and panty read as "only underwear: black bra, black panty". Before,
  3D items had no words at all: the look was only "✨ Studio look", and
  any 3D item counted as covering top and bottom.
- **👗 Clothes**: every piece of every outfit is a separate item (her own
  wardrobe first, then all the others), plus the 3D clothes (wine sequin
  top and skirt, pointed pumps, red lace-ups) and any `.glb` you upload.
  **Bra (black)** and **Panty (black)** are lingerie pieces (`assets/clothes/black_bra.glb`,
  `black_panty.glb`, the user's low-poly uploads). They are fitted whole
  (never split into top / bottom) and sit snug 3 mm off the skin: the bra's
  cups are scaled to her bust and moulded clear of the tips, its straps run
  over her shoulders; the panty's waistband ring is matched to her hips'
  outline, its front keeps its cut at one scale while the back follows her
  width at each height, and stray points dragged into a crease are pulled
  back among their neighbours. Lingerie moves with her skin (no cloth sim).
  **Wear** / **Take off** each piece, or **Wear the whole outfit**. Clothes
  layer; new shoes replace the shoes she has on.
  **Fit ▾** on a worn piece:
  - 📐 Shape: down / up (mm), width, depth (front to back), length, tilt
    (the hem swings forward or back), off the skin. Shoes: width, length
    along the foot, tilt, height, plus size, toe room, closed toe, and
    straps up the leg for 3D shoes. 3D clothes: whole / top only / bottom
    only, off the skin, tight to loose.
  - ✂ Design (wardrobe pieces): built-in ease, hem, sleeves, leg length,
    waist height, flare, strap width, neckline depth, pleats.
  - Colour (and sequin glitter for 3D clothes).
  - 🧵 Fabric physics: **Cloth simulation** on or off (any piece, not only
    the 3D clothes: a wardrobe piece becomes the same Verlet cloth), with
    elastic (stretch), hardness (how it holds its shape), softness (how it
    sways and settles), weight, swing, and how much of it hangs free.
    Physics sliders work live; the others refit the piece.
  Shaping is applied in her bind space (`LVS.Wardrobe.shapePiece`, `pc.xf`);
  fabric is `pc.phys`, read by the cloth solver per piece
  (`LVS.GlbCloth.simulate` / `physOf`). A reshaped or simulated piece does
  not hide the skin under it.
- **💅 Nails**: polish colour (swatches or any colour), gloss, fingers and
  toes each on or off.
- **💄 Makeup**: lipstick (colour, amount, lip size), blush, eyeshadow and
  eyeliner, with presets (Natural, Evening, Bold red, Nude, None). Makeup is
  drawn in the body shader from her face landmarks (`LVS.Face`), so it needs
  a face the game can read.
- **💾 Save look** keeps it per character (`localStorage` `lvs-look-<id>`).
- **💾 Save as…** keeps the look under its own name as a new outfit (it shows
  up in every wardrobe list and she wears it); the outfit you started from
  stays as it was. **📂 Load a look or edit an outfit…** opens one of your
  saved looks, or any existing outfit with each of its pieces as an item you
  can fit, recolour and resize, then 💾 Save as. 🗑 deletes a saved look
  (`lvs-looks-lib`).
  It becomes her outfit **✨ Studio look** in 👗 Outfit, and her nails and
  makeup stay on whatever she wears. In the city, any part the look leaves
  bare (no top, or no bottom) is covered by the outfit she wore before, and
  the base layer is studio-only. Closing the studio puts her outfit back.

Uploaded files stay on the device (IndexedDB `lvs-fashion`, loaded as
`idb:<id>` sources) and are listed for every character.

### Outfit from a photo (`js/05c-outfitphoto.js`)
**📷 Outfit from a photo…** reads a full-body photo with MediaPipe pose and
its person mask, then works out:
- the skin tone;
- sleeve length, crop or hem, and neckline;
- trouser leg length, or a skirt;
- leg width (skinny, straight, wide);
- the main and second colours, and stripes;
- denim or lycra;
- bikinis;
- the shoe type (sneaker, boot or sandal).

It builds a matching outfit; for example, a test frame gave "black
long-sleeve top, black leggings, grey shoes". Photo outfits are saved
(the last 12) and can be deleted from the panel. The choice is saved, and
it survives Re-Rig, Rest Pose and Flip.

How it tells trousers from a skirt: legs standing together leave fabric
between the knees in trousers too. So fabric running down both legs to the
ankles counts as trousers. It only counts as a long skirt or maxi dress if the
gap between the ankles is fabric as well. The top's colour is read only above
the waistband, so high-waisted jeans don't turn a white tee blue. A top and
skirt of the same fabric in light and shade still read as one dress. The body
detector loads from a CDN on first use, so the first photo needs a connection.

Bodies with soft parts can wear every outfit, photo outfits included. The
wardrobe's shader hook keeps the soft-body hook's `this` and adds to its cache
key instead of replacing it.

Rigging fixes that help any imported model:
- The importer centres a model on its torso core only. In an A-pose, the
  dense finger geometry of the hands used to drag the centre forwards, so
  every bone sat in front of the body.
- Normals are averaged across UV seams, so there are no light lines on the skin.
- The walk lowers the arms to about 77° below horizontal and cancels a
  bind pose's forward arm lean, so the swing stays centred at the sides.

### 🫧 Soft Body (`js/05f-softbody.js`)

🎛 Studios → 🫧 Soft Body, or **🫧 Soft Parts** in the Rig Studio's toolbar.
Pick how each part of the character you're playing moves:

- **Parts**: chest, bottom, belly, thighs, and **your own spot** (height on
  the body, out to the side, front / back / inside the limb, size, both sides).
- **Feel**: Off, **Soft**, **Bouncy**, **Firm**, **Stiff** or **Curvable**
  (swings and bends the most), with an amount from 0.2× to 2×.
- **Shape change during an event**: breathing, walking, running, jumping /
  landing, or a hit or a fight: the part swells (+) or tightens (−) by up
  to 60% / 40%. Hits in a fight also throw the flesh. **🔔 Shake test**
  gives three little hops so you can see it; on a phone the panel sits at the
  top of the screen so your character stays in view.
- It runs on the GPU with no extra vertex data (bodies with morph targets have
  no attribute slots to spare): every skinned mesh of the character (the body and the
  clothes fitted to it) gets a weight per region, and a spring per region
  lags behind the body's movement, so the clothes move with the skin.
- Adult women (the hero, Zia, Ria, Anya and grown-up resident women nearby)
  have a bouncy chest and a soft bottom by default; other characters start
  with everything off. **Children never get soft parts**: a resident child,
  or anyone played as one, has none, and the panel offers none.
- Saved per character on this device (`lvs-soft`); resident women share one
  setting.
- **🖌 Paint a part.** Each part has **🖌 Paint where**: the camera turns
  to face your character and you drag over the body (a brush slider sets
  its size). The touched skin turns pink. **✔ Use this** fits the part to
  what you painted — its height, side, front/back/middle and size — so the
  chest, bottom, belly or thighs sit exactly where they are on *this* body
  (**↺** puts a part back in its usual place). **🖌 Painted part 1–3** are
  new parts of your own: paint one anywhere, pick a feel, and it moves like
  the others (🪞 mirrors it to the other side). Grown-up bodies only, like
  every soft part.

### 🎞 Keyframe Studio (`js/10b-keystudio.js`)

🎛 Studios → 🎞 Keyframe Studio makes an animation by hand, on the character you play:

- **Pose** with sliders: hips, body, head, each arm and leg, elbows, knees, wrists, fingers, ankles.
- **◆ Set key** at the time on the timeline, move the time, pose again, ◆ again. ▶ plays it, eased smoothly between keys; ✖ removes the key at that time; 🪞 copies the left side onto the right.
- **🫳 Stretch** channels make a limb elastic: an arm can shoot out to 3× its length and spring back (the hand keeps its size); legs, body and head size stretch too.
- **💾 Save as an action**: it joins 🤝 Your actions in the Action Studio, so it can go on A / B / X / Y and get pins, grabs and hits. 📂 Open brings a saved one back to change it.

### 💇 Hair Studio (`js/05g-hairstudio.js`)

🎛 Studios → 💇 Hair Studio, for the character you play:

- **Bun & hair beyond the head**: 0 takes a bun, a ponytail or a high top
  right back to the scalp (**✂ Remove the bun** does it in one tap), 1 is
  as it was, more makes it bigger. **Volume** makes the whole head of hair
  fuller or flatter. *Only the back and top* (on by default) keeps the face
  and fringe as they are. It works on whatever is skinned to the head bone,
  so also on hair that is part of the body mesh (Mixamo, Meshy).
- **Hair meshes** (named hair, bun, ponytail, braid, fringe…): 👁 show or
  🙈 hide each, and tint them a **colour**. **📌 Fix** pins a hair mesh that
  isn't skinned (it floats, or doesn't turn with the head) to the head.
- **➕ Load hair or an object** (.glb / .gltf): it goes on the head, sized to
  about 25 cm; pick **any bone** (head, neck, spine, hips, shoulders, arms,
  hands, legs, feet) and move, turn and size it.
- Saved per character on this device; it comes back whenever you play them.

## Loading screen

**▶ ENTER VICE CITY** appears only once the whole game is in: the hero,
the residents, the islands, the autos, and every model and texture that was
on its way, with nothing new asked for over the last 1.5 s. Until then the
title shows only a **green bar filling up**, no text: each part that's ready
(the engine, the hero, the residents, the islands, the autos) fills its
share and the files fill the rest as they arrive; it never goes backwards.
Messages ("Reading model…") and the file counter are held back while it
loads. Full, the bar gives way to the button. (After 4 minutes the button
shows anyway, so a very slow phone is never stuck on the title screen.)
In the game, models still streaming in show as a thin green strip along the
top edge (no text). An engine error still shows its message.
Things that are only loaded when you go near them (the temple, the ferry)
aren't waited for.

## Draw distance: trees and roads

- **Trees** used to be the real tree model only within 33–55 m; beyond that
  each was a simple blob, and on Low quality there was a gap between the
  two. Now there are three levels: the real tree up close, a simplified copy
  of the same tree (meshoptimizer, about 20% of its triangles, no shadow)
  out to 170 m, and the blob beyond that to 300 m. All the distances scale
  with the ⚙ Quality setting.
- **Roads:** outside the city, the outskirts roads, the temple road and the
  sea link's deck were a plain drawn texture. They now use the city road's
  own material (its scanned colour, normal and roughness maps at the same
  ~5 m tiling) with the city's white lane dashes, so the road looks the same
  past the seafront. The islands' roads are the same asphalt too, laid five
  points across so a hillside never shows through the middle.

## The city district (`js/03b-city.js`)

West of the seafront there is now a whole district, reached on foot (or by
car) through the alleys between the seafront shops.

**Streets:** Marine Lines Road, Park Road and West Road run north–south,
with five cross streets. They have zebra crossings at every junction,
raised paved footpaths, street trees and lamps. The towers that stood
there have moved further west and now form the skyline behind the
district.

**Buildings (68, all walk-in):**

| What | How many | Inside |
|---|---|---|
| Houses | 32 | living room (sofa, TV, armchair, rug, fan), kitchen (counters, sink, stove, microwave, fridge, dining table for four), bathroom (shower, toilet, basin and mirror, bucket and mug), main bedroom (double bed, nightstands, wardrobe), kids' room (two single beds, study desk) |
| Blocks of flats | 23 | the ground-floor flat has the same rooms; upper floors are closed for now |
| Shops | 10 | kirana store, chai café, fashion house (racks, mirrors, changing booth), medical store, bakery (glass display counters); each has a store room and a toilet |
| City Hospital | 1 | reception and waiting area, three small wards, a big ward, a doctor's office, an exam room, a pharmacy and toilets |
| City Public School | 1 | three classrooms (blackboard, teacher's desk, 12 student desks each), an office, and a playground with swings, a slide and a court |
| Police Station | 1 | front desk, office, records room, two barred cells |
| Shivaji Park | 1 | lawns, a fountain, benches, trees and a playground |

**Going inside:** walk through any door. The roof and any upper floors
lift away and the building's name pops up. Every camera view works
indoors (📷 Chase, Wide and Front come in close and stay on this side of
the walls; 📷 Top looks down into the rooms; 📷 First person is from your
eyes). You collide with walls and large furniture.

**🚪 Doors and windows (`js/03k-doors.js`):** every doorway has a real
door on a hinge, and the ground-storey windows of homes and shops have
panes that swing out (826 of them in the district, drawn as two
instanced meshes, so two draw calls in all). Front doors start shut and
inner doors open. A door swings open as you or a resident walks up to it
and falls shut a few seconds after. Next to a door or window, buttons
show up: **Open/Close (O)** and **🔒 Lock / 🔓 Unlock (L)**. A locked,
shut door is solid: it won't open for you (residents carry their own
keys). Locks and open windows are remembered (`lvs-doors`).

**Furniture:** the sofas, chairs, tables, TVs, shelves, stoves, desks,
fans, plants, lamps and benches are real models from Poly Haven (CC0, see
`assets/city/CREDITS.txt`), shrunk for phones. The library has no
bathroom fittings, fridges, kitchen counters, beds or hospital beds, so
those are built in code.

**Phone budget:**
- Each 40 × 60 m stretch of buildings is merged into one mesh per material.
- Furniture is instanced, and drawn only for the building you're in or
  standing next to.
- Trees switch to a low-poly version beyond 55 m.
- Colliders sit in a spatial grid.

The whole district adds about 150 draw calls and 3.4 MB of assets.

**For the next phases:** `LVS.City.places()` lists every home, shop and
facility with its door, inside point and rooms (living, kitchen,
bathroom, bedroom, ward, classroom...). The new population (Phase 2) and
daily routines (Phase 3) will use it: who lives where, going to work or
school, cooking, bathing and sleeping at home.

### 🏢 Upstairs: storeys, stairs and lifts (`js/03m-storeys.js`)

The blocks of flats have 1–3 storeys over the ground floor, and every one of them can be walked into:

- **🪜 Stairs** run up the outside of the building in two lanes, one flight per storey, turning at a landing on each floor. Climb past half way and you're on the next storey.
- **🛗 Lift** at the front corner: step in and the floor buttons show (G, 1, 2, 3). You ride up with the cabin and step out onto that floor's front walkway.
- **Doors upstairs**: one off the walkway (from the lift), one off the stair landing.
- **Each storey is a home**: a bedroom at the back behind a half wall and a living room at the front, with its own furniture.
- **Only the storey you're on counts.** Its walls, floor and furniture stop you; the rooms below and above don't (`js/03-physics.js`: walls, floors and stairs carry a storey number, `lv`). Inside, the storeys above lift away with the roof so the camera looks down into your floor.
- The stairs go on whichever side of the block has room; a block squeezed between neighbours keeps its upper floors shut.

## The wider world: outskirts, sea link and islands (`js/03d-islands.js`)

North of the city the seafront road runs on past the last block (z −212)
into the **north outskirts**: open grass, a strip of sand along the bay,
flower stalls, and a side road west to the temple. At the junction
(z −235) the **Sagar Setu sea link** sets off east across the bay: a 12 m
deck that rises from the shore to the harbour's height, with railings,
street lamps, piers and two inverted-Y towers with their cables.

The bridge lands at **Navadweep Harbour** on the **Navadweep Islands**,
the user's island model (`assets/world/island.glb`) scaled to about
1.3 km across and turned so its piers face the city. It's solid ground:
every point of the model is sampled into a height grid, so you, the
people, cars and autos walk and drive on its real hills; sea and cliffs
stop you. Packed-earth tracks (found along the model's own roads and
bridges) join the harbour to **Navapur Bazaar** (the town), and the town to
the **Sona Ret Oasis** (desert), **Jambul Forest**, **Talav Lake**,
the snowy **Himgiri Foothills** and **Dakshin Jetty**. The sea reaches the
horizon all round, and the fog is thinner so the islands show across the bay.

The places, the roads, the bridge and the tracks make one road graph
(`LVS.Islands.route`), used by the autos, the map's navigation and the
fares.

## Life on the islands (`js/03g-islandlife.js`)

The island model's flat coloured hills now carry a living landscape:

- **Ground**: the island's material blends real grass, sand and concrete
  detail textures by the model's own colours, so close up it reads as turf,
  beach and rock.
- **Trees**: broadleaf trees (16 leaf cards each, swaying in the wind),
  **coconut palms** on the sand and at the oasis, **pines** on the foothills,
  bushes, grass tufts and rocks: about 60 000 plants in 128 m chunks of
  instanced meshes, each with a near and a far version.
- **Flat towns**: the model's grey spikes and lumps in the towns are pressed
  down to level ground (a morphological opening of the height grid), and
  the tall grey spires become the towns' **modern buildings and tech parks**.

## Towns, villages and their people (`js/03h-settlements.js`)

- **Navapur Bazaar and the harbour**: apartment blocks with a shop on the
  ground floor (signboard, open shutter, counter, shelves, a shopkeeper at
  work), glass office towers and tech-park blocks with lobbies and desks of
  people working, and the user's **LIC headquarters** and **business tower**
  models with walk-in lobbies.
- **Empty plots**: about one block in five is left as fenced bare earth with
  a "PLOT FOR SALE" board, ready for the World Studio.
- **Five villages**: Jambul Gaon, Talav Wadi, Dakshin Koliwada, Sona Ret
  Dhani and Himgiri Basti, nine houses each (tiled or flat roofs, a cot, a
  trunk and pots inside) round a well.
- **Navadweep Fuels**: the user's fuel-station model on the Jambul Forest road.
- **People**: shopkeepers, office workers and villagers at their posts and
  walking about, spawned as you come near. Every building can be walked
  into, and "where am I" and the residents' minds know their names.

The user's **city bus** and **Mumbai Police jeep** models (`js/04c-glbvehicles.js`)
have see-through window glass with a driver and passengers (constables in the
jeep) visible inside.

## 🏗 World Studio (`js/11d-worldstudio.js`)

🎛 Studios → 🏗 World Studio. Build your own world:

- **⛰ Land**: reshape the islands' ground with a brush (6–64 m, shown by a
  pink ring in front of you or under your feet): **Raise**, **Lower**
  (0.25–8 m a tap; dig below the sea for a pond), **Flatten** (to the
  ground at the ring's centre), **Level to my feet**, **Smooth**, and
  **Plain** (a wide, gentle flattening). Trees and the things you placed on
  the ground follow the new ground. Every stroke is saved
  (`lvs-world-land`) and played back when the world loads; **Undo last** and
  **Reset land** are there too.
- **Library**: trees, palms, pines, bushes, rocks, the scanned rain tree;
  apartment blocks with shops, glass towers, tech parks, village houses,
  paving; the LIC tower, business tower, fuel station, bus, police jeep,
  auto-rickshaw, bench and utility box.
- **Your own models**: load a `.glb` / `.gltf` (building, house, vehicle,
  street pavement, tree, prop), give it a name, category, role and size, and
  choose whether it can be walked into. Files stay on this device
  (IndexedDB `lvs-world`).
- **Place and edit**: things appear in front of you; move them with the
  arrows (1 m, 5 m or 25 cm steps), turn, resize, raise or lower them, put
  them back on the ground, add or remove floors, or delete them.
- **Tag for the AI**: a name, a role in the city (home, shop, office, tech
  park, school, hospital, police station, temple, city bus, police car,
  taxi, road, footpath…) and a description. The residents' AI minds are told
  about every tagged thing, and the map and "where am I" use its name.
- Placements are saved in `lvs-world-v1`.
- **💾 Save world to a file / 📂 Load world from a file:** everything placed,
  its tags and settings and the land shaping, as a `.json` file to keep or
  move to another device. Models you uploaded stay on the device they were
  uploaded on; on another device, upload them again.
- **Each thing's own settings** (when selected): **🧱 Solid / 👻 Walk-through**
  (its collision), **🪞 Reflective**, and **↔ Same for all N like it** to give
  every placed copy (one small tree → all of that tree) the same.
- **✨ Reflective glass: Off / Soft / Sharp** (`js/03l-reflect.js`): a cube camera
  near you photographs the street every few frames and every glass surface
  shows it: the city's windows and shopfronts, the window panes, glass
  towers, and anything set 🪞 Reflective. Off costs nothing; Sharp costs most
  (saved, `lvs-reflect`).
- **🪞 Wall mirror** and **🪞 Tall mirror (stand)** (🪑 Prop): true planar
  mirrors that show you and the street, drawn only while near and facing you.

- **🏛 The town's buildings** (🏢 Building): 🏦 Bank, 👑 Restaurant, 🍬 Sweet shop,
  🍢 Roadside dhaba, 🚒 Fire station, 🏢 Office block, 🏋 Gym & akhara, 🎬 Cinema,
  📚 Library, 💐 Wedding hall — walk-in, with floors, stairs and lifts
  (`js/03p-civic.js`, below). The first time the world loads they're put on
  the islands' empty plots; after that they're yours to move, copy or delete.
- **🚒 Fire engine (drive it)** (🚗 Vehicle): parked where you put it; 🚗 ENTER
  VEHICLE to drive it (its roof beacons flash while it's out), and it stays
  where you leave it.
- **🍽 Interior & food**: tables laid for 4 or 2 (✋ eat at them), a buffet, a
  water cooler, an ATM, plates of food (thali, chicken and naan, noodles,
  breakfast, dhaba thali, sweets, biryani), a glass of water or a cup of chai
  (✋ eat or drink them, standing), and furniture: sofa, armchair, tables,
  chairs, desk, TV, cabinets, shelves, stove, microwave, cash register,
  plants, ceiling fan, wall clock, picture, boxes, first-aid box, pot.
- **🛠 Building tools** for the selected thing:
  - **📏 its size** in metres, and the storey it's on;
  - **📋 Duplicate** (a copy beside it);
  - **🧲 Snap to grid** (moves land on a 1 m / 5 m / 25 cm grid);
  - **⬆ On my floor** (onto the storey you're standing on, upstairs too)
    and **🍽 On a table** (a plate, glass or small thing up to table height);
    things placed while you're upstairs go on that floor;
  - **🔢 Exact position, turn and size** (X, Z, height, degrees, scale);
  - **🎨 Paint** (shift its colours toward one you pick, as much as you like;
    glass stays glass; ✖ for its own colours);
  - **🍛 Menu** for a plate or a laid table (what's served);
  - for vehicles, **🪟 glass** (the colour its windows are painted —
    bus, police, teal, dark, blue, light — the window band up and down, and
    cab-only) and **🛞 wheels** (tyre and rim colours); for your own uploaded
    vehicles, **Make it drivable**, the wheels found from the model's shape
    with nudges (front / back / bigger / smaller) and **⇄ Front is the
    other end**;
  - for your own uploaded buildings, **🏢 Make it walk-in**: floors (1–8),
    storey height, where the door is, the ground floor's height and how far in
    the front wall is — it gets floors, a turning staircase, a lift (wide
    enough buildings), furnished rooms and a water cooler on every floor.

The generated towns, villages and forests can't be removed one by one — build
on the empty plots or reshape the land instead.

## 🏛 The town's buildings (`js/03p-civic.js`)

Ten big buildings stand on the islands' empty plots, each with its own
forecourt (paving, flowering planters, lamps, benches, palms and trees):

| | Outside | Inside |
|---|---|---|
| 🏦 Navadweep Co-operative Bank | your bank model, ATM by the door | banking hall: counters behind glass with tellers, a queue rope, a token machine, benches, the manager's glass cabin, the vault door; upstairs loans and records |
| 👑 Royal Restaurant | your restaurant model | reception, the kitchen pass and cooks, tables laid with china plates and waiters; upstairs a family hall and a royal thali table |
| 🍬 Madhur Sweets | your sweet shop model | glass counters of laddoo, jalebi, barfi and gulab jamun, the halwai, a table; upstairs the kitchen with karahis and a sitting room |
| 🍢 Karachi Food Dhaba | your dhaba model | outside under a striped shamiana with string lights: charpais and tables with plates, a tandoor, the chai-wala |
| 🚒 Navadweep Fire Station | your fire station model, the fire engine out front | the engine bay with a fire engine, hoses and helmets, the brass pole, lockers, the control room; upstairs bunks, the crew's table, a TV corner |
| 🏢 Sagar Business Centre | built here: 4 floors, glass windows, a canopy and sign | reception and a lounge; open-plan desks with monitors, a glass meeting room, a water cooler on every floor |
| 🏋 Hanuman Akhara & Fitness | built here | a red-earth wrestling pit, gadas and mugdars; upstairs treadmills, benches, dumbbells and a mirror wall |
| 🎬 Sagar Talkies | built here | the lobby (ticket window, snack bar with popcorn, film posters), the hall with rising rows of red seats and a big screen showing a film; upstairs a balcony |
| 📚 Navadweep Public Library | built here | stacks of books, the librarian's desk; upstairs a reading room with long tables and green lamps |
| 💐 Shubh Vivah Banquet Hall | built here | a mandap with marigolds and the sacred fire, rows of chairs; upstairs the buffet and round tables for the feast |

- **Going in:** walk through the door. The outside lifts away while you're
  inside, and only your storey and the ones below show; the camera comes in
  close. Upstairs: a staircase that turns at every landing (back left), and in
  the bigger ones a 🛗 lift beside it (stand in it and pick a floor, like the
  blocks of flats). Each storey only has its own walls and floor.
- **✋ USE / U** shows what you can do where you stand:
  - 🏧 **ATM** (outside the bank) and 🏦 **the bank counter**: your savings
    account (withdraw, deposit, all my cash), a mini statement; at the
    counter also a **fixed deposit** (+6% in 3 days) and a **loan** (repay
    it from cash and savings). Savings earn 0.2% a day, a loan costs 0.4% a
    day. Your cash is the 💵 in the corner (saved in `lvs-bank-v1`).
  - 🍽 **Eat** at any laid table: you sit, the plate empties as you eat
    (roti by roti, the rice and dal going down), the glass of water drains;
    it costs what the place charges (restaurant ₹280, dhaba ₹90, chai ₹15,
    sweets ₹60…) and fills your hunger and thirst (🏛 Society needs). The
    plate is cleared and comes back full a little later. Move to get up.
  - 🥛 **Drink water** at the coolers (one on every floor).
  - 🎬 **Watch the film** (₹150) and 🍿 popcorn; 💻 **work a shift** at an
    office desk (+₹300); 🏃🏋🤼 work out; 📖 borrow and read a book; 💐 book
    the wedding hall.
- **Staff** (grown-ups) stand at their posts: tellers and the manager,
  waiters and cooks, the halwai, firefighters, the receptionist, wrestlers
  and the trainer, the ticket clerk and projectionist, the librarian, the
  pandit and the caterers.
- **🏛 Society → Missing:** the bank, restaurant, dhaba, offices, fire station,
  gym, cinema, library and wedding hall are off the list; with the bank
  there, residents' cards work (`bankExists`).

## 🍛 Food on plates (`js/03q-food.js`)

Made in code, no files: roti (a stack), rice and biryani (a mound), dal,
sabzi, chicken curry with pieces, noodles, bread slices, salad, samosa,
laddoo, jalebi, gulab jamun, barfi, popcorn, a glass of water and a cup of
chai. A meal is a steel thali (or a china plate) with katoris and a glass,
from a menu (home, restaurant, chinese, breakfast, dhaba, sweets, wedding,
cinema, snack). Eating empties it bit by bit; drinking lowers the glass.
At home, residents sitting down at the dining table to eat get a plate in
front of them that they eat their way through (`js/06d-population.js`).

## 🛠 Edit (`js/11b-editor.js`)

🛠 Edit (side buttons), then tap anything:

| What you tap | Move | Turn | Size | Colour | Delete | 🔁 Replace | 🧱 Solid |
|---|---|---|---|---|---|---|---|
| The city's furniture and street props (sofas, tables, beds, stalls, benches…), one at a time | ✓ | ✓ | ✓ | | ✓ | ✓ | ✓ (↔ or every one of its kind) |
| Street trees, near or far (a far tree is its near tree's stand-in: editing either moves both) | ✓ | ✓ | ✓ | | ✓ | ✓ | ✓ |
| The islands' trees, palms, pines and bushes, and the roadside rows (palms, lamps…), one at a time | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | (the trunk moves with the tree) |
| What you built in 🏗 World Studio | ✓ | ✓ | ✓ | | ✓ | ✓ | ✓ |
| Other scene models | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | |
| You and the residents | | ✓ (where they face) | ✓ | ✓ | | 👥 Cast → 🔁 Swap | |
| Cars | | | ✓ | ✓ | | | |

Drag to move (on the ground), or pick ↻ Rotate / ⤢ Scale and drag. A tap, or a
finger that wobbles less than 10 px, changes nothing. A drag moves it at most
3 m a step and only to ground near what you're looking at, so a low camera
can't fling it out to sea. ↶ Undo puts back the last 20 moves, turns or
resizes. 🔁 Replace puts anything from the World Studio library (your uploads
too) in its place, facing the same way. Edits are kept (`lvs-edits-v1`);
⟲ Reset forgets one.
The city's buildings themselves are merged into blocks for speed and can't be
moved one by one.

Plants and roadside things are drawn as big shared sets (one draw for hundreds
of trees). Tapping one makes a wireframe box for just that one; every part of
it (its near and far versions, trunk and leaves) follows the box when you let
go, and its trunk's collider moves with it. The edit is kept by where the tree
first stood (`inst:il:x,z` or `inst:w:<row>:<n>`), so it comes back after a
reload once the islands have grown.

## 🤝 Action Studio (`js/06n-actionstudio.js`)

Make a move do things. 🎛 Studios → 🤝 Action Studio, or right inside 🎬 MoCap:

**🤝 Your actions (in 🎬 MoCap, under the slot buttons)**
1. Type a name ("Pick up the box") and tap **＋ Add action**. Add as many as
   you like: each is its own chip.
2. Tap a chip, then 🎞 Pick a video, trim it, and 🎬 Capture Motion (or a
   preset): the capture goes into that action. It's captured as a one-shot,
   not a loop. Capture again to replace it; its events stay.
3. **⚡ What it does** opens the event editor without leaving MoCap. Scrubbing
   and ▶ Preview play the move on the MoCap dancer.
4. **▶ Preview**, rename (type in the name box) and **🗑 Delete** are on the
   chip's card. **✔ APPLY** goes back to the city with the editor open.

- **Source**: any MoCap capture, or a built-in move.
- **Works on**: nothing, an object, or a person (the nearest grown-up in
  front of you, within the reach you set; **never a child**, nor anyone
  riding, lying down or bathing).
- **Timeline**: scrub to a moment (▶ Preview on me plays it on your character)
  and add events there:
  - 📌 **Pin to palm** (right or left): the nearest object, or a ball, box,
    bottle, bag, phone, book, stick or brick; it rides on the hand bone, so it
    turns and swings with your palm.
  - 🫳 **Drop**: drop it, place it down, or throw it (with a force).
  - ✊ **Grab**: the whole body (lift and carry) or one part: head, neck, a
    shoulder, an arm, a hand, the waist, a leg. **✨ Show** highlights that part
    on the person nearest you. The part follows your palm while you hold them.
  - 👐 **Let go**: with a push, and a fall if you like.
  - 🎭 **Their reaction**: flinch, stagger, fall down, struggle, dangle
    (lifted), any built-in move, or one of your own actions.
  - 💥 **Hit**: damage and knock-back (it counts as a fight).
  - 💬 **Say something**: a line you say, or (on a person) that they say.
- **Ready-made: "Rear neck grab"** (in your actions list, yours to change):
  you take a grown-up by the neck from behind and lift them 28 cm; they kick
  and wave their arms helplessly (🎭 "flail"). "Keep hold at the end" keeps
  the pose and lets you walk carrying them; do the action again (or ✋) to
  let go. Grab events can be **from behind** and **lift off the ground**.
- **On the fight pad**: ⚙ on the A/B/X/Y pad lists **🤝 Your actions**: any
  button (or a combo's finish) can run one.
- **Starts**: from the 🎬 Actions menu, with **a button on screen** (left
  edge, one per action), or **by itself** when you come within reach of an
  object or a grown-up (not again on the same one for 8 s).
- **🎯 Try it for real**, then play it from the 🎬 Actions menu (G on a
  keyboard), where your actions come first. What you hold stays in your hand
  after the move; **✋ Let go** drops it.
- **📦 Objects**: put a ball, box, bottle, bag, phone, book, stick or brick in
  front of you; dropped and thrown things fall, bounce and stay where they
  land (saved on this device).
- Saved in `lvs-actions`; objects in `lvs-objects`. MoCap captures are now
  saved too (`lvs-mocap-clips`), so a reload doesn't lose them.

## 🧱 Collisions (`js/03j-collide.js`)

🎛 Studios → 🧱 Collisions. For each kind of thing: **Solid** or passable,
how much you can **see through** it, and for moving things a **strength**:

- 🏢 Buildings & walls, 🌳 Trees (every island tree, palm and pine now has a
  solid trunk, about 6 900 of them), 🪑 Props (lamps, posts, benches,
  fountains).
- 🚗 Vehicles: nobody walks through a car, auto, bus or police jeep; a moving
  one shoves people aside, and above walking pace knocks them back. Each
  vehicle is solid over its real **footprint**, a box measured from its
  model (`Vehicles.footprint` / `boxHit`), not a circle: a circle round a car
  left its nose and tail passable, and a 12 m bus could be walked through at
  both ends. Police jeeps are solid too (they weren't in the list). Run
  someone down in *your* car and it counts against you; a child hit by traffic
  only cries.
- 🧍 People: you and the residents and passers-by bump into each other
  instead of walking through. Strength is how firmly someone standing still
  holds their ground.


**Hit by a car.** A moving car throws you clear once per hit (at most 1.6 m,
then a 1.5 s pause), not every frame you're still touching it: that used to
carry someone along in front of a car, metres a frame, through walls and out
to sea. Every shove is checked against walls (on your storey) and the
coastline.

**Safety net** (`keepSafe`, js/12-main.js). If anything leaves you somewhere
you could never walk to (open sea, a broken position, far off the map), you're
put back on the nearest land, or where you last stood. Your body is also
kept in the scene, shown (unless 🎓 Instructor hides you) and never
frustum-culled: a skinned body's bounds are worked out once, and a hit, a
fall or a clip that moves the hips could carry it outside them, so three.js
stopped drawing it. That is how a swapped character used to vanish.

## Shri Jagannath Mandir (`js/03e-temple.js`)

On the north outskirts, at the end of the temple road, stands the user's
temple model (`assets/world/temple.glb`), 45 m tall. Its own walls are
solid; the gate, the passage and the hall door are cut open so you can
walk in, and the floor plan is mapped so you can't walk through pillars,
walls or the throne. Inside:

- **the passages**: carved sandstone, wooden door frames with brass
  studs, open gate doors and a toran of mango leaves;
- **the sanctum**: a cream and brown marble floor with a red runner,
  six carved pillars, a lotus ceiling, and a gold-framed red backdrop;
- **the Ratna Simhasana**: a three-tier jewelled throne under a gold
  arch, with **Balabhadra** (white, with his serpent hood), **Subhadra**
  (yellow) and **Jagannath** (dark), each with their great round eyes,
  crowns and garlands, and the Sudarshana pillar beside them;
- brass lamp towers and eleven diyas with flickering flames, an aarti
  plate, a conch, incense smoke, marigold garlands and three bells that
  ring as you walk in.

The camera stays inside the passages and the hall while you're in them.
Elders go to pray most early mornings and some adults go in the evening
(by auto, see below); they stand in rows before the throne, hands joined.

## Auto-rickshaws (`js/04b-autos.js`)

The old drawn autos are replaced by the user's model
(`assets/world/auto.glb`). Its three wheels are cut out of the mesh and
**turn with the distance the auto actually covers**; the front one also
steers. Four autos (plates MH 01 A…) park at the **auto stand** on the
seafront road opposite the middle alley.

**Drivers.** Four men of the district are auto drivers (7 am – 9:30 pm).
In the morning they walk to the stand, get in and wait; now and then one
takes a slow turn up the seafront looking for fares. At the end of the
day they drive back to the stand, park and walk home. They sit at the
handlebar; you can see them steer.

**Passengers.** Residents ride autos with real goals: elders to the
temple to pray in the morning, adults without a job out to an island
place on some mornings, and to the temple some evenings. They walk to the
stand, wait, get in the back (up to three), ride there, get out and do
what they came for (pray, or stroll about the place), then go back to the
stop, call another auto and ride home. You'll see them sitting inside.

**You.** Tap **🛺 Auto** (or ask from the world map): pick where to go
(every stop, your map pin, or the south end of the seafront). The nearest
free auto drives to the nearest road point and waits; walk up to it
(within 9 m) and you get in the back seat. The fare (₹25 + ₹18 a km,
rounded to ₹5) is paid when you arrive. **🚪 Get off here** stops the ride
(no fare for a short hop). An auto with no driver at the stand is yours to
drive like any car.

**Riding is safe for the driver.** The people sitting in an auto (its
driver and its fares) are part of it: the auto never "runs them over"
(js/03j-collide.js), and nobody in an auto's seat can be hit, knocked down
or sent running by the fight code (js/06f-fight.js). (Before, while you
rode, each speed-up counted as your auto hitting its own driver: he
shouted "Stop! Please!", fell into the knocked-down pose and then ran,
all while the auto held him in his seat; and the street then saw you as
the attacker.) On a steep bank the auto now tilts at most ~17° and rests
on its wheels, instead of standing on its nose.

**Drive an auto yourself and earn fares.** Take a parked auto with no
driver (🚗 near it) and you sit at its handlebar, seen from outside like
any driver. People who want an auto (a 🛺 request: someone waiting at the
stand or at a stop) within 400 m become **your** fare before the NPC autos
see them: a toast says who and where to ("Fare! Rakesh wants to go to
Dakshin Jetty (₹60)"), and the map tracks them. Pull up beside them and
stop: they walk over and get in the back. Drive to the place (the map has
a waypoint); stop there and they get out and pay you the fare. Get out of
the auto mid-ride and they get out too, cross. When nobody needs an auto
for a while, someone at home decides to go out, so there is always work.

## 🚗 Traffic, owners and buses (`js/04d-traffic.js`)

Every car, bus and police jeep belongs to someone: a resident is hired for
each (a motorist owns a car, a bus driver works a line, a constable patrols
in a jeep; owners and drivers are always adults). They walk to their vehicle
at the start of their hours (motorists 8–20, bus drivers 6:30–21:30, police
on their shift), get in, and drive **the whole road network**, not just the
seafront: the sea link, the outskirts, the temple road and the islands' roads.
Cars and jeeps pick a destination, drive there on the left of the road, pause
and go on; at night the owner parks it back in its bay and goes home. Tap
someone at the wheel and they say what they're doing ("driving his silver SUV,
now at Sagar Setu sea link").

**Inside a car.** Glass is tinted but see-through, and there is a real cabin
behind it: seats with headrests, a rear bench, the dashboard with lit dials and
a centre screen, a right-hand-drive steering wheel, the console and gear lever,
door sills and the rear-view mirror. The driver sits at the wheel, hands on it,
legs in the footwell; passengers sit beside and behind. You're seen the same
way when you drive. The old placeholder figures in the bus and the police jeep
are gone: real residents sit in their seats.

**Buses** (₹15 a ticket). Three lines, each going to and fro between its stops:

| Line | Stops |
|---|---|
| 1 · Navapur | Seafront Road (south end), Auto stand, Shri Jagannath Mandir, Sagar Ferry Ghat, Navadweep Harbour, Navapur Bazaar |
| 2 · Sona Ret | Seafront Road (south end), Auto stand, Navadweep Harbour, Sona Ret Oasis |
| 3 · Talav Lake | Auto stand, Navadweep Harbour, Navapur Bazaar, Talav Lake, Dakshin Jetty |

Residents waiting at the auto stand for a trip take the bus instead when one
going their way pulls in: they walk to the door, sit down, and get off at
their stop (and ride back the same way). **You** can ride too: stand by the
door of a bus at a stop and press 🎫 BOARD BUS (H). You pay, sit down and are
seen through the windows; press 🔔 GET OFF and you get off at the next stop.

**Two buttons.** 🚗 ENTER VEHICLE (F) always puts you at the wheel, of
anything, as its driver or rider. 🎫 BOARD (H) shows up above it when there's
something to ride as a passenger: a bus at its stop (🎫 BOARD BUS), an auto
with its driver (🎫 BOARD AUTO: tell the driver where to), or the end of the
ferry's pier while her door is down (🎫 BOARD FERRY). On board, the vehicle
button becomes 🔔 / 🚪 GET OFF.

**Taking a vehicle.** Press 🚗 ENTER VEHICLE (F) by a car, auto-rickshaw, bus or
police jeep someone is driving and you pull them out and take the wheel (the
ferry works differently: see ⚓ below). What they do depends on who they are (their
AI brain's bravery, or their nature; men and police are bolder, the elderly
less so):

- **The brave come after you.** They shout and run after the car. Stop and
  they catch up, haul you out and drive off in it; get out near them and they
  fight you for it. Get away (more than 50 m for 25 s) and they give up and
  call the police (wanted ★).
- **The timid run.** They run off shouting for help, and you're wanted (★).
  Later they come back for the car once you've left it.

Taking a bus or an auto throws its passengers off (an auto's riders head home
or carry on with their day). Taking a police jeep, even one chasing you, makes
you wanted at once (★★). A car you take can be driven anywhere on the road
network, out of the city onto the outskirts and the temple road too.
Bus passengers and drivers are never
run over by their own vehicle.

## ⛴ The ferry (`js/03n-ferry.js`)

The user's rust ferry model (`assets/world/ferry.glb`, 2048 px textures
re-packed to 1024 px), scaled to a 38 m double-ended ferry, crosses the bay
40 m north of the sea link: from **Sagar Ferry Ghat** (a timber pier at the
end of a short road off the north end of the seafront road) to
**Navadweep Ferry Pier** (a pier with a ramp up the island's shore, found
by measuring the island's height along the route). She waits 30 s at each
pier, then sails (about 45 s), speeding up and slowing down, heaving and
rolling a little in the swell, with a white wake behind her. Both piers are
on the world map, in the auto stops list and known to the residents.

- **🚪 The end doors:** each end of her car deck has a gate. Tied up at a
  pier, the gate on that side swings out and down onto the pier as the
  ramp; a few seconds before she sails it swings back up and shuts. People
  and cars only cross while it's down, and nobody walks through a shut one.
- **On foot:** walk out along the pier and over the ramp while she's in, or
  press 🎫 BOARD FERRY at the end of the pier: ₹40. On deck you walk about both open decks and through the saloon
  between them. At the other pier walk off over the ramp. Jump while
  pressed against the rail and you go over the side, into the sea.
- **By car:** drive to the end of the pier while she's in: ₹120 and the car
  drives aboard onto the car deck. Stay in it, or 🚪 get out and walk the
  deck (🚗 to get back in). At the far side your car is put on the pier,
  facing the shore: drive off.
- **🪜 Upstairs:** a ladder on the saloon's city end and the stairs at its
  island end lead up to the saloon roof and the wheelhouse. Walk into either
  and you climb it on your own (arms reaching up in turn); walk back into its
  head to climb down.
- **⚓ The skipper** stands at the ship's wheel in the wheelhouse.
- **🪟 Wheelhouse glass**: the three front and four side windows of the wheelhouse are clear, tinted glass, so you can see the skipper at the wheel from the deck and look out to sea from inside.
- **⚓ Take the helm:** climb up to the wheel and press ⚓ TAKE HELM (the
  vehicle button). You shove the skipper aside and steer her: push the stick toward either pier to sail that way, let go
  to slow down. She only goes along her crossing line, between the two
  piers. Taking her makes you wanted (★). ⚓ LEAVE HELM at a pier docks her
  there; leave it out in the bay and she sails on to the next pier herself.
- **People and cars aboard, where you can see them:** residents on an
  outing sometimes go by ferry: they walk up the seafront to the ghat,
  queue on the pier, walk aboard when she comes in and stand at the rail,
  then walk off at the island and on to where they were going (and come
  home by auto). Traffic cars drive aboard at one end and off at the other.
  Now and then someone at home decides on a ferry trip, so she seldom
  sails empty.

## 🌊 Water: swimming and drowning (`js/03o-swim.js`)

- **Getting in:** walk off the beach into the bay, step off a pier, jump
  over the ferry's rail or off the sea link. A fall ends in a splash (drops
  and rings); you go under and float back up: buoyancy is a spring to the
  floating height with damping, bobbing on the swell.
- **Swimming:** stand still and you tread water (upright, head above it,
  arms sculling); move and you swim a front crawl lying flat with your back
  and head breaking the surface; sprint to swim faster. Ripple rings spread round you. You can't swim
  through the ferry's hull (she pushes you aside). Climb out where the
  shore is low, or up a pier's ladder.
- **🤿 Diving:** in the water the EMOTE button becomes 🤿 DIVE (E on a
  keyboard). You go under, down to about 4.5 m (never through the seabed;
  too shallow and you can't), and swim a breaststroke under water. The
  camera follows you down: the water goes blue-green and close, and the
  surface is a bright ceiling over you. ⬆ UP (or JUMP) brings you back up.
- **🫁 Breath** (a bar at the top): under water it only runs down (faster
  if you sprint); swimming at the surface tires you slowly; treading water
  with your head up you get it back; it refills on land.
- **Drowning:** out of breath you start to go under, thrashing; **tap
  Jump** to kick up (each kick gives some breath back; at 30% you've
  recovered). Under too long and you black out: a fishing boat pulls you
  out onto the shore, and the hospital bill is ₹150. A child you're playing
  never drowns: tired out, a lifeguard brings them back to the shore.
- **Residents in the water** (a shove or a fight at the water's edge) swim
  back to the nearest shore. Three in ten can't swim well: they thrash and
  shout "Help!". Swim up to them and they hold on and calm down, and make it
  back; if nobody comes, a fishing boat fishes them out. Everyone around
  remembers it. Children who end up in the water are put back on land, as
  before.
- The city's base ground used to run on under the bay, 8 cm below the
  water; it stops at the shore now, so a swimmer in the bay is in the
  water, not under the ground.

## The world map (`js/11c-worldmap.js`)

**Tap the minimap** (or press **M**) for the whole world on one map:
the city, the outskirts and temple, the sea link, and the islands (a
picture of the island model taken from above as it loads), its tracks and
places, the autos (yellow), cars, police and, close up, people.

- **Zoom**: mouse wheel, pinch, or ＋ / －; **🌐** shows everything,
  **◎** centres on you. **Drag** to pan.
- **Places**: tap an icon for its card; tap anywhere else to drop a pin.
- **🧭 Navigate**: the route along the roads, bridge and tracks is drawn in
  purple on both maps, and a guide under the minimap points the way (relative
  to where you're looking) with the distance left. It re-plans if you stray
  and tells you when you've arrived.
- **🛺 Take an auto there** calls an auto for that place.
- **Tracker**: search (🔎) or ☰ list places, autos and every resident by
  name; **👁 Track** someone or an auto: they're ringed on the maps, an
  arrow holds them at the minimap's edge, and the guide shows where they are.

**The AI brains know the map** (`js/06k-brain.js`): every resident's
situation includes the wider world, each place and what's there, the auto
stand, the hours and the fares, and where they are now ("riding in the back
of Naveen's auto-rickshaw, now at Sagar Setu sea link").

## The people of the district (`js/06d-population.js`)

About 85 people live in the district, in 28 families. Each family has a
home and a surname. A family is either a couple with one or two
children (sometimes with a grandparent), a young couple, or an elderly
couple.

**Bodies:** everyone is made from four base bodies in
`assets/people/base` (man, woman, boy, girl).
- **Source:** the bodies are built from MakeHuman's CC0 base mesh, like
  the hero, with mixed South Asian features.
- **Rigging:** each body is auto-rigged once, like "Load 3D".
- **Variation:** every person is a light copy with their own skeleton,
  height, build, skin tone and hair colour (see Ages below).
- **Adults:** smooth, unclothed base bodies under their clothes, with no
  genital detail.
- **Naina and Zara** (`assets/people/women`, `js/06t-women.js`): two
  supplied women's bodies, Naina in her 40s and Zara in her 20s. Once the
  town is running, they load in the background. Then a little under half
  of the grown women change into one of them: Zara if they are 35 or
  younger, Naina if they are 36 to 59.
  - **Who wears them:** only adult women. Children, girls and babies never
    do.
  - **Hair:** as residents, Zara wears a ponytail and Naina a bun. In
    👥 Cast both can be loaded as playable characters; they come with all
    their hair styles and start in a bun. 💇 Hair Studio → Hairstyle
    switches between Bald, Bun, Ponytail and Open (heavy: 73k vertices) any
    time, saved per character.
  - **What is kept:**
    - the full body rig (71 bones: body, fingers, pelvis and 17 controller
      bones) and its skin weights;
    - all 75 of their own animations (walk, run, swim, climb, fight, sit,
      lie down, carry, talk …);
    - their shape keys: 59 face keys (moods, brows, eyes, mouth, the 15
      speech shapes), 4 eye-look keys, and Breath on the body.
  - **They live their day with their own clips** (`js/06v-ownmoves.js`):
    - standing: Idle, and now and then Look_Around;
    - walking and running: Walk and Run_Loop;
    - talking or teaching: Talk_Gesture_Loop;
    - sitting at the TV, studying, riding: Sit_Idle; meals: Sit_Eat;
    - asleep: Lying_Idle_Back, laid on the bed;
    - gestures: Wave, Point, Nod, Jump_A, Push, Stumble, Look_Around;
    - fighting: Fight_Idle_Loop, Punch, Kick, Hit_Reaction;
    - in the water: Tread_Water_Loop, Swim_Freestyle_Loop,
      Swim_Breaststroke_Underwater_Loop, Drowning_Struggle_Loop.

    Cooking, washing, showering, praying, driving and car seats have no
    clip of their own, so they keep the game's poses.
  - **🎞 Animations, in 👥 Cast** (`js/06w-animset.js`): choose the
    animation for each part of the day.
    - A resident: open their profile in Cast and tap 🎞 Animations. Their
      choices win over everyone's; blank slots follow everyone's. While you
      play that resident, a "When you play" section sets your own moves.
    - Everyone: 🎞 Everyone's animations, above the residents, sets the
      defaults for every grown-up resident.
    - A 3D character: 🎞 on its row sets standing, walking, running and
      jumping for when you play it, above its own clip slots and fight
      buttons.
    - Resident slots: standing, walking, running, talking, sitting, eating,
      asleep, cooking, washing, showering, praying, at work, driving, on
      guard, punching, kicking, getting hit, swimming, treading water,
      drowning.
    - Each slot plays one of: ✨ default; 🎮 the game's shared pose; one of
      the body's own clips; one of your 🤝 Action Studio actions; or a 👋
      gesture. A body without the chosen clip keeps the default. Choices
      save as soon as you pick them (`localStorage` "lvs-anims").
    - 🛡 Children, toddlers and babies have no 🎞 Animations and always keep
      the game's own animations.
  - **Their faces live:** they blink, smile now and then, glance about and
    breathe, and their lips go through the speech shapes when they talk.
    The 🙂 Face moods and the Face Studio work on them. The face tracks in
    their clips play with the clip.
  - **Each one is unique:** her own height and build, skin tone (with a
    warm or cool cast), hair colour (black to henna), and a resting face
    from a few keys set a little (cheeks, mouth corners, brows, nose, eyes).
    Her features, rig, weights and the way she moves stay the body's own.
  - **Anatomy:** the bodies include anatomical detail, kept at rest and
    weighted to the hips. It is not drawn under a resident's bottom, skirt
    or saree. Its rig (the posing bones) and its shape keys are not
    included.
  - **Shape keys in the 🎞 Keyframe Studio:** while you play one of them,
    every key is a slider (🔑 groups), keyed on the timeline with the pose
    and saved as an action.
  - **The models are prepared by** `tools/prepare-women.mjs`: bones renamed
    to the Mixamo names the game reads, hair as separate files, the face
    keys on a face mesh of their own, textures as WebP.
- **Children:** their clothes are painted on the body as well as worn,
  and the game never undresses them.

**Ages and babies** (`js/06q-ages.js`): grown-ups are 24 to 57 when the
city starts, so about a third of them are middle-aged; elders are 66 to 81.
- **Adult (18–44):** as built.
- **Middle-aged (45–59):** salt-and-pepper hair, a slightly fuller build, a
  little slower, the back a little less straight.
- **Elder (60+):** grey hair, a stooped back with the head lifted to look
  ahead, knees a little bent, shorter steps and less arm swing, more so the
  older they are. Grown-ups who turn 60 become elders. Elders of 74 or more
  (and some younger ones) walk with a **stick** in the right hand, planted
  ahead of them as they step; it leans beside them when they sit.
- **Babies (under 1½):** swaddled in a blanket with a hood. A grown-up of
  the family carries them in their arms (walking with a cradling hold),
  rocks them standing still, holds them on the lap when sitting, gives a
  bottle at meal times, and puts them in the **cot** in the main bedroom
  when nobody is free (asleep, cooking, bathing, at work, away).
- **Toddlers (1½ to 5):** a small child's body with a bigger head and
  shorter legs, always dressed. They toddle along beside a grown-up of the
  family, play about near them at home, and sleep on the big bed at night.
  At 5 they join the city as schoolchildren.
- A few young families start with a baby or toddler; more are born over the
  years. They show under their family in 👥 Cast with their age and what
  they are doing. Babies and toddlers are not residents: you can't play,
  swap, dress or target them, they never go in the water or into a fight,
  and they only stay with a dressed, free grown-up of their own family.

**Clothes:** each body is dressed by the wardrobe in everyday outfits.
Every person picks their own colours from palettes.

| Who | Outfits |
|---|---|
| Men | shirt & trousers, half sleeves, kurta pyjama, T-shirt & jeans, vest & lungi (elders) |
| Women | silk saree, cotton saree, salwar kameez with dupatta, kurti & jeans |
| Boys | T-shirt & shorts, school uniform |
| Girls | frock, school pinafore |
| At work | police khaki; doctors wear a white coat |

**Work:** adults staff the 10 shops, the hospital (2 doctors), the school
(2 teachers) and the police station (2 officers). Each has a spot behind
the counter or desk.

**Getting around:**
- **Outdoors:** people walk along a graph of the footpaths and cross at
  the zebra crossings.
- **Indoors:** they move through a home along its doorways (living room,
  kitchen, bathroom, bedrooms).
- **Places they go:** shops, the park, the school (kids), the hospital,
  and friends' homes. They also go to work and come home.
- **👥 Cast → 🏘 City residents** lists every family and what each person is
  doing right now (see the Cast section). Residents walking outside show as small dots on the
  minimap.

**Phone budget:**
- Everyone shares a handful of meshes, one per body and outfit.
- Close people animate every frame and cast shadows. People 25–50 m
  away animate every other frame, and those beyond 50 m every fourth.
- People off screen, beyond 90 m, or indoors where you can't see them
  are not drawn, but they keep living.

**The clock:** the district runs on a game clock. One real second is one
game minute, so a day lasts 24 minutes. A new game starts at 07:20.
- **Clock pill:** the time and day show at the top of the screen.
- **Speed:** the Cast panel's residents section can run the clock at ×1, ×5, ×20 or ×60.
- **Day and night:** the sun dims and warms at dusk, moonlight takes over,
  the sky turns dark blue and the haze darkens. Dawn reverses it.

**A day in the life:** everyone follows a daily schedule.

| Time | Children | Working adults | Homemakers | Elders |
|---|---|---|---|---|
| Early morning | asleep, then wash up and watch TV | bath, breakfast | bath, cook breakfast | morning walk in the park, bath |
| Day | school, 08:06–14:30, at a classroom desk | at work (shops 9–8, hospital 8–5, school 8–2:30, police 8–7) | shopping, visiting friends, cooking lunch, a nap | TV, a nap, the park or friends |
| Evening | play in the park, then homework at the desk | come home, TV | the park or friends, cook dinner | TV |
| Night | dinner at 20:00, bed at about 21:00 | dinner, bed at about 22:30 | dinner, bed | bed at about 21:30 |

**At home:** people use the furniture.
- Each seat, bed and the stove holds one person at a time.
- **Sitting:** on the sofa and armchair (TV), at the dining table (meals)
  and at the desk (homework).
- **Lying down:** parents share the double bed; children have their own
  beds; a third adult sleeps on the sofa.
- **Cooking:** the family cook stands at the stove and the counter.
- **Bathing:** adults take turns in their own bathroom. One person uses it
  at a time; the next waits in the living room. In the bathroom they **shut
  and lock the door first** (`LVS.Doors.occupy`, js/03k-doors.js). Only once it's
  shut do they undress, whatever body they're in: their base body, their own
  3D body, or a 3D character's body they live in. Then they shower with
  running water. While they're in there the door stays shut for everyone:
  family, you, and the 🔒 L key. When they're done they dress first, then the
  door unlocks. Children only wash up at the basin, fully dressed.

## Faces and speech (`js/06e-talk.js`)

**Faces:** every resident's face comes alive when you are close.
- **Blinking:** eyelids close every few seconds, and stay shut while
  they sleep.
- **Talking:** the mouth opens and closes as they speak.
- **Looking:** heads (and a little of the upper body) turn to whoever is
  speaking, or to you when you walk up.
- **How it fits:** the eyes, lips and eyelid skin colour are found on each
  body by reading its own mesh and skin texture. The face parts are small
  meshes on the head bone, so no new assets are needed.

**Everyday conversations:** people near you talk to each other in speech
bubbles, about whatever they are doing.
- **At home:** dinner-table talk ("Eat properly, beta. No leaving the
  vegetables."), arguments over the remote, the cook in the kitchen,
  homework help, bedtime.
- **Out and about:** customers and shopkeepers (each shop has its own
  lines), shopkeepers calling out to you, the teacher and the class,
  friends in the park, children playing, visitors and hosts.
- People in a conversation look at whoever is speaking.

**Talking to people:** walk up to anyone and press **T** (or tap
**💬 Talk**). The camera moves in close and you can ask:
- **How are you?** The answer depends on what they are doing and the time.
- **What are you doing?** Their current activity, and what they will do
  next and when ("At 2:30 pm I'll go to the park.").
- **Tell me about your family:** each family member and where they are
  right now, live from the simulation.
- **Where is…?** Directions to the hospital, school, police station,
  park or any shop: the distance along the footpaths and which way to
  turn from where you are facing.
- **What do you sell?** (shopkeepers at work).

Number keys pick an answer; walking away, Esc or T ends the conversation.
Sleeping and bathing people can't be talked to.

**Voices:** lines are spoken by the browser's speech synthesiser. It uses
an Indian English voice when the device has one, with a different pitch
for men, women, children and elders. **🔊 Voices** in the 👥 Cast panel
(residents section) switches between conversations with you only (the default),
everyone near you, and off. A voice is as loud as the speaker is near to
where you're listening (the camera: you, or whoever you're watching): full
within 7 m, fading out by 30 m, half as loud through a wall. Anyone further
off isn't heard at all, and no AI voice is fetched for them.

## Facial expressions (`js/06g-face.js`)

The hero, the cast (Zia, Ria, Anya) and any character you import now have
faces that move. None of these models comes with face shapes, so the game
builds them from each model's own face the first time it is shown.

**What the face can do:** smile, frown (sad), angry brows, raised brows
with the mouth open (surprise), pain, pout, sneer (disgust), puffed
cheeks, squint, the jaw opening, blinking, and winking one eye at a time.

**When it changes (🙂 Face: Auto):**
- **Fighting:** a set, angry face on guard and while blocking; angry, with
  the mouth open a little, on every punch.
- **Being hit:** a wince with the eyes half shut. Knocked down: eyes
  nearly closed.
- **Low health:** a pained look.
- **Dancing (E):** a big smile.
- **Sprinting:** mouth open, breathing hard.
- **Talking to someone:** a friendly smile.
- **Otherwise:** a smile now and then, and a blink every few seconds.

**Picking a mood:** tap **🙂 Face** (or press **X**) to cycle through Auto,
Happy, Sad, Angry, Surprised, Pain, Pout, Wink, Disgust, Squint, Cheeks
puffed, Tongue out, Teasing, Licking lips and Neutral. The choice is
remembered.

**Cast members in the city** blink and smile now and then when you are
close.

**Real eyes and mouths on scanned characters:** Zia, Ria, Anya and
imported scans have their eyes and lips painted on. The game cuts real
openings into them:
- **Eyes:** the skin is opened inside each painted eye, a little inside its
  lashes. Behind it sits an eyeball with an iris in the colour of the
  painted one, in a dark socket.
  - The opening is centred on the whole painted eye (whites and iris), so
    a scan painted looking sideways still gets eyes that look straight.
  - The eyeballs sit just behind the skin, so no white shows outside the
    opening.
- **Eye movement:**
  - The eyes glance around on their own.
  - In a face close-up they look at the camera.
  - In a conversation they look at the person you are talking to.
  - Cast members look at you when you are close and in front of them.
- **Mouth:** the lips part along their painted seam as the jaw drops,
  showing upper and lower teeth, a tongue and a dark inside. The lower
  teeth and tongue move with the jaw, and the corners stay closed.
- **Speech:** your character's lips move when you pick something to say in
  a conversation, in syllables with short pauses.
- **Rigid face:** the front of the face follows the head alone, so the
  eyeballs and mouth stay lined up behind their openings when the neck
  bends.

- **Placement:**
  - Each eye's height comes from where its painted whites are, so dark
    make-up round the eye doesn't pull the opening up or down.
  - The mouth opening follows the lips' own middle and the lower edge of
    the dark line where they meet, not the nose tip or the reddest skin.
  - The face is measured the same way on every load.

The hero has real eyes already and is unchanged. Scans without a readable
skin texture keep the earlier painted eyelids and mouth.

## Face Studio (`js/06h-facestudio.js`)

**Fine controls (Expressions tab), each side on its own where a face does that:**

| Group | Sliders |
|---|---|
| Brows | left/right inner down ↔ up, left/right outer down ↔ up, furrowed (knit) |
| Cheeks | left/right raised (squint), left/right sucked in ↔ puffed |
| Nose | sneer left, sneer right, nostrils flare |
| Jaw | right ↔ left, clenched back ↔ forward (the jaw muscle bulges) |
| Lips | smile left side, smile right side, pressed in; a much stronger pout |

Each shape moves the skin around it too (raising a brow slides the forehead
up and opens the lid a little; a cheek raise bunches the lower lid), and
keeps volume (a pout draws the cheeks in; puffing one cheek tightens the
lips; pressed lips bulge the chin). Wrinkles come with the shapes: forehead
lines when the brows go up, two upright creases when they knit, crow's feet
with a cheek raise, creases on the nose with a sneer.

**😶 Your own expressions:** set the sliders, **💾 Save as expression**, name
it. It joins the 🙂 Face list (X on a keyboard) like Happy or Pout; tap its
name in the studio to load it again, ✕ to delete (`lvs-expr-custom`).

Open **🎛 Studios → 🎭 Face Studio** to try every facial action on the character you are
playing and to place its eyes and mouth by hand. The camera holds on your
whole head, from just under the chin to the crown (big hair included), in the space between
the top buttons and the studio's panel, so all of the face can be tapped
even before the eyes and mouth have been placed. Drag sideways to turn
round the head; drag up or down (or use the wheel) to zoom in or out.

- **Expressions:**
  - A slider for every face shape: jaw open, smile, frown, angry brows,
    brows up, pain, pout, sneer, puffed cheeks and squint.
  - Each eye shut on its own (wink), and both eyes shut.
  - Where the eyes look (left and right, up and down), and talking.
  - Quick buttons: Wink, Pout, Kiss, Clear.
  - **👅 Tongue:** sliders for how far out it is, the tip down or up, and
    the tip left or right, plus buttons: Tongue out (the mouth wide open
    and a tongue, broad at the back and tapering to a pointed tip, hanging
    over the lower lip towards the chin, its top
    towards you), Tip out (a short one over the lower lip), Teasing (wiggling, with a wink), Lick lips (the tip
    sweeps along the upper lip) and Lick lower lip. The jaw opens as far
    as the tongue needs.
  - **Place the tongue** (under the tongue buttons): the tongue is its own
    object, so it can be moved left/right, down/up and in/out, made wider
    or narrower, longer or shorter, and tilted to one side. Changes show
    at once (the tongue comes out while you adjust); **💾 Save tongue**
    keeps them for that character, **Reset tongue** goes back.
  - Out, it rests on top of the lower lip and covers it, then hangs in
    front of the lip and chin, never sinking through them. Its surface is textured like a real tongue: tiny bumps over the
    top, a pale coat down the middle, a central groove, redder edges, a
    darker underside with fine veins, and a soft wet sheen rather than a
    plastic shine.
  - These are for trying things out; in play the face follows the
    🙂 Face mood.
- **📍 Point to eyes & mouth** (Eyes or Mouth tab): when the eyes or mouth
  come out in the wrong place (a big hairstyle or a hat can be taken for
  the face), tap the middle of the character's right eye, then the left
  eye, then the middle of the mouth where the lips meet.
  - The whole face is laid out again from those three points: the eye
    openings, the mouth opening, the face shapes and the jaw.
  - The eyelid colour is read again from the skin just under the tapped
    eyes, so closed eyes match the face.
  - The sliders then fine-tune from the tapped places.
  - **Forget points** goes back to the face the game found by itself.
- **Eyes** (characters with painted eyes):
  - Turn the real openings on or off.
  - Move the eyes apart or together and up or down; change their width,
    height and tilt.
  - Edit both eyes together (mirrored), or one at a time.
  - Change the iris size and colour (Auto goes back to the colour read
    from the skin), and set the eyeballs deeper or further out.
  - Pick the **Eyelid colour** if closed eyes still don't match the skin
    (Auto reads it from the skin under the eyes; **Try** shuts the eyes
    to check).
- **Mouth:** move the lip opening left or right and up or down, widen it,
  move the teeth and the inside of the mouth in or out, hide the teeth,
  and open the jaw to check it lines up with the lips.
  - If a line of teeth shows when the mouth should be closed, move the
    teeth in.
  - The lips also stay sealed until the jaw has opened a little, so a
    barely open mouth shows no teeth.
- **💾 Save** keeps the settings for that model on this device; they are
  used every time it is loaded. **Undo changes** goes back to the last
  save, and **Automatic** clears the settings for what the game works out
  by itself.

Characters with their own eye meshes (the hero) use Expressions only.

**Face close-up:** tap or click any person (yourself, a cast member or a
resident) and the camera glides in to their face.
- **Look around:** drag sideways to circle round the face; drag up or
  down, or use the mouse wheel, to zoom in and out.
- **Go back:** tap again, move, or punch, and the camera returns to
  normal.
- **Turned heads:** the view follows the head itself, so someone looking
  at you is seen from the front.
- **Taps vs. drags:** a quick tap (under half a second, moving less than
  10 px) counts. A longer drag still turns the camera as before.
- **During a conversation:** the conversation close-up keeps the camera.

**How the face is found:**
- **Nose tip:** the most forward point of the head on its centre line.
  The face's size is the middle of three measures (neck to crown, crown
  to nose, head width), so hair or an unusual neck joint can't throw it
  far.
- **Eyes and brows:** on models with separate eye meshes (the hero) they
  come from those meshes. On scans with painted eyes they are the two
  dark bands above the nose in the skin texture: the eyes are the lowest
  band that has both whites and very dark iris. Each iris is then found
  on its own, because scans are rarely symmetric.
- **Lips:** the reddest skin under the nose (textures stored as emissive
  maps work too).

**How it moves:**
- **The shapes** are morph targets on the skin. They move only skin that
  follows the head bone, on the front of the face.
- **Eyelids on scans:** each painted eye's outline is traced from the
  texture and fitted with a smooth almond. A thin copy of the face's own
  surface closes over it from the top, with a dark lash line at its edge.
  It is skinned like the face under it, so it stays on the eye when the
  head and neck turn.
- **Eyelids on the hero:** small lids over her eye meshes, as on the
  residents.
- **The mouth opening:** a dark mouth with a hint of teeth, skinned like
  the lower lip, that opens with the jaw.
- **Shading:** the hero's model is not changed: her face moves only while
  playing.

**Limits:** on low-detail scans (Zia) the shapes are gentler, because
there are fewer points in the face to move. The eye whites and irises are
painted on, so the eyes themselves don't look around.

## Fighting (`js/06f-fight.js`)

Hand-to-hand fights with the people of the city, with no weapons and no
blood.

**You — the 🎮 fight pad (`js/06j-fightpad.js`):** four round buttons laid
out like a controller: **Y** on top, **X** left, **B** right, **A** at the
bottom (keys Q = A, R = B, C = X, V = Y; a real gamepad's A B X Y work
too). Each button does whatever you give it, per character (⚙ in the
pad's corner, the load window, or 🎞 in the Cast panel):
- the game's own moves: 👊 Punch combo (jab, cross, hook, then a kick on
  repeated presses), Jab, Cross, Hook, 🦵 Kick, 🛡 Block (hold);
- any of the character's own animations (a Mixamo "Punching", "Kick",
  "Block"…): it plays, and the hit lands part-way through. One whose name
  says block / guard is held like Block.
- Defaults: A = Punch combo, B = Kick, X = Block, Y = Hook. A loaded
  model's punch, kick and block clips are picked for you when their names
  say so. Saved per character (`lvs-fightpad-<id>`).
- **🔥 Combos:** a run of quick presses (each within 0.7 s of the last)
  ends in a finishing move that hits 1.6× harder instead of the last
  button's own move: A A Y → Hook, X B → Kick, B B A → Cross by default
  (a model's spin / flying / special clip takes the first one). Add, change
  or remove them in ⚙; any game move or the character's clip can finish.
- You turn to face whoever is in front of you.
- **Block:** hits from the front do a fifth of the damage, and you move
  slowly while guarding.
- **Health:** the bar under the minimap. It refills once nobody has hit
  you for six seconds, and the screen edges flash red when you're hit.
- **Knocked out:** you wake up at City Hospital (₹100 bill). If the police
  put you down, you wake up at the police station with a ₹250 fine. Your
  wanted level is cleared either way.

**How people react:**
- **Adults** fight back or run away shouting for help, depending on how
  brave they are. Fighters close in, hold a guard and throw jabs,
  crosses and the odd kick.
- **Elders** always get away.
- **Family** members nearby step in to defend them ("Hey! Leave Nisha
  alone!"). Bystanders shout, keep away, and now and then one stands up
  to you.
- **Children** are never part of a fight. Punches pass them by, and they
  run away from any fight nearby.
- **Knocked out:** people lie dazed for a few seconds, get up and leave,
  then go back to their day. A health bar shows over anyone you're
  fighting.
- **Police:** hitting people raises your wanted level, and knocking someone
  out raises it again. On-duty officers from the police station run to
  stop you. They are tougher and hit harder, and the wanted level doesn't
  cool down while a fight is going on.
- **Street pedestrians** stagger, run away and can be knocked over, but
  they don't fight back.

**Animation:** the fight poses are clips for the animator, like the daily
life poses. The arms are aimed in body space afterwards (elbow forward,
forearm up to the chin for the guard), so the guard, punches and block
look right on every rig, including models rigged from a T-pose. The forearm
and fist are also turned so the palm faces the right way: in towards the face
on guard and block, and down (knuckles forward) when a punch lands.

## Hands, fingers and feet

Every rigged character (the hero, Zia, Ria, Anya and any model you load)
now has 16 more bones, built automatically on top of the 13 core bones:

| Bone | Parent | Where it goes |
|---|---|---|
| L/R Hand | forearm | the wrist, found 17.5 cm back from the fingertips |
| L/R Fingers | hand | the knuckles, 45% along the hand |
| L/R Thumb | hand | the base of the thumb, found as the part of the palm that sticks out furthest, forward or up |
| L/R Foot | shin | the ankle |
| L/R Toes | foot | the ball of the foot, 70% of the way to the toe tip |
| L/R Fingers 2 | Fingers | the middle finger joints, 45% along the fingers |
| L/R Fingers 3 | Fingers 2 | the end finger joints, 75% along the fingers |
| L/R Thumb 2 | Thumb | halfway along the thumb |

- **Weights:** the forearm and shin weights are split onto these bones by
  where each vertex sits, so the painting tools still work on the core bones
  and the split follows your paint.
- **Fingers:** the rig measures which way each palm faces, so the fingers
  curl into the palm in any rest pose (T-pose, A-pose, or arms down). Each
  finger bends at three joints (knuckle, middle, end) and the thumb at two,
  so a curl closes into a real fist instead of folding a flat paddle. The
  hands rest slightly curled when idle and close to a fist when sprinting,
  fighting and blocking.
- **Feet:** the feet stay close to flat through the stride, and the toes bend
  at push-off.
- **Rig Studio:** step 1 shows the hand, finger, thumb, foot and toe bones as
  small green markers joined by thin lines (in both the bind view and the
  Rest Pose View). They follow the joint pins and can't be dragged; tap one
  to see which part of the body it moves. Step 1 paints only the core and
  extra bones; the hand and foot bones take their share from the forearm and
  shin. Step 2 (Rest Pose) lists all of the new bones and mirrors them
  left/right. Extra bones are now numbered from 29. Saved rigs from before
  this change are moved over automatically.
- **Mocap clips:** a clip can drive these channels directly with `handL`,
  `fingL`, `thumbL`, `footLX` and `toesLX`, and the same names with R.

- **Scanned bodies with fused fingers (Zia, Ria, most AI scans):** the
  fingers can't be told apart on the mesh, so the hand folds like a mitten.
  The knuckle, middle and end joints sit further out (53%, 75% and 88.5%
  of the hand) and the skin blends over a wider band at each joint. The
  fold is a little gentler, so the fist closes round with the knuckles
  forward instead of tearing at the fingertips. Models with painted
  weights (the hero) and models with their own skeleton (Anya) keep their
  own hands.

## Models with their own animations

**🎥 Your MoCap wins:** a clip you capture in 🎬 MoCap for Walk, Run, Idle,
Jump or Emote now plays on a model with its own (Mixamo) animations too:
before, the model's own clip always took over. Reset the MoCap slot to
go back to the model's clip.

**🎞 In 🤝 Action Studio:** every animation the model came with can be an
action ("🎞 This model's own animations": pick one, or ➕ Add them all).
It plays on the model's own bones, and events (grab, pin to the palm,
reactions, 💬 say) work the same, so it can go on the A/B/X/Y pad, in the
🎬 menu or as a button.

A model that arrives with its own skeleton and clips (for example a
Mixamo-rigged GLB, such as Anya's) plays those clips in the game. The
game still builds its own rig on the body, so clothes, daily-life poses,
fights, talking faces and the Rig Studio all keep working; each frame, every
game bone (fingers and thumbs included) copies how the matching bone in the
model's own skeleton has turned.

| Game mode | Clip used (first name that matches) |
|---|---|
| idle | Idle, Breathing (otherwise the game's own standing pose) |
| walk | Walking_Woman, then any Walk |
| sprint | Run, Sprint, Jog |
| jump | Jump |
| emote (E) | Dance, Wave, Cheer |

These are only the first guesses: the load window (and 🎞 in the Cast
panel) lets you pick any clip for each mode, and the rest become 🎬 Actions.

The model's own skeleton also sets up the game rig:

- **Joints:** hips, spine, neck, collarbones, shoulders, elbows, wrists, hip
  joints, knees, ankles, knuckles, finger joints, thumb joints and toes sit
  where the model's skeleton has them, not where the automatic rigger guesses.
- **Skin weights:** the model's own weights are moved onto the game bones
  (all four fingers onto the finger bones, neck and head onto the head), so
  the whole head and neck turn together and the shoulders keep their shape.
  The Rig Studio shows these same weights in step 1 (colours, tapping a
  part, Flood/Grow/Shrink), so step 1, the Rest Pose step and the game all
  agree. Painting works on top of them: a painted bone's share goes up or
  down, and the model's own split inside that bone (for example the blend
  across the knee, or the hand's own bones) is kept.
- **Spine:** a Mixamo spine (Spine, Spine1, Spine2) gets all three game
  spine joints, so the chest bends and twists the way the clips do. Head
  and collarbones hang from the top one. The studios treat the three as
  one "Spine" part for colours and painting.
- **Fingers:** the index, ring and little fingers get their own three joints
  each (on top of the fixed finger bones, which the middle finger uses), so
  every finger bends where it really bends.
- **Palms:** if the model's rest pose has the palms facing forward, the
  game's own poses turn them to face down (half in the forearm, half at the
  wrist), so arms hang with palms in. The model's own clips are unchanged.
- **Fists:** the curl axes come from the skeleton (knuckle line and palm
  side), and the thumb turns across the fingers, so a fist closes properly.

Anything else (sitting, sleeping, fighting, jumping) uses the game's own
poses. The hips keep the clip's bounce and sway but not its forward travel,
so the character stays where the game moves it. The Rig Studio and MoCap
studio previews ignore these clips, so they still show the rest pose and your
recorded clips. Anya's clips: Walking_Woman (walk), Running (sprint) and
All_Night_Dance (emote); her Alert clip is a crouched ready stance, so she
stands in the game's own relaxed pose.

## Rig Studio and MoCap studio controls

All the studios open from one **🎛 Studios** button at the top of the game's
right-hand column: 🦴 Re-Rig, 🧍 Rest Pose (both for a loaded or cast 3D
character), 🎬 MoCap, 👠 Fashion Studio and 🎭 Face Studio. The column's
buttons (Studios, Outfit, Edit, Cast, Minds, Face) show only while
playing, never on the title screen or inside the Rig and MoCap studios.

- Outfit / Edit / Minds float only on the game screen; they no longer cover
  the studios' zoom bar.
- Camera (both studios): drag to turn left/right and tilt up/down; **Top**
  and **Bottom** views; two fingers pinch-zoom (up to 8x, centred on the
  fingers) and move the view; mouse wheel zooms at the cursor; right/middle
  or Shift-drag moves; **✋ Move** makes one finger move the view. **Fit**
  resets zoom and position.
- Weight painting: a soft brush (Brush size + Strength, with falloff) and a
  ring cursor on the skin. Painting a bone takes weight from the other bones
  in proportion; erasing gives it back to the bones that share the vertex,
  or to the parent. **Paint both sides** mirrors each stroke onto the
  opposite bone, **↶ Undo** (or Ctrl+Z) steps back, and tapping the body
  picks the bone that really owns that spot (from the model's own weights).
  Flood, Grow and Shrink also use the real weights now. Joint pins step aside
  while Paint or Erase is on, so strokes can't grab them.
- **🧍 Rest Pose View** (on by default): step 1 shows the model standing in
  the rest pose from step 2, the same pose the game uses (arms lowered,
  stance set). The armpits, inner arms, flanks and crotch can be reached and
  painted there. After every stroke the mesh is re-posed with the new
  weights (about 0.1 s for a 50k-vertex model), so a stretched underarm is
  seen and fixed straight away. Taps and strokes on the posed body map back
  to the bind mesh. **Paint both sides** mirrors through the bind pose. Turn
  the view off to drag joint pins.
- **Rest Pose sliders (step 2)** now turn each part around its own joint
  axes instead of fixed world axes, so a pose looks the same whether the
  model was built in a T-pose, an A-pose or with arms down:
  - **Bend** folds the joint: +90 on a forearm lifts it forward and up,
    -60 on a shin bends the knee back.
  - **Twist** rolls the part along its length (palm up/down).
  - **Side** swings it away from the body: + on a thigh opens a split,
    + on an arm raises it out to the side.
  - With **Mirror** on, the other side gets the same Bend and Side, with
    the Twist reversed.
  - Parts saved with the old Pitch/Yaw/Roll sliders keep their pose until
    you move one of their sliders, which starts that part again from zero.
  - The rest pose changes the game's own poses (idle, fighting, the base
    under procedural moves). Models that play their own walk, run and dance
    clips (Anya) follow those clips while walking, running and dancing.
  - A rest pose saved for a model with its own skeleton is now kept on
    reload; before, it was reset each time.
- **Chains of extra bones** (tails, ponytails, braids, a dupatta end):
  select an extra bone and tap **Add Extra Bone** again. The new bone starts
  at the selected bone's tip and hangs off it, like a forearm off an upper
  arm. Bending the first bone in Rest Pose carries the whole chain; bending
  a later one moves only that part onwards.
  - The skin is shared out along the chain, with a soft blend at each joint,
    instead of going to whichever capsule is nearest.
  - Dragging a tip pin drags the next bone's root with it, so the links stay
    joined.
  - Deleting a link hands its children to its parent.
  - In Rest Pose, an extra bone's **Bend** turns it towards the body's
    front, or upwards for a bone that already points forward or back.
    Negative values turn it the other way.

- Auto-weights for imported models (tested on three AI-generated scans: slim,
  average and full-figured):
  - An armpit crease plane, along the bisector of the upper arm and the
    body's side, splits arm from chest with a soft blend. Chest and breast
    skin under the arm no longer tears when the arm is lowered.
  - Everything below the knees belongs to a leg. Splayed toes used to drop
    to the Hips, leaving a sliver on the ground while walking.
  - Hair buns above the neck follow the head.
  - The rigger finds how far each arm can hang before it sinks into the
    waist and hips, and fuller figures keep their arms just clear of the
    body.
  - Models built in a wide A-stance (over about 9° per leg) are brought to
    a natural stance. Upright legs reach lower, so the hips are raised by
    exactly what the soles sank (measured once per character), and her
    bare feet and toes stand on the ground instead of in it.
  - A character's own clips (e.g. Anya's walk) are grounded the same way:
    once per clip, the hips are moved so her soles touch the ground at
    their lowest point in the loop.
  - The bundled hero has hand-made weights, and her arm drop and stance are
    unchanged.

## Motion capture from video

- Pose detection gets real pixels: up to 640 px, cropped around the person
  after the first frame (the old code used the 160x100 preview), the full
  pose model (lite as a fallback), and 20 samples per second.
- The retargeter works in the walker's own body frame, so camera angle
  doesn't matter. Each bone is measured relative to its parent, and the clip
  now carries hip sway, bounce, roll and twist; shoulder counter-twist and
  tilt; head turn and nod; and leg crossing (thigh Z), so catwalk steps that
  land on one line survive.
- Walks are found from the alternating ankle heights. Every stride in the
  video is folded into one averaged stride, which loops without a hitch and
  plays at the real cadence. Straight-on footage gives poor depth, so there
  the forward/back swing is rebuilt on the measured rhythm and stride length
  while sideways detail stays measured. From the side it is the other way
  round.
- Leg clearance: catwalk footage puts each foot on, or past, the centre
  line. Copied straight onto a body with real thighs and calves, the
  swinging shin would pass through the standing one. The rigger measures
  the model's inner leg thickness at the knee, calf and ankle. Each frame,
  where the legs pass each other, the animator turns the thighs outward
  just enough to keep that clearance, mostly the swinging leg. Feet still
  land near one line.

## Fast loading on phones

- The total download dropped from about 42 MB to about 18 MB. The hero went
  from 13 MB to 1 MB. The crowd's walk/run/idle clips went from 6.5 MB of FBX
  to 184 KB of gzipped three.js JSON. Faces are now 1024 px, ground normal maps
  512 px, and tree and AC-unit textures were shrunk, with the tree mesh quantized.
- Ground textures swap in only once all three maps have arrived, so the
  ground never renders black while it loads.
- Trees and street props wait until the hero is in (or 8 s), so the ground,
  sky and hero get the bandwidth first.
- `sw.js` caches models and textures on the device (refreshed in the
  background) and the pinned three.js builds, so a second visit is instant.
- A "Loading city n/N" pill shows progress and hides itself when done.

### Asset credits

| Asset | Source | Licence |
|---|---|---|
| Sky HDRI, asphalt, pavers, plaster, sand, concrete textures | [Poly Haven](https://polyhaven.com) | CC0 |
| Nature scans (`assets/nature/`): damp beach sand, leafy grass, forest floor, rock face, coastal rocks, palm and brown bark (`tools/fetch-nature.mjs`) | [Poly Haven](https://polyhaven.com) | CC0 |
| Palm, coconut, woodland, tropical, meadow grass, grass cluster and sod models (`assets/veg/`) | Supplied by the project owner | Their own |
| Tree (`island_tree_02`), AC unit, roller shutter, bench, utility box, manhole cover | [Poly Haven](https://polyhaven.com) | CC0 |
| People (`assets/people/`) | Microsoft Rocketbox avatar library | MIT |
| District residents (`assets/people/base/`) | MakeHuman base mesh and targets | CC0 |
| Naina and Zara, with their hair (`assets/people/women/`) | Supplied by the project owner (prepared by `tools/prepare-women.mjs`) | Their own |
| Hero base mesh, morph targets, eyes (`assets/hero.glb`) | [MakeHuman](https://github.com/makehumancommunity/makehuman) | CC0 |
| Zia and Ria (`assets/zia.glb`, `assets/ria.glb`) | The user's own uploaded scans (Rodin), simplified to 50% with 1024 px textures | the user's |
| Black bra and panty (`assets/clothes/black_bra.glb`, `black_panty.glb`) | The user's own uploads, textures re-packed to 1024 px JPEG | the user's |
| Ferry (`assets/world/ferry.glb`, "Low Poly Rust Ferry") | The user's own upload, textures re-packed to 1024 px | the user's |
| Islands, temple, auto-rickshaw (`assets/world/island.glb`, `temple.glb`, `auto.glb`) | The user's own uploads (Meshy AI), textures re-packed to 256–2048 px JPEG | the user's |
| City bus, Mumbai Police jeep, LIC headquarters, business tower, fuel station (`assets/world/bus.glb`, `police.glb`, `lic.glb`, `business.glb`, `fuel.glb`) | The user's own uploads | the user's |

All Poly Haven files were downsized (textures to 512–1024 px, meshes
simplified with gltf-transform) for mobile.

## The cast: Zia and Ria (`js/06c-cast.js`)

Two more women share the city with the hero. Both are bare base bodies,
built from the user's scans, so the wardrobe can dress and undress them
just like the hero:

| | Height | Starts in | Model |
|---|---|---|---|
| **Zia** | 1.57 m | Campus | `assets/zia.glb` (the petite scan) |
| **Ria** | 1.66 m | Linen day | `assets/ria.glb` (the taller scan) |
| **Anya** | 1.63 m | Silk saree | `assets/anya.glb` (T-pose scan) |

Each has her own wardrobe (outfits tagged `who: "zia"` / `who: "ria"` in
`js/05b-wardrobe.js`):

- **Zia:** Campus, Sunny skirt, Gym crop, Sundress, Mom jeans, Swim (teal).
- **Ria:** Linen day, Power suit, Evening black, Weekend, Wrap midi, Swim (black).
- **Anya:** Silk saree, Cotton saree, Kurti & palazzo, Denim & white, Silk maxi, Studio fit, Swim (coral).

A saree is a cropped blouse, a full-length skirt and a `sash` piece (the
pallu): a band from the left shoulder across the front to the right hip,
falling straight down the back.

The hero and characters you add use the original nine. Outfits made from
photos are available to everyone.

(The hero is 1.65 m.) They load after the hero is ready and roam the city
freely: no family, no routine, no goals. They stroll up and down the
footpaths (or around where they were left) and pause now and then.

### 👥 Cast panel

The **👥 Cast** button (game screen) lists everyone in the game.

**🎭 3D characters (top):** the hero, Zia, Ria, Anya and every model you
loaded. **Play** switches to that character; the one you leave roams on
from where you stood, in her own clothes. 🎞 edits a loaded model's
animations and 🗑 removes it. Each character remembers her own outfit
(`lvs-outfit-name-zia` and so on), and the choice of character is
remembered too (`lvs-active-char`). You can't switch while in a car.

**➕ Load 3D / 🔗 From URL** live here now (the HUD buttons are gone; the
title screen still has them and opens this same window). Take a .glb,
.gltf, .fbx or .obj, for example a Meshy model with a Mixamo rig:

- **Its rig is kept.** The model's own skeleton (the full Mixamo chain:
  Hips, Spine, Spine1, Spine2, Neck, Head, the shoulders, arms, legs, toes
  and all finger joints) and its own skin weights are used as they are.
  The window tells you how many bones and animations it found. Mixamo,
  FBX (`mixamorigHips`) and Meshy (`Spine01`, `neck`) names are all
  recognised. A model without a skeleton is auto-rigged as before.
- **🎞 Animations:** pick which of the model's clips replace the game's
  own for **Idle, Walk, Run, Jump and Emote** (the best match for each is
  preselected; "— the game's own —" keeps ours). Every other clip becomes
  an extra action.
- Set its name, height and whether it is a bare body the wardrobe dresses,
  then **Add to the city** or **Add & play**.

Loaded characters are saved in the browser (IndexedDB), with their
animation choices (`lvs-clipmap-<id>`), and come back on your next visit.
The old "put your character in the city" (taking over a crowd member)
is gone: loaded characters are their own people.

**🎬 Actions** (the fight pad's top-left corner, key **G**): the extra clips of the
character you play. Tap one to play it; it loops until you move.

**🏘 City residents (below):** the residents of the district, by family,
with what each is doing right now (this replaces the old 🏘 People
button; the clock speed and 🔊 Voices are here too). Tap someone to open:

- **👁 Watch:** the camera goes to that resident and follows them, indoors
  too, while they go about their day. Move to stop watching.
- **🎮 Play:** you become that resident and live their day. The goal pill
  at the top shows where they should be now and what's next ("🎯 Go to
  work · 17:30: come home"). Reach the marker to do it (+$15 for a real
  trip). When you switch to anyone else, the resident carries on by
  themselves.
- **🔁 Swap:** put that resident in any free 3D character's body, with the
  character's rig, weights, skills and animations. The resident keeps
  their mind and routine; the character stops roaming meanwhile.
  **↩ Own body** gives the body back. Swaps are remembered (`lvs-swaps`).
  The picker lists every 3D character: the one you play (you then go on
  as the resident, in that body) and ones living in another resident
  (they move over). The resident you're playing can be swapped too.


**Left undressed?** You might stop playing a 3D character (swap to someone else)
while they have no clothes on, or only underwear. They notice within a few
seconds and react in character, by a personality of their own: a shy one
hurries, embarrassed; a bold one shrugs it off. Then they walk home to put their
outfit back on: the one they last wore, else their own default. Clothes only go
on at home. Home is the place they're given (the 🏠 home line in 👥 Cast), else
the nearest free house or flat. The way there is worked out over the real walls,
so they get in from the seafront or the road (`dressLeftBodies` and `gridPath`,
js/06c-cast.js). On the way, residents and the other 3D characters who see them
react: family scolds, kids giggle, the bold laugh, others tell them to cover up
(`witnessBare`, js/06l-react.js, and `onlookers`, js/06c-cast.js).

Residents do the same at home (js/06l-react.js). If nothing in their wardrobe
fits the body they're in, they put on any proper outfit that body has. They
never stand on the TV spot trying to dress forever: after three tries they get
on with their day.

### 👀 Street reactions (`js/06l-react.js`)

People react to what they see you do, without being spoken to:

- **What they notice:** you with no clothes on (a bare body with the
  outfit taken off) or only underwear, lying knocked out, the police
  chasing you, or tearing past in a car. Not at home when you play a
  resident: undressed at home is fine.
- **Residents** within sight shout a line (speech bubble; spoken if 🔊
  Voices is set to everyone), stop their chat, and may act: timid ones
  hurry off, a police officer stops you (you're wanted), some phone the
  police. **Passers-by** get a line in their thought bubble, may back
  off, and remember it; police on foot step in.
- **A resident you leave undressed** (you played her and took her clothes
  off, then switched to someone else) knows it: out in the street she
  notices, says so (embarrassed, or not bothered at all; in her own words
  with an AI brain), heads straight home and gets dressed in her own
  clothes. Everyone she passes reacts to her as they would to you (her
  family by name: "Hai Ram, Priya! Get inside and get dressed!"), and
  brained neighbours remember and gossip about it. Getting dressed becomes her
  first goal ("hurrying home to get dressed" on her card) until she's done;
  clothes only go on at home. This works in a swapped body too (a resident
  living in Anya's body puts Anya's outfit back on). Left undressed at home,
  she simply gets dressed. Until she's dressed nothing sends her out again
  (no errand, shift or plan of her AI brain: any of them becomes "stay
  home"). If nothing fits the body she's in, a borrowed body goes back to
  its owner and she's in her own, dressed; otherwise she stays in ("staying
  in: nothing that fits to wear") and tries again every so often. A child is
  never described to the AI as naked; their reactions are scripted only.
- **People who know you say hello** as you pass: your family and
  neighbours when you play a resident ("Papa!", "Arre Sunil bhai! Kaise
  ho?"), and anyone you've talked to before ("Arre, you again!").
- **With AI brains on**, brained residents make up their own reaction or
  greeting (an open mind: greet, tease, ask, worry, gossip, scold, ignore),
  spoken in their AI voice, and now and then react to whatever they notice
  about you. To keep requests (billed to your key) down: one AI reaction
  every 15 s at most, a glance every 45 s, each resident about once a
  minute or two; everyone else uses the scripted lines.

### 🎭 Moves and gestures (`js/06m-gestures.js`)

Residents use their bodies, not just their words:

- **Built-in moves:** wave, namaste, point, clap, shrug, laugh, cry,
  facepalm, cheer, dance, bow, cross arms, hands on hips, beckon, thumbs
  up, stretch, think, nod, shake head, jump, sit on the ground.
- **With someone:** hug, handshake, high five, pat on the back, push. The
  one who starts walks up to the other and both play their half (a push
  shoves the other back a step, and they complain). Children outside the
  family only get a high five or a handshake.
- **Without AI:** they gesture in their chats (a namaste for a greeting, a
  laugh at a joke, a shrug at a question), wave when they greet you, and
  point, laugh or facepalm at a street spectacle.
- **With AI brains on:** in a talk and in a street reaction the model picks
  a `move` (and who it's `with`: you, or a resident within 15 m by name).
- **Learning new moves:** if a resident wants a move nobody has yet
  ("salute", "bhangra", "air guitar"), Gemini is asked for its keyframes,
  pose by pose, on the animator's joints. They're checked (known joints
  only, each clamped to a safe range, 2–8 frames, 0.6–6 s) and kept in
  this browser (`lvs-gestures-learned`), so every resident can use it from
  then on. 🤖 AI brains → 🎭 lists the learned moves; ✕ deletes one.
  Romantic or sexual moves can't be learned this way.

### 💞 Feelings, love and kisses

Every brained resident keeps how they feel about each person they know:
**affection** (−1…1) and **attraction** (0…1). Talks and street
reactions update it (the model says how the moment made them feel); the
prompt tells them how they feel ("you like them, and you're attracted to
them"), and 💞 on their card shows the strongest feelings.

That's how a resident knows they've fallen for someone, and how they know
whether the other feels the same. A **kiss** is a move done with someone,
and the code (not the model) decides when it's allowed:

- **Only between two adults who aren't related.** Attraction to a child or
  to family is always 0, whatever the model answers; a married couple
  starts in love and may kiss.
- **Both must feel it:** a resident kisses another only if they're in love
  (≥ 0.6) and the other is attracted back (≥ 0.5). One-sided feelings
  never become a kiss.
- **You:** only while you play an adult resident who isn't their family,
  and only if they're in love with you (or you're their spouse). A visiting
  character's age isn't known, so nobody kisses a visitor.
- A kiss can't be played alone or learned as a new move.

- **🚶 Approach:** your character walks over to that resident by
  themselves: out of the building you're in, along the streets, in at
  their door and to their room. Long trips are run, it walks round
  poles, stalls and trees in the way, and it follows them if they move.
  It stops next to them, facing them ("T to talk"). Move to take over.

### 💞 Relations: two people side by side (`js/06o-relations.js`)

👥 Cast → **💞 Relations** opens two square panels side by side. Pick a
person in each; each square shows how *that* person feels about the
other, out of 100:

| Stat | Meaning |
|---|---|
| 😊 Happy | how much they enjoy the other's company |
| 😠 Anger | how cross they are with them |
| 🤝 Trust | how much they rely on them |
| ❤️ Love | warmth and care (family love counts) |
| 🔥 Attraction | **only between two adults who aren't family** (a married couple can) |
| 😨 Fear | how much they want to keep away |

- **Attraction is locked at 0 🔒** for any pair with a child, and for
  family. The code enforces it on every read, write, slider and rule;
  the attraction slider and the "kiss" move don't even appear for such a pair.
- Drag a bar to set a stat. Stats also move on their own: time together
  calms anger and fear and builds happiness and trust. A hug, handshake or
  high five warms both people; a push angers the one pushed. If you, playing
  a resident, hit someone, they become angry with you and afraid of you.
  The AI brain's affection and attraction stay in step with these stats.
- **🔮 What they'll likely do** lists the likeliest next things with a chance
  for each: argue, keep away, hug, chat and laugh, shake hands, play
  together (children), look after each other (family), and only for two
  grown-ups who aren't family: flirt, go on a date, a kiss. ▶ makes it happen
  now. When the two are close, the likeliest thing sometimes happens by
  itself. No grown-up ever pushes a child.
- **⚡ When a feeling passes a line**: rules like "when Asha feels anger above
  70% within 3 m → push" or "when either feels happy above 60% → hug". A
  rule can play a move together, a solo gesture, or one of your own 🎬
  Action Studio actions (that one only when you play one of the two).
  Attraction rules can only be made for two adults who aren't family.
- **Soft Parts events**: in Rig Studio → 🫧 Soft Parts, a part's "Shape change
  during" can be a feeling (happy, angry, love, attracted, scared) with a
  threshold. It follows the strongest such feeling the person holds towards
  anyone within 8 m. Soft parts exist only on grown-up bodies.

- **✏️ Edit feelings:** turns the bars into sliders, each with − and +
  buttons (5 at a time), to set by hand how each feels about the other.
  **Moments** change both sides at once, the way a real event would: 😊 a
  good time, 🎁 a gift, 🤝 help, 💢 an argument, 💔 a betrayal, 😨 a threat,
  🕊 make up (hover a moment to see what it does). The predictions and the
  rules react straight away.

Saved in `localStorage` (`lvs-relations`, `lvs-rel-rules`).

### 🧺 At ease undressed (comfort)

Every adult has a comfort level: where, and with whom, they're at ease with
no clothes on.

- **Only in the bath:** they always stay dressed otherwise.
- **Alone at home**
- **At home with my husband or wife**
- **At home with the adults I live with**

With an AI brain, the personality picks it; ✏️ Edit mind → 🧺 changes it,
and the card shows it. Without one, each adult has a fixed level (half of
them "only in the bath").

- **At night** (after 21:30) an adult at ease may undress at home to relax
  or for bed. In an AI talk they can also choose to (`undress`, and
  `get_dressed`), but only when the code agrees.
- **The code checks, not the model:** at home only; nobody awake within
  12 m who isn't on their list; you count as the resident you're playing,
  and a visiting character never does; **never with a child anywhere in
  the house**.
- **They cover up** the moment that stops being true: someone else comes
  in (they say so: "Knock first, na!"), they head out, or it's daytime
  again.
- It changes nothing else: being undressed together doesn't affect
  feelings or the kiss rules.
- **Children never undress.** They wash at the basin instead of a bath.
  While you play a child, the 👗 Outfit panel won't take their clothes off
  (or put them in only underwear), and the Fashion Studio stays closed.

### 🤖 AI brains (`js/06k-brain.js`, optional)

With your own Gemini API key (from Google AI Studio), residents get a mind
written by Google's Gemini models. Open **👥 Cast → 🏘 City residents →
🤖 AI brains**, paste the key and Save. The key is kept only in this
browser (`lvs-ai-key`) and only ever sent to Google's Gemini API
(`generativelanguage.googleapis.com`); 🗑 removes it. Without a key the
game works as before (scripted talk, the browser's voices).

- **A profile per resident**, made when you first talk to them, watch or
  play them, or tap **🤖 Give … a brain** in their Cast row: personality,
  traits, how they speak, likes, dislikes, a dream, bravery, chattiness,
  whether they're an early bird, and one of Gemini's voices to suit them.
  **↻ New** makes another.
- **Their day:** each game day they decide what they mean to do (an
  intention, shown in the Cast list and when you play them) and how they
  spend their free morning and evening (errands, visits, the park, home).
  Their routine follows it, and their bravery decides whether they fight
  back or run.
- **Talking (T):** type anything (or 🎤 speak, where the browser can) or
  tap one of the suggested replies. They answer in character, knowing the
  time, what they're doing, where their family is, who you are (when you
  play a resident: their husband, their daughter, a neighbour…) and what
  you said before. An answer can come with an action: they walk off, go
  home, start a fight, run away, call the police on you, or go and change.
- **What they notice:** brained residents see and hear what happens near
  them, and remember it for a day: fights (who hit whom, who was knocked
  out), cars getting taken or racing past, the police coming after you, and
  what people say and shout within earshot (group chats, your talks with
  someone else). Through a wall or while asleep they only hear loud things.
  When you talk to them they also look around: where they are, the light,
  who is near them and what those people are doing and wearing (colours and
  garments), passers-by, traffic, police jeeps and the helicopter, and you:
  your clothes (or that you have none on, or only underwear, on a bare
  body), whether you're driving, running, hurt, fighting or wanted,
  and whether you've changed clothes since they last saw you. Family members
  pass on what they saw ("Nisha told you…"). It all goes into the same
  request, so it costs no extra calls. Their Cast row shows **👁 Noticed**.
- **Themselves:** each message also tells them about themselves: what
  they're wearing, the clothes they own, how they feel (hurt, sore from a
  fight, sleepy, today's mood) and their own recent private thoughts. Each
  answer comes with a private **💭 thought** (shown in the talk box and their
  Cast row) that they remember.
- **Their clothes:** their daily plan picks what they put on in the morning
  and change into in the evening (from their kind's outfits; a police
  officer or doctor wears the uniform at work). When they're at home and
  awake they change into it, and anyone nearby notices. In a talk they can
  decide to go home and change (`change_clothes`), e.g. if you ask them to.
  Cast row: **👗 Today**.
- **🪞 Know they're in a game** (setting, off by default): they know
  they're characters in a video game whose thoughts come from an AI, and
  can think and talk about it. Off: they stay real people in their town.
- **🛡 Safety filter** (setting, **off by default**): *standard* keeps
  talk family-friendly. *Off (mature)* sets Gemini's adjustable safety filters to `OFF`
  (`BLOCK_NONE` on models that don't take `OFF`) and lets residents swear,
  argue, flirt between adults and think dark thoughts. The same settings go
  with voice requests (dropped if a voice model refuses them). Google's own core
  limits can't be switched off by any app, and children always stay
  children. When Gemini refuses anyway, the talk falls back to the scripted
  lines and the reason shows as the last error.
- **Ending a talk** (their action, or Goodbye) waits until their last line
  has been spoken in full. When *they* decide to walk off (shocked,
  disgusted, fed up), the box stays open about 7 s more ("🚶 Priya is about
  to walk off — say something to stop her"): answer and they listen and
  decide again; say nothing and off they go. Calling the police doesn't end
  the talk either, so they can keep telling you off. Being disgusted no
  longer means leaving: the model is told it may stay, scold and argue.
- **Undressed:** a resident with no clothes on (or half dressed) knows it
  and reacts in their own way; others see it too.
- **Voice lines** are sent to the voice model as the bare words, with no
  direction in front (some voice models read a direction aloud).
- **Voices:** their lines are spoken by Gemini's text-to-speech model in
  their own voice (🔊 AI voices on/off), or by the browser's voices if that
  fails. The usual 🔊 Voices setting still applies.
- **Models:** text `gemini-flash-latest` (then `gemini-2.5-flash`,
  `gemini-flash-lite-latest`), voice `gemini-3.8-flash-lite-tts` (then
  `gemini-3.8-flash-tts`, `gemini-2.5-flash-preview-tts`). Under *Models*
  you can name others; one that isn't available is skipped. 🧪 Test checks
  the key. Each conversation turn and each spoken line is a request
  billed to your key.
- **✏️ Edit mind** (their Cast row): their personality, traits, 🎯 goals
  in life (new: they work towards them every day; used in plans, talks and
  reactions), dream, today's intention, 🧠 memories, 💬 thoughts, and what
  they saw and heard (delete a line to make them forget it, add one to
  make them "remember" it). 💾 Save keeps it for good (in this browser);
  🧽 Forget talks clears your conversations. **↻ New personality** makes
  a new profile but keeps their memories, thoughts, goals and what they
  saw.
  Also editable: how they speak, likes, dislikes, a 🦁 bravery slider (fight
  back or run) and a 💬 chattiness slider. Every edit is used at once: it
  goes into the AI's prompt for talks (tested: the edited personality,
  goals, memories, likes, way of speaking and bravery all reach it) and
  into the next day's plan. The last 20 exchanges are kept.
- Kept per resident: `lvs-brain-<id>` (profile, today's plan, the last
  exchanges and a few things they remember about you).

**Studios, Outfit and Edit for residents.** Everyone of a kind (man,
woman, boy, girl) shares one body mesh and one set of outfit meshes, so a
change to one would change them all. While you play a resident, the first
studio you open from 🎛 Studios (Re-Rig, Rest Pose, Fashion, Face) or the
👗 Outfit button gives them **a body of their own**: their kind's base
body, rigged the same way, in their own skin and hair colours, with their
kind's outfits (in the colours they wear) as their wardrobe. From then on
everything works as for the hero and only changes them:

- Re-Rig and Rest Pose save to `lvs-rig-res-<id>`, outfits to
  `lvs-outfit-name-res-<id>`, Fashion Studio looks to `lvs-look-res-<id>`.
- They keep the body while they live on their own (marked "· own look" in
  the Cast list) and on later visits (`lvs-res-own`).
- **↺ Reset look** (in their Cast row) puts them back in the shared body
  and clears those settings.
- Face Studio tuning is stored per body mesh, so it still applies to
  everyone with the same base body.
- A resident swapped into a 3D character's body edits that character.

The 🛠 **Edit** tool can now pick residents too (colour and size, as for
other moving people), remembered per resident (`res<id>` in
`lvs-edits-v1`). Hidden people and objects (indoors, lifted roofs) can't
be picked through walls any more.

**Rig settings are saved per character.** Whatever you set in the Rig
Studio (joints, rest pose, painted weights, extra bones) is saved for the
character you're playing: `lvs-rig-hero`, `lvs-rig-zia`, `lvs-rig-ria` and
`lvs-rig-<id>` for added characters. It's used every time she loads, as a
player or as an NPC.

To change who is who, edit `DEFS` at the top of `js/06c-cast.js` (file,
name, height and starting outfit).

**Which NPCs can change clothes?** Only the hero, Zia and Ria. The crowd
are Rocketbox avatars whose clothes are part of the mesh and texture.
There is no bare body under them, so they can't be re-dressed.

## 🏛 Society (`js/06p-society.js`)

The **🏛 Society** button opens five tabs. Everything is saved
(`lvs-society`) and comes back on the next visit.

| Tab | What it does |
|---|---|
| 🏢 **Jobs** | **➕ New job**: a name and icon, a **building** (any shop, the hospital, school, police station or a home — **📍 Nearest to me** picks the one you're at), a **floor**, the **hours** and the **wage** (₹/hour). Tick the people who do it. They go there on its hours, work there, and are paid for it. One job each; a person taken off a job goes back to what they did before. Grown-ups only: a child's job is school. Auto drivers stay drivers. |
| 💰 **Money & needs** | Everyone has their own **cash**, and a **bank account** once the city has a bank (make a job whose name has "bank" in it: then wages go to the bank, savings above ₹3,000 are banked each night and cash is drawn when low). Wages per hour worked, ₹300 a day pension for elders, fares go to the auto driver. Meals at the café (₹60), groceries at the grocer (₹45 a person), medicine at the chemist: the money goes to whoever keeps that shop. **Hunger 🍛, thirst 💧, energy ⚡** drop through the day: home meals come from the family's **pantry 🥫** (the cook buys more when it runs low), water at home is free, sleep restores energy. A hungry grown-up with nothing at home eats out; a tired one naps. **Children are always fed** — at home, the school's midday meal, or the neighbours' kitchen when the pantry is empty. |
| 🎂 **Life** | Everyone has an age; a **year passes every 12 game days** (change it). Children **grow up at 18** (a grown-up body, a sofa bed at home, they stay the family's son or daughter). Two **single grown-ups who aren't family** and love each other (love ≥ 70 and trust ≥ 40 both ways, in 💞 Relations) **marry** and move into an empty home together. A married couple may have a **baby** (a family record until the child is 5, then they join the city and start school). **Elders may pass away** — off until you tick it. A diary lists what happened. |
| 🎓 **Instructor** | **No main character**: your character vanishes and you move about unseen. **Tap anyone** (or pick them from the list) and type what they should do, or tap a quick order. It comes to them **as their own thought** (it goes into their thoughts and memories; with 🤖 AI minds on, their AI decides what to do with it, in character). They can go home, sleep, nap, eat, cook, go to work or school, the park, play, study, visit, shop, eat out, bathe/wash, go to the temple, go to any named building, or do any solo gesture. **If they can't, they wish they could** ("I wish I knew how to fly a kite") and the wish goes on the 🧩 list. Orders that would undress a child, bathe a child, or anything romantic or sexual with a child are refused. **Unseen means unseen:** while you instruct, the police drop any chase (no wanted stars), and nobody greets, dodges, bumps into or reacts to you. Cars don't brake for you and doors don't open for you. A tap only picks a person: it never throws a punch, and nobody fights the unseen you (before, a tap could land a punch, and the person you were watching chased your hidden body, which was snapped to them, out over the sea). **Stop instructing and you're back in your body beside the last person you instructed.** |
| 🧩 **Missing** | What the city lacks: **buildings** (bank, restaurant, offices, market, fire station, cinema, …, those not yet there), **skills** (what people wished for), **animations** (eating, drinking, paying, phoning, sweeping, …, those not in the gesture library yet — make them in 🎥 MoCap → 🤝 Your actions). **🤖 Ask the AI** sends a short summary of the city to your AI key and lists what it thinks is missing. |

### 🏠 A 3D character moves into the city (👥 Cast)

Each 3D character in 👥 Cast has a **🏠** button:

- **A home of their own.** Name, surname, age (under 18 is a child, 60+
  an elder), female or male, an optional job. They get an empty home and
  live a resident's day — in the character's body.
- **Join a family** as a relative, a son or daughter, a husband or wife
  (only where one grown-up is single) or a grandparent. The AI mind
  knows who they are to each other: a relative or a grown son is never
  taken for a husband or wife (and attraction within a family stays 0).
- **…or take a resident's place for good**: a lasting swap — that
  person's family, home, job and memories, in the character's body.
- A child always joins a family, and every child rule holds for them.
- With 🤖 AI minds on, the AI writes their personality, likes and dream.

## Self-learning NPCs (`js/06b-minds.js`)

Every walker has five needs (hunger, thirst, rest, social, fun) that grow
over time, a persistent personality (how much each need matters, curiosity,
bravery), a name and a memory. They act on their most pressing need, walking
real routes: along the footpaths, across the road at the divider gaps
(waiting at the kerb and again at the divider), and through the sea-wall gaps
to the beach.

What they learn, from what actually happens to them:

- **Which places are good.** Per need, a value for each place they have
  tried (reward = need satisfied − walking time − waiting − danger), updated
  after every visit. Places have hidden qualities that drift every 90 s;
  shuttered shops and unattended stalls give nothing; crowding dilutes
  service. Untried places look promising in proportion to curiosity.
- **Road sense.** How big a gap in traffic they wait for. A near miss (a car
  brushing past while they are in a lane) makes them more cautious and marks
  that crossing as scary, so they detour to others; uneventful crossings
  after long waits make them bolder again. Cars brake for people ahead in
  their lane, but late.
- **Trust in the player.** Nearly running someone over or shoving them lowers
  it; standing calmly near them raises it. People who distrust you, or see
  you while you are wanted, keep their distance or flee.
- **From each other.** People with a social need seek out someone to chat
  with; afterwards both take on what the other knew about places and
  dangerous crossings ("Heard from Priya that Chai stall #8 is good").
- **Police** patrol where they have seen incidents and chase you on foot when
  you are wanted.

Minds are saved in `localStorage` (`lvs-minds-v1`) every 15 s and on leaving,
so the city keeps learning across visits. Thought bubbles show what nearby
people intend; the **🧠 Minds** panel shows everyone's needs, goal, trust,
caution, favourite place, feared crossings and latest memory, and has a
**Forget all** button. Vendors earn from their customers (shown in the panel).
