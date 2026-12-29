# Checking a video

`check-video.mjs` compares a video with the PNG frames of the same render. It needs Node 22.18 and ffmpeg 5.1 or newer, and uses no code of ours.

```sh
node tools/check-video/check-video.mjs out/frames out/video.mp4 --rate 30/1 --json out/check.json
```

`out/frames` holds `000000.png` and up, without gaps. The first number does not have to be 0.

It fails unless the video is H.264 with the right size, rate, times and BT.709 tags, every picture has an SSIM of at least 0.97 in Y, Cb and Cr, and every flat pixel of every picture is within 4 of 255 in red, green and blue. A pixel is flat if all pixels up to 16 px away have its colour, because an encoder blurs edges into the blocks beside them. The output says which share of the pixels that is.

Exit codes: 0 passed, 1 failed, 2 could not compare.

## Limits

- Flat areas narrower than 33 px are only part of the SSIM.
- Sound is not checked.
- The frames must be opaque.
- It took 15 s for 90 pictures of 1920x1080 on a busy Linux arm64 machine.

## Tests

`node --test tools/check-video/*.test.mjs` makes small videos with ffmpeg. The right one must pass. Seven wrong ones must fail, each for its own reason: black, one picture late, moved by 2 px, one colour off by 7 in one picture, a picture too few, no tags, and another rate.
