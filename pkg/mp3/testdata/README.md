# Test sounds

Made with ffmpeg 6.1.1 and its libmp3lame, from tones that ffmpeg computes. They are our own work. No other sound is in them.

- `stereo-*`: 997 Hz at half of full level on the left, 440 Hz at a quarter on the right
- `mono-*` and `tagged-*`: 440 Hz at half of full level
- `loud-*`: 440 Hz at 1.4 times full level, one channel. The encoder is given numbers past 1

0.2 seconds each, and 0.4 at 8000 and 11025 samples a second. The number in the name is the sample rate. For example:

```sh
ffmpeg -f lavfi -i "aevalsrc='0.5*sin(2*PI*997*t)|0.25*sin(2*PI*440*t)':s=44100:d=0.2" -c:a libmp3lame -b:a 128k stereo-44100-cbr.mp3
```

| File | Encoder options |
|---|---|
| `stereo-44100-cbr` | `-b:a 128k` |
| `stereo-48000-vbr` | `-q:a 4` |
| `mono-32000-cbr` | `-b:a 64k` |
| `mono-22050-vbr` | `-q:a 5` |
| `stereo-24000-cbr` | `-b:a 64k` |
| `mono-16000-cbr` | `-b:a 32k` |
| `mono-11025-cbr`, `mono-8000-cbr` | `-b:a 16k` |
| `plain-44100` | as `stereo-44100-cbr`, with `-write_xing 0 -id3v2_version 0`: no tag and no note about the start and end |
| `loud-44100`, `loud-48000` | `-b:a 64k` |
| `tagged-44100` | `-b:a 64k -metadata title=Test -write_id3v1 1`: a tag at the start and one at the end |
