# Test sounds

Made with ffmpeg 6.1.1 and its libmp3lame, from tones that ffmpeg computes. One file comes from its libshine. They are our own work. No other sound is in them.

- `stereo-*`: 997 Hz at half of full level on the left, 440 Hz at a quarter on the right
- `mono-*` and `tagged-*`: 440 Hz at half of full level
- `loud-*`: 440 Hz at 1.4 times full level, one channel. The encoder is given numbers past 1

Except for the last ones, 0.2 seconds each, and 0.4 at 8000 and 11025 samples a second. The number in the name is the sample rate. For example:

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

## How late a decoder is

A pulse of 0.8 around sample 4000, 8820 samples in all, shows where a sample comes out:

```sh
ffmpeg -f lavfi -i "aevalsrc='0.8*exp(-pow((n-4000)/3,2)/2)':s=44100:d=0.2" -c:a libmp3lame -b:a 64k -id3v2_version 0 place-lame-44100.mp3
```

| File | Encoder options | The pulse without any cut | The encoder's own delay | Left for the decoder |
|---|---|---|---|---|
| `place-lame-44100` | as above | 5105 | 576, the file says so | 529 |
| `place-lame-24000` | `s=24000:d=0.3675`, `-b:a 32k` | 5105 | 576, the file says so | 529 |
| `place-lame-plain` | as the first, with `-write_xing 0`: no note | 5105 | 576 | 529 |
| `place-shine-plain` | `-c:a libshine -b:a 64k -write_xing 0`: another encoder, no note | 5057 | 528, if it follows the example of the ISO | 529 |

ffmpeg's decoder and ours put the pulse at the same places. LAME's [technical FAQ](https://lame.sourceforge.io/tech-FAQ.txt) names 528 samples for the decoders that it tested, 576 as LAME's own delay, and 528 for encoders that follow the ISO's example. It also says that 1057 samples are seen where 1056 are expected. That one sample is why the decoder counts as 529 here. The FAQ does not say to which side it belongs. The files of LAME decide it: they name 576, and 1105 are seen. That Shine has 528 is our assumption: nothing in the file says it.
