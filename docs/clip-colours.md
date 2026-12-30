# Colours of a clip

`clip_to_rgba` in `pkg/yuv` makes RGB from the Y, Cb and Cr of a decoded picture. Nothing in the render command uses it yet. Which matrix and which range a file has is on [the page about video](contracts/video.md#colours).

H.264 and VP9 define every decoded number, so all correct decoders give the same ones. What comes after that is not defined, and the elements differ. We copy each of them.

## What was recorded

Remotion and `@remotion/media` 4.0.550 with their own browser on Linux x86-64, on 30 December 2026. The 12 clips of 512 x 512 were our own: every pair of Y and Cb, every pair of Y and Cr, and 65,536 colours at random, each in both matrices and both ranges. In a 13th clip of 320 x 180, light and colour were noise. ffmpeg decoded the same files, so we know what went in.

The formulas below give **every recorded pixel exactly**: 786,432 for each element, matrix and range, and 57,600 for each element with noise. The numbers come from our recordings and from no source code. The matrices and ranges are those of ITU-R BT.601 and BT.709.

**One expectation was wrong.** Before the run we wrote down that `Video` is the formula of the standard to the nearest whole number, apart from blue in BT.709 limited. It is not: in the other cases up to 31 % of the values of a channel differ from that, by up to 3 of 255. The formula below was found afterwards, in the same pictures. For `OffthreadVideo` we expected one fixed function of the three numbers, up to 3 away from the standard, and that was right.

## `OffthreadVideo`

Each term is rounded down by itself. Then they are added, and the sum is limited to 0 to 255.

- light: `(Y - 16) * 255 / 219`, or Y in full range
- red: light + `rv * (Cr - 128)`
- green: light + `-gu * (Cb - 128)` + `-gv * (Cr - 128)`
- blue: light + `bu * (Cb - 128)`

| | `rv` | `gu` | `gv` | `bu` |
|---|---|---|---|---|
| BT.601, limited | 1.59603 | **0.39170** | 0.81297 | 2.01723 |
| BT.709, limited | 1.79274 | 0.21325 | 0.53291 | 2.11240 |
| BT.601, full | 1.40200 | 0.34414 | 0.71414 | 1.77200 |
| BT.709, full | **1.57490** | 0.18732 | 0.46812 | 1.85560 |

The two bold ones are not the exact factors, which are 0.39176 and 1.57480. With those, the values 97 and 127 away from 128 would be 1 off.

## `Video` and `Html5Video`

Both gave the same in every pixel. They count in 64ths, and the sum is rounded down.

- light: `Y * 74.4969` rounded down, minus 1160. In full range `Y * 63.999` rounded down, plus 32.
- the rest as above, with whole numbers:

| | `rv` | `gu` | `gv` | `bu` |
|---|---|---|---|---|
| BT.601, limited | 102 | 25 | 52 | **128** |
| BT.709, limited | 115 | 14 | 34 | **128** |
| BT.601, full | 90 | 22 | 46 | 113 |
| BT.709, full | 101 | 12 | 30 | 119 |

The bold ones should be 129 and 135. So a strong blue is up to 15 of 255 away from the standard, and we copy that.

## Smaller colour planes

One sample of Cb and Cr counts for its 2 x 2 pixels as it is. Nothing is mixed between samples, in any of the three elements. That was recorded only with even sizes. At an odd size the last sample counts for the pixels that are left, which is our choice.

## Tests

`pkg/yuv/testdata` has 4,854 recorded colours for each matrix and range, and a piece of 32 x 18 pixels of the clip with noise.
