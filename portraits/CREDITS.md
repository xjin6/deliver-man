# Portrait assets

## QH-07 and the photo studio

The creator supplied the reference photographs and approved inclusion of the fitted QH-07 avatar in the public game. The distribution contains the fitted mesh, morph offsets and baked textures, with no original camera files. Third-party base asset licenses do not grant a separate license to the creator’s likeness. Player imports run on the device. The studio stores only the fitted results and casting choices when changes are applied.

The offline photo tool uses Google MediaPipe [Tasks Vision 0.10.22-rc.20250304](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304), the SIMD runtime and the [Face Landmarker model bundle](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task). Copyright Google LLC and the MediaPipe Authors, [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). The license text is also included with the game. [Face Mesh V2 model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf). The runtime files have been renamed and bundled for offline use. The registration surface and projection code are specific to this game.

## Fictional residents

The game's resident portraits use 48 original fictional faces generated for the game. Local MediaPipe Face Mesh landmark extraction, thin-plate spline registration, exposure compensation and manual masks produced the 8 by 6 skin atlas in `character-assets/residents.webp`. Each tile measures 416 by 480 pixels. This atlas is a lighting-independent skin layer with cutouts and falloff for the hairline, ears, sides of the head and neck. The main head mesh, eyelids, animated gaze, lashes and teeth render separately. The irises in `character-assets/resident-eyes.webp` add procedural fibres, limbal rings and highlights to the CC0 base eye texture. The short crop adds a deterministic tapered hairline mesh. The resident atlas contains no player photography.

## Base assets

The hair mesh, strands and anatomical targets used for this game are derived from [MakeHuman Community](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) and [MPFB](https://github.com/makehumancommunity/mpfb2/tree/d9648f3257a0b9712281d466245f30d656250154/src/mpfb/data/targets), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The original copyright holders include Data Collection AB, Joel Palmius and Jonas Hauquier. Their CC0 terms are bundled with the original character assets.

- Six fitted styles use the official system pack's short02, short03, short04, afro01, bob01 and bob02, fitted to each of the three body meshes. The regular and tied styles use the game's existing short01 and ponytail01. Mature skin textures use old_asian_male and old_asian_female from the same pack. The game provides its own stitched cap, hair knot, frames, earpieces and jewellery.
- The six new sculpt channels blend MPFB's head, cheek, chin, nose, eye bag and mouth targets at the pinned revision above. Hair dye masks, age lines, pigmentation, beard growth, eyewear, hats, 24 combinations of facial features and body silhouettes are original work for this game.
- The asset generator is `bake.py`. It needs MakeHuman's [CC0 system assets ZIP](https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip), the [hm08 base](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj), Python with NumPy, SciPy and Pillow, and the MPFB targets. All game textures and fitted data are stored offline in `features.json`.
