# AAC sound on a Mac

`pkg/encode_mac` makes AAC with the encoder built into macOS, through the audio converter of AudioToolbox. We ship no AAC encoder. On Linux the same functions of `pkg/video_file` write [Opus](opus.md). [h264.md](h264.md) describes the pictures beside the sound, and [mp4.md](mp4.md) the file.

What goes in is the same as for Opus: mono or stereo, 48,000 samples a second, 32-bit floating point. Samples that are not finite, sound that ends between two channels, and sound without any sample are errors.

| Setting | Value |
|---|---|
| Kind | AAC-LC |
| Bit rate | 192 kbit/s for stereo and 96 kbit/s for mono, on average |
| Packet | 1024 samples, 21.3 ms |

We have not done a listening test.

## The start and the end

An AAC decoder gives some samples before the first one of ours. We ask Apple's encoder how many (`kAudioConverterPrimeInfo`), when it opens and again at the end. If it does not say, or if the number has changed, the video fails: the sound would start at the wrong time.

The first packet starts that many samples before time zero, and the edit list of the file cuts them off. The last packet gets a shorter duration, so a player that follows the file plays exactly as many samples as went in. The file also has the sample group that Apple's players look for before they follow such an edit list, see [mp4.md](mp4.md).

## Checking the sound

`python3 pkg/encode_frames/check_mac_sound.py PATH_TO_ENCODE_FRAMES` makes complete videos on a Mac and lets ffmpeg decode them, with the lines of `check.py`: 30 pictures a second with stereo, and 30000/1001 with mono.

- The number of samples is exactly right.
- A tone starts at most 10 ms from its white picture.
- The last 100 ms of each channel are off by at most 10 %.

It has to refuse sound that is 40 ms late, sound that is one sample late, and sound without its first sample.

Measured on GitHub's Mac (Apple M1, virtual, macOS 15.8.3), with ffmpeg:

| Film | Samples | Tone after its picture | Last 100 ms |
|---|---|---|---|
| 30 pictures a second, stereo | all 240,123 | 0.08 ms | off by at most 0.2 % |
| 30000/1001 pictures a second, mono | all 240,363 | 0.08 ms | off by at most 0.4 % |

All three wrong films were refused: 40.1 ms late, a wave that is off by 13.1 %, and 240,122 samples.

## In Apple's AVFoundation

The same films, read by AVFoundation on the same Mac, once from the track and once through an audio mix. The last two rows are the counter-test: only the names of the two boxes of the sample group were blanked.

| File | Samples (240,123 went in) | The tone starts at sample |
|---|---|---|
| ours, stereo and mono | 240,123 | 96,004 |
| made by Apple's `afconvert` from the same sound | 240,123 | 96,004 |
| ours without the sample group, stereo and mono | 238,011 | 93,892 |

So without the sample group AVFoundation cuts off 2112 samples too many, 44 ms. ffmpeg gives 240,123 and 96,004 for all of these files.

`python3 pkg/encode_frames/open_mac.py PATH_TO_ENCODE_FRAMES` checks complete videos this way. It needs Xcode's command line tools. The lines for the sound are those above, and:

- AVFoundation calls the file playable, and finds one track of pictures and one of sound.
- All 150 pictures come out in the right order. Each one shows its own number.
- Each picture is shown at its time, to 1 ms.

It has to refuse sound that is 40 ms late, sound that is one sample late, two pictures swapped, a missing last picture, half a file, and a file without the sample group. On GitHub's Mac both films passed, with the same numbers as in the table for ffmpeg, and all six wrong files were refused.

Not checked yet: a file with sound in QuickTime Player, and a real Mac.
