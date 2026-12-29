# From pictures to a video

`pkg/encode_frames` turns finished pictures into an MP4 on Linux. It is a test program, and the shortest complete example of the encoder, the muxer and the file writer together. It needs OpenH264, so read [openh264.md](openh264.md) first.

```sh
blood build bvideo.encode_frames.main --release -o encode_frames
ffmpeg -v error -i 'frames/%04d.png' -f rawvideo -pix_fmt rgba - | ./encode_frames video.mp4 1920 1080 30/1
```

It reads raw RGBA from standard input. ffmpeg reads the PNG files here, because Blood Video has no PNG reader yet. AAC sound with ADTS headers can go in as a second track: `encode_frames video.mp4 1920 1080 30/1 sound.aac 1024`. The last number is how many samples at the start a player must skip. ffmpeg's AAC encoder adds 1024.

## The check

`python3 pkg/encode_frames/check.py ./encode_frames` makes 150 pictures and a sound, encodes them at 30 and 30000/1001 fps, and lets ffmpeg decode the result. It fails unless:

- ffprobe finds exactly 150 pictures at the right times, the right rate and length, H.264, BT.709 and limited range, and ffmpeg decodes everything without a warning
- the SSIM of every picture is at least 0.97
- flat colours are within 4 of 255 in RGB
- a tone starts within 10 ms of a white picture

Then it makes six wrong videos and must refuse each one: a black picture, a picture that comes twice, every picture one late, a picture moved by 2 pixels, a missing picture, and sound that is 40 ms late.

SSIM is measured in Y, Cb and Cr, and the lowest of the three counts. ffmpeg converts the input for that, not our code. In RGB the test pictures reach only 0.93 after a conversion to 4:2:0 and back, before any encoder touches them, because they are full of sharp coloured edges.

With `WIDTH HEIGHT memory` it compares the peak memory for a short and a long video.

## Measurements

29 December 2026, 1920x1080, 30 fps, 4 slices, `qp` 20, Linux arm64 with 16 cores. **Other work kept this machine overloaded, and each length ran once**, so the times show the order of size and nothing finer. The long videos repeat the same 150 pictures.

| Pictures | Encoding, each | Finishing | File | Peak memory | Load, before and after |
|---|---|---|---|---|---|
| 150 | 18.9 ms | 0.34 s | 10 MiB | 91.3 MiB | 26 and 26 |
| 3,000 | 19.8 ms | 1.3 s | 204 MiB | 91.2 MiB | 26 and 28 |
| 18,000 (10 minutes), older version | 23.3 ms | 12.0 s | 1,225 MiB | 93.9 MiB | 61 and 21 |

The row for 10 minutes was measured before the encoder lost one copy of each picture, which made up 3 MiB of its memory. Encoding includes the conversion to I420. It does not include reading the pictures. On GitHub's arm64 runner, at a load of 2, that older version took 18.1 and 18.2 ms for each picture in two videos of 150.

### The second copy of the media

Finishing copies the media behind the index and waits for the disk. For 10 minutes of video that took 12 seconds, next to 7 minutes of encoding: 3% more. While it runs, the disk holds the media twice, here 2.4 GiB.

The number of pictures is known before a render starts, so the copy can be avoided. The proposal, not built:

1. The caller tells the muxer the number of packets in each track.
2. The muxer reserves room for the largest index that they can need. That is less than 50 bytes for each packet, so under 1 MiB for the pictures here.
3. The media goes straight to its final place. At the end the index is written into the room, and a `free` box fills what is left.

The price: chunks stay in the order in which they arrive, so the caller must send sound along with the pictures. A video that needs more room than was reserved still needs the copy. The file must also keep its temporary name until the end, as now.
