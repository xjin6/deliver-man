# Human locomotion in Qinghe

The data used in this project was obtained from mocap.cs.cmu.edu.
The database was created with funding from NSF EIA-0196217.

The Carnegie Mellon University Graphics Lab Motion Capture Database permits distribution, modification and inclusion in commercially sold products. The data itself may not be resold directly, including in converted form. [Source and use terms](https://mocap.cs.cmu.edu/) · [CMU redistribution FAQ](https://mocap.cs.cmu.edu/faqs.php)

Both clips came from the same performer, [CMU subject 16](https://mocap.cs.cmu.edu/search.php?subjectnumber=16). Original Vicon optical point data, 120 frames/second:

- [16_15 walk, original C3D](https://mocap.cs.cmu.edu/subjects/16/16_15.c3d). Frames 638–780, 1.183 seconds, 1.308 metres per right-foot cycle.
- [16_35 run/jog, original C3D](https://mocap.cs.cmu.edu/subjects/16/16_35.c3d). Frames 405–501, 0.800 seconds, 2.265 metres per right-foot cycle.

Qinghe extracts joint centres, arm and wrist directions, pelvis and torso motion, heel-to-toe roll and support phases. The cycles were trimmed at matching right-foot contacts, aligned to forward −Z, made periodic, resampled to 48 samples per cycle and quantized. Runtime retargeting uses each game's actual leg lengths, a planted-stance anchor and local bone weights. These are locomotion cycles; riding, conversation, facial animation and staged reactions have independent game poses.

The offline conversion uses the MIT-licensed [EmbodiedCognition/py-c3d v0.6.0](https://github.com/EmbodiedCognition/py-c3d/tree/e291741d251cc5590fa833b099bfc7775f30df2a). It reads the original optical marker files; the reader's code and original captures are not bundled in the game. The reproducible converter is `character-motion/build_clips.py`. It verifies each source SHA-256 and records the one unused analog-header-field correction required by this reader.
