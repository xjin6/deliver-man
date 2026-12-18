# 街坊语音

《青禾骑手日记》的中文台词、剧情《末班频率》和三期街坊电台由本作原创。配音为合成语音，使用模型预设声线。没有采集玩家声音，也没有使用真人声音样本进行模仿。

- 中文配音使用 [Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)，模型采用 [Apache 2.0 许可](https://www.apache.org/licenses/LICENSE-2.0)。本地推理采用 [MLX Community 的 4 位版本](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit/tree/f35faf19b0cc2160865af64ecf0f22f83d335135) 和 [MLX Audio](https://github.com/Blaizzy/mlx-audio)。
- 林师傅、小满等角色使用 Vivian，小花使用 Serena，阿峻使用带成都口音的 Eric，陈师傅使用带北京口音的 Dylan，老吴使用 Uncle_Fu。街边和室内对白也使用了 Ryan。不同场景有单独的情绪、节奏和停顿处理。
- 三期节目分别使用游戏配乐《雨巷慢步》《凌晨高架》《河堤晚风》，重新混合了对白、车铃和台标音。节目不含在线曲库中的录音。
- 用 FFmpeg 编码为单声道 MP3，随游戏提供合成后的音轨。播放不需要加载模型、开启麦克风或访问在线语音服务。
