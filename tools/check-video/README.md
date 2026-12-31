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

**Order.** No picture may be closer to the frame before or after than to its own, where the two differ in brightness. That finds doubled and swapped frames. An encoder with few bits can fail this with a right video, because it may repeat a picture when hardly anything moves. Of the title card, 10 pictures were closer to a frame beside their own at CRF 18, and 22 at CRF 23. We counted that before there was `NOT DECIDED`. At 20 Mbit/s none of the 239 pictures that could be compared did. In the middle of a standstill, where the frames before and after look the same, this rule finds nothing: a wrong picture there can go unseen by it, and only the SSIM, detail and colour lines can find it.

**Where the order cannot be decided.** If a frame beside the right one is closer but differs from it by less than 0.2 of 255 (root mean square of the brightness of the whole picture), an encoder that repeats a picture looks the same as a wrong order. The check then says `NOT DECIDED` with the number of such pictures. That is neither a pass nor a failure, so do not count it as either.

- **The 0.2 is our choice, not a constant of the encoder.** We made it after a look at eight films of ours, VP9 at our settings, that broke this rule although nothing else pointed to a wrong order. There the closer frame differed by 0.001 to 0.166, and the video itself was off by 0.04 to 0.22 in those pictures.
- **Each picture is judged alone.** A pair that clearly differs still fails if it is doubled or swapped, however still the rest of the film is. Other pairs do not help to decide one that hardly differs.
- **Frames that are farther apart can decide it.** Before the check says `NOT DECIDED`, it compares the picture with up to 16 earlier frames that differ by 0.2 or more. So two swapped frames of a slow film are found if they differ enough from each other, even if neither differs from those beside it.
- **Not found:** two swapped frames that differ by less than 0.2.

Exit codes: 0 passed, 1 failed, 2 could not compare, 3 nothing failed but the order could not be decided.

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
