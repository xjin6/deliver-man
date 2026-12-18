# Character asset credits

The characters in Deliver Man use MakeHuman Community body meshes, weights, morph targets and system assets under CC0. The game adapts these assets for its local skeleton, game-scale geometry, workwear and animations. Textures and models are included for offline play.

- The original body mesh, rig and weights come from [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data), including hm08, `default.mhskel` and `default_weights.mhw`.
- Body and facial proportions use the young male, older male and young female Asian macro targets from [MPFB](https://github.com/makehumancommunity/mpfb2/tree/master/src/mpfb/data/targets/macrodetails).
- Clothing, eyes, brows, hair, shoes and skin derive from the [CC0 MakeHuman System Assets pack](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html). Source assets include male_casualsuit03, male_casualsuit05, male_worksuit01, shoes02, low-poly eyes, brown eye, eyebrow001, short01, ponytail01, young_asian_male, middleage_asian_male and young_asian_female.
- Eyelid, brow and mouth shapes derive from Mika Suominen's [Faceunits 01](https://static.makehumancommunity.org/assets/assetpacks/faceunits01.html), released under CC0.
- Original rights holders include Data Collection AB, Joel Palmius and Jonas Hauquier. The [full CC0 dedication](CC0.txt) is included. The derived quantized mesh data is stored in `character-geometry.json`.

## Close-up details and modifications

- Two facial profiles use [MPFB sculpt targets](https://github.com/makehumancommunity/mpfb2/tree/d9648f3257a0b9712281d466245f30d656250154/src/mpfb/data/targets), pinned to revision `d9648f3257a0b9712281d466245f30d656250154`. The jaw, cheeks, nose and lips are blended with different weights by character and role. [MPFB License Section C](https://github.com/makehumancommunity/mpfb2/blob/d9648f3257a0b9712281d466245f30d656250154/LICENSE.md) covers the meshes, materials and targets under CC0.
- The detailed eyes, blinking eyelashes and teeth use the official CC0 `eyes/high-poly`, `eyelashes01` and `teeth_shape01` system assets. Their OBJ and MHCLO headers state the license. The parts are fitted to three body types, preserving UV coordinates and binding to the head, jaw or eyelid morphs as appropriate. Faceunits 01 also supplies rounded lips and raised brows for dialogue.
- Skin detail normals are derived from the licensed skin textures. The game supplies the outer courier vest and its two color schemes, pockets, seams, reflective stripes, helmet liner and clear visor, gate staff uniform and key belt, and shop clerk apron towel. The outer clothing uses the surface and weights of the garment underneath.
- The authoring tools are [bake-anatomy.py](../character-tools/bake-anatomy.py) and [bake-uniform.py](../character-tools/bake-uniform.py). Locomotion clips have separate [motion credits and usage terms](../character-motion/NOTICE.md).

## Portraits and neighborhood clothing

- [bake-portraits.py](../character-tools/bake-portraits.py) builds four 2048 × 2048 portrait color and detail normal sets, three dyeable clothing bases and a shared vest normal map from the CC0 skin and textile assets above. The game adds procedural stubble, fine lines, regional skin tones and fabric folds.
- [character-surface.js](../character-surface.js) refines the head and neck while preserving skin weights and expression targets. Additional jaw and nose profiles, helmet trims, reflectors, fingerless gloves, hat stitching, guard spectacles and dialogue timing were made for the game. Walking and running still use the credited CMU clips.
