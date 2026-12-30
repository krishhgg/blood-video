# Checking a video

`check-video.mjs` compares a video with the PNG frames of the same render. It needs Node 22.18 and ffmpeg 5.1 or newer, and uses no code of ours.

```sh
node tools/check-video/check-video.mjs out/frames out/video.mp4 --rate 30/1 --json out/check.json
```

`out/frames` holds `000000.png` and up, without gaps. The first number does not have to be 0.

It fails unless the video is H.264 with the right size, square pixels, the right rate, times and BT.709 tags, every picture has an SSIM of at least 0.97 in Y, Cb and Cr, the detail and the order are right as described below, and every flat pixel of every picture is within 4 of 255 in red, green and blue. A pixel is flat if all pixels up to 16 px away have its colour, because an encoder blurs edges into the blocks beside them. The output says which share of the pixels that is.

**Detail.** Flat areas and gradients hardly change when a picture moves a little, so the SSIM of a whole picture can hide a shift. Therefore the mean SSIM in Y must also be at least 0.98 over the 8x8 windows whose brightness differs by 32 or more in video range, which has 219 steps, which are edges and text. We chose this line with videos that libx264 made from 150 frames of the title card and 90 frames of boxes, 1920x1080:

| Video | Detail SSIM of its pictures |
|---|---|
| right, 20 Mbit/s | 0.9996 to 1.0000 |
| title card, right, CRF 18 | 0.9892 to 0.9990 |
| moved by 0.5 px, 20 Mbit/s | 0.9364 to 0.9708 |

Right pictures of the title card at CRF 23 go down to 0.972: 2 of 146 fail. libx264 is not our encoder. Apple's encoder is not measured yet: the one video that we have from it was not checked for detail or order. If it misses the line, that is a result to publish, and no reason to move the line.

Pictures without edges or text are named as "detail not checked". If no picture has any, the output says that a shift would not be found.

**Order.** No picture may be closer to the frame before or after than to its own, where the two differ in brightness. That finds doubled and swapped frames. An encoder with few bits can fail this with a right video, because it may repeat a picture when hardly anything moves. Of the title card, 10 pictures failed at CRF 18 and 22 at CRF 23. At 20 Mbit/s none of the 239 pictures that could be compared did.

Exit codes: 0 passed, 1 failed, 2 could not compare.

## The sound

`sound.mjs` compares the sound of a finished WebM file with the samples that went into the encoder. For a film of the render command these are the samples of the mixer in `pkg/sound`. It has no command of its own yet.

Opus does not keep the wave exactly. These are the lines for what it may change. They were written down before the first file was measured:

| | Allowed |
|---|---|
| Number of samples | no change |
| Place in time | no change: no gap between packets, and the first sample is heard at 0 |
| The wave, in each 20 ms and on each side | the difference is at most 10% as loud as the right samples (20 dB below them) |
| 20 ms that are silent, below -40 dB | they stay below -40 dB |

So a tone of 1,000 Hz may not move by a whole sample, and nothing may get 1 dB louder or quieter. Noise and other sounds that Opus does not keep as a wave can miss the third line although they sound right. The film for this check therefore has tones.

## Limits

- Flat areas narrower than 33 px are only part of the SSIM.
- A small object that is missing or wrong can pass. An object under about 33 px is in 1 to 2% of the windows with detail, so the means hide it, and it has no flat area. This script looks at what an encoder does to pictures that are right. Whether they are right is checked frame by frame before encoding.
- A shift in a picture without edges or text is not found.
- The order of frames that differ only in colour, not in brightness, is not checked.
- Sound is not checked.
- The frames must be opaque.
- It took 16 s for 90 pictures of 1920x1080 on a busy Linux arm64 machine.

## WebM

`--format webm` checks a WebM file with VP9. Without it, the file has to hold H.264 as described above. Everything else is the same, except the times.

WebM usually stores times in whole milliseconds, so at 30 fps the pictures come at 0, 33 and 67 ms. Every picture, the last one too, must be within 1 ms of its exact time. Each time is compared with the exact one and not with the picture before, so a drift is found as soon as it reaches 1 ms.

## Tests

`node --test tools/check-video/*.test.mjs` makes small videos with ffmpeg. The right ones must pass. Each wrong one must fail for its own reason: black, inverted, one picture late, moved by 2, 1 or 0.5 px, a picture twice, two pictures swapped, one colour off by 7 in one picture, a picture too few, damaged data, no tags, and another rate. A WebM file must also fail with a picture 2 ms off, with a slow drift, and with the wrong container or codec. Slow fades without loss must pass, although their pictures hardly differ.
