# Tide Music

The three instrumental recordings, artist names and illustrated covers were created for this game. The tracks use synthesized instruments and drum sounds, with no third-party samples or streaming service.

| Track | Artist | Tempo | Length |
| --- | --- | --- | --- |
| Canal Breeze | Grove Line | 108 BPM | 1:31 |
| After the Rain | Green Tile | 80 BPM | 1:38 |
| Midnight Flyover | Night Bus | 126 BPM | 1:33 |

The ship-ready recordings are stored as MP3 data URLs in `recordings.json`. The WebP artwork is in `covers.json`. Both are bundled into the offline game automatically.

To regenerate the music, use Python with NumPy, SciPy and an FFmpeg build that includes libmp3lame. Running `python3 phone-audio/compose.py` replaces the recordings. An optional directory argument also saves three individual MP3s in that directory.

Local tracks added on the phone play through browser object URLs. They remain available for the page session and are never uploaded. A new shift stops playback. Deleting a track or closing the page releases the corresponding URLs.
