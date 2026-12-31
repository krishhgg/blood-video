# Checking a video

`check-video.mjs` compares a video with the PNG frames of the same render. It needs Node 22.18 and ffmpeg 5.1 or newer, and uses no code of ours.

```sh
node tools/check-video/check-video.mjs out/frames out/video.mp4 --rate 30/1 --json out/check.json
```

`out/frames` holds `000000.png` and up, without gaps. The first number does not have to be 0.

It fails unless the video is H.264 with the right size, square pixels, the right rate, times and BT.709 tags, every picture has an SSIM of at least 0.97 in Y, Cb and Cr, the detail and the order are right as described below, and every flat pixel of every picture is within 4 of 255 in red, green and blue. A pixel is flat if all pixels up to 16 px away have its colour, because an encoder blurs edges into the blocks beside them. The output says which share of the pixels that is.

**The place of the colour.** 4:2:0 video keeps one colour sample for two by two pixels, on the left column of the two unless the stream says otherwise. The SSIM compares with ffmpeg's conversion of the PNG frame. ffmpeg's default puts the sample between the two columns, so the script tells it "left". [chroma-filter.md](../../docs/decisions/chroma-filter.md) says why only that is a fair comparison. Until 30 December 2026 the script used the default, and a right video lost points at coloured edges.

**Detail.** Flat areas and gradients hardly change when a picture moves a little, so the SSIM of a whole picture can hide a shift. Therefore the mean SSIM in Y must also be at least 0.98 over the 8x8 windows whose brightness differs by 32 or more in video range, which has 219 steps, which are edges and text. We chose this line with videos that libx264 made from 150 frames of the title card and 90 frames of boxes, 1920x1080:

| Video | Detail SSIM of its pictures |
|---|---|
| right, 20 Mbit/s | 0.9996 to 1.0000 |
| title card, right, CRF 18 | 0.9892 to 0.9990 |
| moved by 0.5 px, 20 Mbit/s | 0.9364 to 0.9708 |

Right pictures of the title card at CRF 23 go down to 0.972: 2 of 146 fail. libx264 is neither of our encoders. Apple's encoder and OpenH264 are not measured yet: the one video that we have from Apple's encoder was not checked for detail or order. If one of them misses the line, that is a result to publish, and no reason to move the line.

Pictures without edges or text are named as "detail not checked". If no picture has any, the output says that a shift would not be found.

**Order.** No picture may be closer to the frame before or after than to its own, where the two differ in brightness. That finds doubled and swapped frames. An encoder with few bits can fail this with a right video, because it may repeat a picture when hardly anything moves. Of the title card, 10 pictures failed at CRF 18 and 22 at CRF 23. At 20 Mbit/s none of the 239 pictures that could be compared did.

Exit codes: 0 passed, 1 failed, 2 could not compare.

## Limits

- Flat areas narrower than 33 px are only part of the SSIM.
- A small object that is missing or wrong can pass. An object under about 33 px is in 1 to 2% of the windows with detail, so the means hide it, and it has no flat area. This script looks at what an encoder does to pictures that are right. Whether they are right is checked frame by frame before encoding.
- A shift in a picture without edges or text is not found.
- The order of frames that differ only in colour, not in brightness, is not checked.
- Sound is not checked.
- The frames must be opaque.
- It took 16 s for 90 pictures of 1920x1080 on a busy Linux arm64 machine.

## Tests

`node --test tools/check-video/*.test.mjs` makes small videos with ffmpeg. The right ones must pass. Each wrong one must fail for its own reason: black, inverted, one picture late, moved by 2, 1 or 0.5 px, a picture twice, two pictures swapped, one colour off by 7 in one picture, a picture too few, damaged data, no tags, and another rate. A video whose colour is in its right place must score better than the same one with its colour half a pixel beside it. Slow fades without loss must pass, although their pictures hardly differ.
