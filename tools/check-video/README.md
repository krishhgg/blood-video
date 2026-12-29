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

## Not used: the brightness of windows

A small object that is missing changes the mean brightness of the 8x8 windows where it was. We measured the largest difference per picture, in steps of video range, on every fifth picture of videos made by libx264. There is no line for it yet, and the script does not look at it. The numbers become useful when Apple's encoder and OpenH264 are measured.

| Video | Largest difference of a window |
|---|---|
| title card, right, 20 Mbit/s | 0.49 to 0.53 |
| boxes, right, 20 Mbit/s | 0.48 to 0.49 |
| title card, right, CRF 18 | up to 4.88 |
| boxes, right, CRF 18 | up to 4.98 |
| title card, right, CRF 23 | up to 6.26 |
| boxes, right, CRF 23 | up to 3.46 |
| title card moved by 0.5 px, 20 Mbit/s | 0.74 to 11.04 |

An object that differs from its background by 8 steps and is missing gives at least 4.15 if it is 8 px wide, 7.67 for 16 px and 7.74 for 32 px. This is calculated for one place in the 20 Mbit/s video, not measured in a video without the object. With few bits, a right video can therefore differ more than a missing object of 8 px.

## Tests

`node --test tools/check-video/*.test.mjs` makes small videos with ffmpeg. The right ones must pass. Each wrong one must fail for its own reason: black, inverted, one picture late, moved by 2, 1 or 0.5 px, a picture twice, two pictures swapped, one colour off by 7 in one picture, a picture too few, damaged data, no tags, and another rate. Slow fades without loss must pass, although their pictures hardly differ.
