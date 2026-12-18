# Dialogue recordings

The game ships original English dialogue rendered locally as short mono MP3 clips. No microphone access, online speech service, voice enrollment or neural model is required at runtime.

- [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M/tree/f3ff3571791e39611d31c381e3a41a3af07b4987) by hexgrad, [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
- [ONNX conversion and standard voice presets](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231) by onnx-community, Apache 2.0. English presets: af_heart, am_michael, am_puck, af_bella, bm_george, bf_emma.
- Phonemes were prepared with eSpeak NG. Audio was normalized, lightly compressed and encoded with FFmpeg. Only the resulting audio and its text are bundled.
