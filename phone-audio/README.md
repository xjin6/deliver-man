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

### Optional online listening

Search by song or artist in Tide Music, or try a genre such as Lo-Fi. Tap a result to play it or use **+** to queue it. Choose **List** to go back to the playlist. **K** pauses or resumes playback and **L** skips ahead while the phone is away.

The built-in player stays offline until you submit a search or choose a genre. Search sends the entered words to the [Audius public REST API](https://docs.audius.co/api). Cover art and selected streams are served by the Audius network. The game bundles no remote songs, saves no search history to disk, and requires no account or credentials. This community catalog varies by region and uploader. Tracks with restricted streaming access are marked **Locked**.

The player links to each streamed track on Audius, credits the uploader and displays the supplied copyright notice where available. See the [Open Music License](https://openaudiofoundation.org/open-music-license.pdf) and any additional terms on the track page. Listening in the player does not grant rights to reuse recordings in other media.
