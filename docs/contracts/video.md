# Pictures of a video: provisional note

**Not frozen, and not implemented.** `OffthreadVideo`, `Html5Video` (which is also `Video` of `remotion`), and `Video` of `@remotion/media`, are still errors. On this page `Video` alone always means the one of `@remotion/media`. This page proposes which part decides what, so that the writing API, the layout, the drawing and a decoder can be built apart. Sound is not on this page.

**Recorded** means: the output of Remotion and `@remotion/media` 4.0.550 with Chromium 158.0.8127.2 on Linux x64, on 30 December 2026 (UTC). There were three groups of recordings:

- **The first films**, 7,606 frames: which picture is shown, loops at normal speed, and `trimBefore`. One tab and four tabs gave the same picture in every frame, and so did the single stills that were taken.
- **Later films:** a loop with a sound shorter than the picture, loops at another speed, and loops longer than the file. Each was made once, with two tabs.
- **Later stills:** the size, the place, the colours and 29.97 fps. Each was taken once.

For the later ones nobody compared numbers of tabs.

- **Recordings of `Html5Video`, edits, rotation, colours and edges**, also on 30 December 2026: 62 films with all three elements side by side, 15 more of `Html5Video` alone, 12 with every pair of colour values, and 120 stills for the edges. Made on Linux arm64 and x64, unless a line says otherwise. The browser was the one that Remotion 4.0.550 downloads, Chromium 158.0.8127.2 on both. On arm64 it was asked for its version. On x64 the number is that of [the reference lab](../reference-lab.md) for the same Remotion, because the runs did not print it.

**Documented** means the linked public page. **Our choice** is neither. What is not known yet stands under [Open](#open).

## Who does what

1. **The writing API** turns frame, trim, speed and loop into a time in the file. It never opens the file.
2. **The layout** reads the size, the length and the times of all pictures and [what the file says about its colours](#what-info-says-about-the-colours), chooses one picture, and places it like an image. This needs a reader for the container but no decoder.
3. **The drawing** gets "picture 41 of this file". It decodes that picture and draws it like an image.

The picture depends only on the file and on what one message says. It never depends on the frame before, so workers may take frames in any order.

## From the frame to the time

| Prop | If it is missing |
|---|---|
| `from` | 0 |
| `trimBefore` | 0 |
| `playbackRate` | 1 |
| `durationInFrames` | no end of its own |
| `loop` | no loop |

`frame` is the frame that the component's children would see without its own timing props, `rate` is `playbackRate`, and `x = (frame - from) * rate`. Before `from`, the clip is never there.

| Loop | Until when it is there | `position`, in frames of the source |
|---|---|---|
| None | while `frame - from < durationInFrames / rate`, or to the end of the parent if there is no `durationInFrames` | `trimBefore + x` |
| Whole frames: `loop` and `durationInFrames` | to the end of the parent | `trimBefore + (x modulo durationInFrames)` |
| Whole file: `loop` without `durationInFrames` | to the end of the parent | `trimBefore + x`. The layout [does the rest](#a-clip-that-loops-over-its-whole-length). |

Then `time = position / fps`, in seconds. **The full time** is the same without the remainder: `(trimBefore + x) / fps` in every row.

**At the seam of a round**, any error could show the end of a round in place of its start. So if the remainder of the second row is less than 1 ns below a whole round, it counts as 0 (our choice). The error is smaller than that, [see below](#the-frame-rate-and-how-exact-the-time-is), so a whole round is always recognised.

- **Sources.** The formulas and "to the end of the parent": documented, [timing](https://www.remotion.dev/docs/timing). `trimBefore` counts frames at normal speed: documented there, and recorded. Both loops are recorded at the speeds 0.5, 1 and 1.5. So `durationInFrames` counts frames of the source in a loop too, and what is left of a frame goes on into the next round: 20 at speed 1.5 is a round of 13 1/3 frames. The effect of `from` is recorded for sound only.
- **A round of whole frames may be longer than the file.** Recorded with 30 frames of a clip of 10: the last picture stays until the round is over.
- **The end is not rounded.** Recorded: 20 frames at speed 1.5 are shown for 14 frames, and 25 for 17.
- **`Video` and [`Html5Video`](https://www.remotion.dev/docs/html5-video) have `loop`.** [OffthreadVideo](https://www.remotion.dev/docs/offthreadvideo#looping-a-offthreadvideo) does not have it, as documented, so there it is an error (BV3004). Inside `<Loop>` the rows above hold with the frame that `<Loop>` gives.
- **`playbackRate` as a function** is [documented for `Video`](https://www.remotion.dev/docs/media/video#playbackrate). In the recorded version it is an error, and it stays one here.

### The frame rate, and how exact the time is

**`fps` is the number that the project wrote**, and not the exact fraction that the output file has. Recorded for both components with stills up to frame 999 and clips made so that the two numbers give another picture there: 29.97 is used as it is written, and does not become 30000/1001. So the two differ on purpose. With 29.97, frame 1,000,000 reads the source at 33366.7000333667 s. In the output file it is shown at 33366.6666666667 s, because [there](media.md#time) the rate is 30000/1001. In a clip whose picture N starts at 3003 N ticks of 90 kHz, the first is picture 1,000,001 and the second is picture 1,000,000.

**The writing API makes the `f64`, and nobody before the layout changes it.** It calculates `position` and `time` for each frame anew, from the frame and the written props, in the order of the formulas. It never adds up from frame to frame.

**How exact.** One operation on `f64` is wrong by at most u = 2^-53 of its result, which is 1.2e-16. A remainder is exact for the two numbers that it gets (`fmod`, or `%` in JavaScript). But it makes the number smaller and keeps the error that was there before. So the size of the error follows the full time, and not `time`.

- **`time`** takes four operations that round: `frame - from`, times `rate`, plus `trimBefore`, divided by `fps`. No term is negative. So it is wrong by at most 4 u of the full time.
- **The writing API refuses a full time of more than 500,000 s** (BV3004), which is almost six days. It checks this before it takes the remainder, because nobody could see it afterwards. So `time` is wrong by at most 0.23 ns.
- **The layout** does [the steps for a loop over the whole file](#a-clip-that-loops-over-its-whole-length), then divides the start of a picture, in ticks, by the ticks per second and adds the 1 ms. With C = 500,000 s as the limit for the full time and for all rounds together, the errors are at most: 6 u C for the time since `round_from`, 2 u C for the length of a round, as often as it is taken away, 2 u C for adding `round_from` again, and 2 u C for the last two operations. Together that is 12 u C, or 0.67 ns.

**That error is a distance around the round, before the correction at its seam.** The end of a round and its start are the same place. As a plain difference, two times that are 0.1 ns apart there can be a whole round apart.

That is why the rules below allow **1 ns**. It is our choice, and it can decide about the picture. Frame 1 of 30 fps at speed 1.0001666516666667 asks for tick 3000.499955 of 90 kHz. If a picture starts at tick 3001, rule 2 shows it because of the 1 ns, and without it the one before.

## Which picture

The times of the pictures are those that the file says, in the order of showing. A file with a variable frame rate needs no rule of its own.

Rules 1 and 2 are recorded. They were compared with all 7,606 frames of the first films, with no difference. The later films of loops and the stills with 29.97 fps agree with them too.

| Rule | For | The picture shown |
|---|---|---|
| 1 | `Video` | The last one that starts at most 1 ms after `time`. 1 ns more still counts (our choice). |
| 2 | `OffthreadVideo` | Round `time` to the nearest tick of the video track's time base. Then the last one that starts at or before it. Exactly in the middle goes up, and so does up to 1 ns below it (our choice). |
| 3 | `Html5Video` | [Not confirmed](#html5video-the-rule-is-not-confirmed), and drawn with a warning: the last one that starts at or before `time` plus half a frame of the film. Both are whole microseconds: the start is rounded to the nearest, and the limit down. |

- **The 1 ms is fixed.** Recorded with clips of 10 and 30 fps in films of 30 and 60 fps: a picture that is 1.0 ms late is shown. One that is 1.034 ms late is not.
- **The nearest tick.** Recorded: with a time base of 1/1000 s the limit is between 0.45 and 0.55 ms, in MP4 and in WebM. A time exactly between two ticks goes up, always and not to the even one: recorded at 62.5, 187.5, 312.5, 437.5 and 562.5 ms. With 1/90000 s, a picture that is 0.044 ms late is not shown.
- **Before the first picture**, the first one is shown. Its start is not taken off the times. Recorded with a clip that starts at 0.5 s.
- **After the end**, the last one stays, also if `trimBefore` is already after the end. Recorded.

Rules 1 and 2 differ in ordinary films. Recorded for all 1,011 frames of a clip of 30000/1001 fps in a film of 30 fps: `Video` shows picture N up to frame 30, and N - 1 after it. `OffthreadVideo` shows N - 1 from frame 1 to 1001, and N - 2 after it.

### `Html5Video`: the rule is not confirmed

The rule was found in recordings on Linux arm64. Then 15 new films were made on x64, 900 frames, three times each. The expected pictures were written down before, and so was the line for "confirmed": in 99 % of the frames the newest of the three pictures is the expected one, and none is newer.

**It missed that line.** 882 of 900 frames were as expected, which is 98.0 %. None was newer. In the other 18, all three runs showed the same older picture:

| Frames | What they have in common |
|---|---|
| 12 | The next picture starts exactly at the limit. **We cannot explain them:** in other ties the newer picture is shown, and none of 96 ways to round the numbers fits all of them. |
| 2 | They are frame 0 of the film. The second picture starts within the half frame, and the first one is shown. |
| 4 | One or two pictures late |

- **The original does not repeat itself.** On arm64 two equal runs with one tab showed other pictures in 17 of 680 frames, and one with four tabs in 63 of 680. For rules 1 and 2 that number was 0. A picture that is late in the original is not copied.
- **At the start of a film the original can lack the clip.** Recorded on x64 on 31 December 2026, with 18 areas of one page: in frame 0, 13 of them showed only the background. A second recording of the same page, twice in one run, had this in 5 and in 10 of 54 pictures, also in frame 1, and 24 of the 54 pictures differed between the two. We always draw the clip.
- **The half frame is one of the film,** and `playbackRate` does not change it. Recorded with speeds from 0.6 to 2.2. A time that is up to 1 ns below a whole microsecond counts as that microsecond (our choice).
- **The clip must have an even rate.** With an uneven one the rule is wrong: 5 of 150 frames showed a newer picture, the same on both machines. In a gap from 1.2333 to 1.3167 s, the later picture was already there at 1.2667 s. So that is an error.
- **Even** is decided from the starts of the pictures in the file alone, in ticks. All steps are equal, or both of these hold: a tick is 1 ms or shorter, and every picture starts less than one tick beside its place on an even line from the first start to the last. Exactly one tick beside it is uneven. If the steps differ and a tick is longer than 1 ms, or if there is only one picture, the file cannot tell, and that is an error too.
- **In a loop** the limit does not reach over the end of a round, as with rule 1. The recorded loops agree with that, apart from late pictures.

**The warning** is BV5013, "drawn, but the picture may differ", and comes once for each film. The feature it names is the element. **Its text is always the same,** so no worker has to know what another one saw, and any number of workers gives the same report. It says:

- that the original can show an older picture in some frames, one or two pictures late, and that ours always shows the one that the rule gives
- that the original can lack the clip in the first frame of the film, as it did in 13 of 18 areas of our recording
- that, if the box starts between whole pixels, the right and the lower edge can be one pixel further out in the original
- that `OffthreadVideo` is exact in both

## Edits, rotation and the shape of a pixel

An MP4 file can say which part of a track is shown (`elst`), how the picture is turned (`tkhd`), and that its pixels are not square (`pasp`). Recorded on arm64 and x64, with the same result. Only what `Html5Video` does after the end of an edit was recorded on arm64 alone.

| The file has | `OffthreadVideo` | `Video` | `Html5Video` | So |
|---|---|---|---|---|
| an empty edit first: the pictures start later | the first picture stays until its start has passed | the same | the same | shown |
| an edit that starts in the middle of a picture | The first whole picture is at 0, so it is half a picture ahead of the file. | what the file says | like `OffthreadVideo` | **error** |
| an edit that ends before the pictures do | stays on the last picture inside | goes on to the last picture of the file | The render stops with a timeout. | **error** |
| a turn of 90, 180 or 270 degrees | turned, with width and height swapped | the same | the same | shown, and the natural size is that after the turn |
| pixels of 4:3, in 320 x 180 | 427 wide | 427 wide | 427 wide | **error** until the scaling is compared |

- **The first error** is about every file with a picture that starts before the edit does. If the edit starts exactly at a picture and hides others before it, nothing was recorded, so that is an error too.
- **The second error** is about every file with a picture that starts at or after the end of the edit.
- The reader stops by itself at everything else in an edit list that its page names, `docs/clips.md`, which comes with the code.

## A clip that loops over its whole length

For `Video` and `Html5Video`, as said above. Everything here was recorded with `Video`. What is known about `Html5Video` stands at the end of this part. The round is as long as the file, and not in whole frames. Recorded: a clip of 31.25 frames starts again at 31.25, and one with 31.25 frames of picture and 45 of sound starts again at 45. Its last picture stays until then. One with 45 frames of picture and 31.25 of sound also starts again at 45 (MP4 and MKV). So the longer of the two counts. At the speeds 0.5 and 1.5, a clip of 45 frames starts again after 90 and 30 frames of the film.

**With `trimBefore`**, each round starts at the trimmed place and is shorter by it. Recorded: a clip of 31.25 frames with `trimBefore={5}` starts again after 26.25 frames, and again after 52.5, each time with the picture at frame 5.

The writing API does not know the length of the file. It sends the time without the loop and the start of a round, and the layout does the rest:

```text
time in the file = round_from + (time - round_from) modulo (length - round_from)
```

- **The 1 ms of rule 1 does not reach over the end of a round.** Recorded with rounds of 1.0002, 1.0005, 1.0009 and 1.0015 s in a film of 30 fps: frame 30 still shows the last picture. Inside the next round the 1 ms counts as usual.
- If `round_from` is less than 1 ns before the end of the file, or after it, there is no round. What is shown then was not recorded, so it is an error.

**The steps**, all in `f64` and in this order, so that every reader gets the same:

1. `length = ticks / timescale`, both whole numbers from the file, of the longer track
2. `round = length - round_from`
3. `since = time - round_from`
4. `rest = since modulo round`, the exact remainder
5. `rounds = (since - rest) / round`, to the nearest whole number
6. If `round - rest` is less than 1 ns: `rest = 0`, and `rounds` is one more. That is the correction at the seam (our choice, for the same reason as above).
7. The time in the file is `round_from + rest`.

**The limit** is for all rounds before this one, each as long as the whole file: `rounds * ticks <= 500000 * timescale`. It is compared in whole numbers, and after step 6. In `f64` seconds two readers could disagree: seven rounds of a file of 500,000 ticks at 7 Hz are exactly 500,000 s, but `7 * (500000 / 7)` is 500000.00000000006. More is an error.

**`Html5Video`** was recorded on arm64 with two clips of 60 pictures without sound, at 25 and 30 pictures a second, once with `trimBefore={25}` and once without, in films of 140 frames each. 538 of the 560 frames showed the picture of these steps. 21 showed an older one, and one a newer, from the end of the round before, which is late too. Later, also on Linux arm64 only, two files with 60 pictures at 30 a second and a sound of 1.5 s and of 2.5 s, in films of 200 frames, muted and not: every frame showed the picture of these steps. With the longer sound the last picture stays until the sound is over. The warning about [the rule of `Html5Video`](#html5video-the-rule-is-not-confirmed) counts here too.

## Size and place

**The box is that of an `<img>`** with the natural size of the clip and the same style, in the same parent. Neither component has a rule of its own. `Html5Video` was recorded only at its natural size and in absolute boxes with a width and a height. Recorded in 53 cases, each beside an `<img>`, an `<Img>` and a `<canvas>`, with no difference in the box: clips of 320 x 180, 180 x 320 and 1280 x 720, in a block, an inline block, an absolute box, flex rows and columns and an `<AbsoluteFill>`, with a width, a height, both, neither, `100%` and `maxWidth`. Some of them, for the clip of 320 x 180:

| Parent | Style of the clip | Box |
|---|---|---|
| block of 500 x 400 | none | 320 x 180 |
| flex row of 500 x 400 | none | 711.109 x 400 |
| the same with `alignItems: "flex-start"` | none | 320 x 180 |
| `<AbsoluteFill>` of 900 x 760 | none | 900 x 506.25 |
| `<AbsoluteFill>` of 900 x 760 | `height: 200` | 900 x 200 |
| flex row of 500 x 400 | `width: 200` | 200 x 400 |

**The picture in the box**, recorded with the clip of 320 x 180 in a box of 150 x 150:

| Fitting | The picture | Set by the prop of `Video` | Set by CSS for `OffthreadVideo` |
|---|---|---|---|
| nothing said, or `contain` | the whole picture, 150 x 84, 33 below the top | yes | yes |
| `cover` | the whole box, with the sides cut off | yes | yes |
| `fill` | the whole box, squeezed | yes | yes |
| `none` | the natural size, centered and cut | yes | yes |
| `scale-down` | here like `contain`. In a box larger than the clip like `none` | yes | yes |

- **Without a word it is `contain` for both** (recorded), also for `OffthreadVideo`, although the default of CSS for an `img` is `fill`.
- `OffthreadVideo` and `Html5Video` follow the CSS property `object-fit`. `Video` ignores it, with every value, and follows its [prop `objectFit`](https://www.remotion.dev/docs/media/video#objectfit).
- **Place with `contain`:** the picture is centered, and each of its four edges goes to the nearest whole pixel. Half a pixel goes right or down. That rule is ours and gives all nine places that were measured, in boxes of 150 x 150, 200 x 400, 400 x 400, 500 x 200, 640 x 640 and 900 x 200. In the box of 400 x 400 the top edge is at 87.5, and the picture begins at 88.
- **Place with the other fittings:** in the boxes of 400 x 400 and 500 x 200, `none` and `scale-down` put the clip of 320 x 180 at 40, 110 and at 90, 10, which is the middle. For `Video` and `OffthreadVideo` the edges follow the same rule there: each edge goes to the nearest whole pixel. **Confirmed** on x64 with 80 new boxes, all five fittings, and the expected edges written down before: 80 of 80 for each element. 77 of the boxes had a size or a place between whole pixels.
- **The edges of `Html5Video` are not confirmed.** We draw them by this rule: the left and the upper edge go to the nearest whole pixel, and the width and the height are each rounded by themselves. It was found in 40 boxes at whole pixels, so those prove nothing. In the same 80 new boxes the line was 80 of 80, and **65 were as expected**. The left and the upper edge were right in all 80. In the 15 misses the right edge, the lower edge or both are one pixel further out in the original. All 15 are in boxes that start between whole pixels.
- **The part that a box cuts off.** The whole picture is placed on whole pixels first, by the rules above, and only then cut by the box. So for a clip of 320 x 180 with `cover` in a box of 150 x 150 at 10, 20 the whole picture is 266 px wide and starts at -48, and the box shows 58 to 208 of these 266 px. The exact cut of 70 px of the file would be wrong: compared with the pixels of 10 recorded boxes with `cover` and `none`, it was off by up to 193 of 255, and this rule gives every pixel in 7 of them for `Video` and `OffthreadVideo`. In the other three, up to 2.8 % of the pixels differ, by one step in the [weights](#scaling). (Linux x86-64, a clip of noise.)
- The drawing gets the visible part of the picture and its place, as in DrawImage for images.

A clip that `Video` cannot read gives the same places and sizes.

## Scaling

Each element has a filter of its own. All three read the four pixels around a place, from the whole picture placed as above:

| | Smaller copies from half the size down | Weights |
|---|---|---|
| `OffthreadVideo` | yes, [as for images](display-list.md#scaling-images) | in steps of 1/16, as for images |
| `Video` | **no** | in steps of 1/16, as for images |
| `Html5Video` | **no** | exact, and the result to the nearest whole number |

Recorded on Linux x86-64 with a clip of noise of 320 x 180, which is the worst case for a filter. The numbers are for 69 boxes at uneven places that show the whole picture. They give the largest difference of 255, the pixels with 4 steps or more, and the lowest SSIM of one box:

| Size | `Video` | `OffthreadVideo` |
|---|---|---|
| 0.24 to 0.30 | 15; 0.64 %; 0.99969 | 15; 0.82 %; 0.99975 |
| 0.30 to 0.40 | 16; 0.64 %; 0.99977 | 14; 0.57 %; 0.99978 |
| 0.40 to 0.49 | 16; 0.45 %; 0.99979 | 14; 0.41 %; 0.99980 |
| 0.5 | 0 | 0 |
| 0.51 to 0.70 | 17; 1.30 %; 0.99904 | 16; 0.73 %; 0.99948 |
| 0.70 to 1 | 17; 0.94 %; 0.99952 | 16; 0.82 %; 0.99957 |
| 1 to 1.05 | 16; 0.73 %; 0.99976 | 16; 0.41 %; 0.99983 |
| the two sides by different factors | 19; 1.09 %; 0.99964 | 16; 0.83 %; 0.99967 |

- **What is left** are whole rows and columns whose place falls exactly between two weights, [as with images](../drawing.md#known-differences). There one weight is off by 1/16, so the colour by at most about 1/16 of the difference of two pixels beside each other, and in a flat area by nothing. All other pixels are equal.
- **With smaller copies, `Video` would be wrong:** in a box of 101 x 57, by up to 112 in 99 % of the pixels.
- **`Html5Video`** differs by at most 1. The rule was found in 8 boxes. Then it was judged once in 64 others, 31 of them at half the size or less, with that line written down before: none was above 1, and 99.6 % of the values are equal. Of the 80 recorded boxes, 16 were left out before that: the 15 whose [edges](#size-and-place) are known to be off, because every pixel is shifted there, and the one that shows the clip at its own size, because it gave the picture that the others are compared with.

## Colours

Recorded with H.264 clips of flat colours, made by libx264. `Html5Video` was recorded at 640 x 360 and 1280 x 720 only.

| The file says | `Video` | `OffthreadVideo` | `Html5Video` |
|---|---|---|---|
| matrix, transfer and primaries, all three BT.709 or all three SMPTE 170M (BT.601, code 6), and the range | what it says | what it says | what it says |
| nothing | BT.709, limited | limited, and by the height: BT.601 up to 718, BT.709 from 720 on | by the height, limited |
| limited range and only the matrix: BT.709, or BT.601 as code 5 or 6 | that matrix | that matrix | by the height, limited |
| full range and only the matrix, BT.601 as code 5 or 6 | BT.601, full | BT.601, full | by the height, **limited** |
| limited range, primaries BT.709 and transfer sRGB, without a matrix | BT.709, limited | by the height, limited | by the height, limited |
| full range, and none of the three, at 640 x 360 or 1280 x 720 | BT.601, full | BT.601, full | not recorded: an error |

- **The height alone decides** for `OffthreadVideo` if the file says nothing. Recorded at 15 heights from 64 to 2160 for each of the widths 64, 640 and 1280, at a few widths from 64 to 2560 for the heights 64, 360 and 720, and at 15 usual sizes. The heights were found by halving, so this is not every combination. For the heights between the recorded ones the same rule is our choice.
- **No odd height was recorded.** The same rule is our choice there too, except for 719, which lies on the border: the layout refuses it wherever the height decides, for `OffthreadVideo` and `Html5Video`. After a quarter turn nobody recorded which side is the height, so a clip whose two sides would give different matrices is refused there too.
- **`Video`, if the file says nothing,** was recorded at 18 sizes from 128 x 128 to 1920 x 1080, among them heights below and above 720. That it holds at every size is our choice.
- **The other rows were recorded at 640 x 360 and 1280 x 720 only.** That a named matrix holds at every size is our choice. Full range without a matrix is an error at every other size until it is recorded.
- **Every other combination is an error** in the layout until it is recorded: any other choice of the three, or not all the same, BT.601 as code 5 (BT.470 BG) with the other two, any other matrix, a matrix without a range, limited range without a matrix apart from the row above, and a stream and a container that say different things.
- **How the numbers become RGB** is known for every pixel, and different for the elements: the formulas come with the code, in `docs/clip-colours.md`. `OffthreadVideo` is up to 3 of 255 away from what the ITU matrix gives. `Video` is too, with one exception.
- **The exception is blue in `Video`**, with BT.709 and limited range, whether the file says it or says nothing. It is up to 15 away. The factor for Cb should be 2.11 there and is 2.0. In BT.601 it is 2.0 as well, where 2.02 would be right. An earlier version of this page therefore said that the decoder takes blue from BT.601.

### VP9 in WebM

Recorded on 30 December 2026 on Linux x64, with 55 clips of flat colours and the same Remotion and Chromium as above: each row at 640 x 360 and 1280 x 720, the first also at heights of 576, 718 and 1080, and three others at 1080. `Html5Video` followed on 31 December with the same clips. Before each run we wrote down what we expected, and a cell that came out differently is an error here too, marked with "missed".

| The stream says | The track says | `Video` | `OffthreadVideo` | `Html5Video` |
|---|---|---|---|---|
| limited, no matrix | nothing, or limited range, or that with primaries BT.709 and transfer sRGB | BT.709, limited | by the height, limited | BT.601, limited |
| limited, no matrix | limited range and only the matrix: BT.709 or code 6 | what the track says | an error (missed: it goes by the height) | BT.601, limited |
| limited, no matrix | limited range and matrix, transfer and primaries, all BT.709 or all code 6 | what the track says | an error (missed: it goes by the height) | what the track says |
| limited, BT.601 as VP9 code 1 | nothing | an error (missed) | BT.601, limited | BT.601, limited |
| full, no matrix | nothing, or full range | an error (missed: BT.709, full) | BT.601, full, at 640 x 360 or 1280 x 720 | BT.601, **limited** |
| BT.709 or SMPTE 170M, limited or full | nothing, or the same | what both say | what both say | what both say |
| BT.709, limited | the same with the transfer sRGB | BT.709, limited | BT.709, limited | BT.709, limited |
| BT.709 or SMPTE 170M, limited | the other one, limited | the track | the stream | the track |
| BT.709, limited or full | BT.709 with the other range | the track | the stream | the track |

So `OffthreadVideo` reads the stream only, and `Video` believes the track where it names something. That a named matrix holds at every size, and that the height decides at the heights between the recorded ones, is our choice, as above. All other combinations are an error. The formulas are those of H.264, and every square was exact.

**`Html5Video` reads BT.601 with limited range if the stream names no matrix, unless the track names all three.** Neither the size nor full range changes that, and it is not the rule of H.264, where the height decides. In the first run 44 of 55 clips were as expected, and the 11 others all had this in common. So it was found after looking. Then it was judged once with 28 new clips, with other colours at 480 x 270, 960 x 720, 1440 x 1080 and 1080 x 1920, and the expectation written down before: 28 of 28. That it holds at all other sizes is our choice.

**So one picture of one file can have up to three results.** The decoder and the DisplayList have to know which one is meant.

## SceneOps

The element is a `video` for [`Html5Video`](https://www.remotion.dev/docs/html5-video), an `img` for [`OffthreadVideo`](https://www.remotion.dev/docs/offthreadvideo#style) and a `canvas` for [`Video`](https://www.remotion.dev/docs/media/video), as documented. Its `src` is an attribute, as for images. One new operation, from the range that is reserved for media:

| Number | Name | Fields | Meaning |
|---|---|---|---|
| 64 | SetVideo | `time: f64`, `rule: u8`, `loop: u8`, `round_from: f64`, `round_length: f64`, `fit: u8`, `fps: f64` | The element shows a picture of the video in `src`. Each SetVideo replaces the one before. |

- `time` is in seconds, from 0 to 500,000.
- `rule` is 1, 2 or 3, from the table above.
- `loop` says which row of [the table of loops](#from-the-frame-to-the-time) holds. With rule 2 it is always 0. A `<Loop>` around the clip does not count.

  | `loop` | `time` | `round_from` | `round_length` |
  |---|---|---|---|
  | 0 none | the full time | 0 | 0 |
  | 1 whole frames | already inside its round, from `round_from` to less than `round_from + round_length` | `trimBefore / fps` | `durationInFrames / fps`, more than 0 |
  | 2 whole file | the full time | `trimBefore / fps` | 0, because the writing API does not know it |

- All numbers are finite, and `0 <= round_from <= time` always holds.
- With `loop` 1 the layout does not calculate with the round. It only needs its end, for one case that was not recorded: **a picture behind the end of the round would be chosen**, because it starts within the 1 ms after `time`. That is an error. A picture is behind the end if it starts later than `round_from + round_length` minus 1 ns. The 1 ns is there because the sum is rounded, and it errs towards the error.

  For example 30 fps, `trimBefore={3}`, `durationInFrames={6}`, speed 5.99, frame 1. `time` is 0.299667 s, so the 1 ms goes up to 0.300667 s, and the round ends at 0.3 s. In `f64` the sum is 0.30000000000000004. With a track of 90 kHz it depends on the next picture:

  | It starts at tick | Chosen | |
  |---|---|---|
  | 26,999, or 0.299989 s | yes | It is before the end and is shown. |
  | 27,000, or 0.3 s | yes | It is behind the end: an error. |
  | 27,090, or 0.301 s | no | The picture before it is shown. That the 1 ms goes over the end is no error by itself. |

- `fps` is 0 with rules 1 and 2. With rule 3 it is the rate of the film, as the project wrote it, for the half frame.
- `fit` is 0 with rules 2 and 3: the CSS property `object-fit` decides, and without one it is `contain`. With rule 1 it is the prop `objectFit`: 1 `contain` (the default), 2 `cover`, 3 `fill`, 4 `none`, 5 `scale-down`.

**Who refuses what**

| Who | What | How |
|---|---|---|
| The writing API | A prop with a wrong value, such as a negative `trimBefore`, a `playbackRate` of 0 or less, a number that is not finite, or a full time of more than 500,000 s | BV3004, with the source position |
| The message reader, and the writer before it | Any field that breaks the list above | The whole message is refused, as for every operation. That is a mistake of ours and not of the project, so it has no code of its own. |
| The scene tree | SetVideo for an id that does not exist, for a text node, for an element that is not an `img` with rule 2, a `canvas` with rule 1 or a `video` with rule 3, or for a node that had the other rule before | An error, as for the other operations |
| The layout | No `src` after the message, or a file that is not among the loaded ones | BV5003, as for images |
| The layout | With `loop` 1: a frame for which a picture behind the end of the round would be chosen, [as said above](#sceneops) | BV3004 |
| The layout | With `loop` 2: no round, or more than 500,000 s of rounds, [as said above](#a-clip-that-loops-over-its-whole-length) | BV3004 |
| The layout | Anything about the colours that is not in [the table](#colours) or that is an error below it, and a file for which `info` answers ["not known" or "stream and container say different things"](#what-info-says-about-the-colours) | BV3004 |
| The layout | With rule 3: a clip with an uneven rate, or one whose file cannot tell, [as said above](#html5video-the-rule-is-not-confirmed) | BV3004 |
| The layout | With rule 3: every other clip | BV5013, a warning, [always with the same text](#html5video-the-rule-is-not-confirmed) |
| The layout | [Edits that are an error](#edits-rotation-and-the-shape-of-a-pixel), and pixels that are not square | BV3004 |
| The layout | [A background that may show at the soft edge of a clip](#open) | BV5010 |

**How long it holds.** A node that has had a SetVideo shows a video until it is removed. There is no operation that turns it back into an image, so the writing API makes a new node for that. If only `src` changes, the last SetVideo holds for the new file.

A new node gets SetVideo in the message that creates it. It is sent again only if a value changed. The layout looks at the tree after the whole message, so the order of SetVideo and `src` does not matter.

## DisplayList

No new command. Three new kinds of `Resource` are enough, and DrawImage takes them in place of an image. There are three because one picture of one file can have [three results](#colours), and perhaps also [two ways to scale it](#open).

| Kind | Number after the kind | SHA-256 |
|---|---|---|
| 1 image | 0 | the file |
| 2 font | index of the face | the file |
| **3 picture of a video. If the file names neither matrix nor range, it is BT.709.** For example in `Video`. | **number of the picture, from 0, in the order of showing** | the file |
| **4 picture of a video. If the file names neither matrix nor range, its height decides.** For example in `OffthreadVideo`. | **the same** | the file |
| **5 picture of a video. If the file does not name matrix, transfer, primaries and range, its height decides.** For `Html5Video`. | **the same** | the file |

**Rule 1 always gives kind 3, rule 2 always kind 4, and rule 3 always kind 5**, whatever the file names. Also with a named BT.709 and limited range the two differ, [in blue](#colours).

The record keeps its size, and its second field gets a name that fits all of them. Two pictures of one file are two resources, and so are the kinds of one picture. `Video`, `OffthreadVideo` and `Video` again with picture 41 of one file give two entries, and DrawImage refers to them as 0, 1, 0. **A cache of decoded pictures needs the kind in its key too.** The list holds a number and not a time, so the drawing has nothing to round, and two frames that show the same picture have the same list.

## The decoder

It has two parts, which can be written and tested apart:

- **`info(bytes)`** reads the descriptions of the tracks and the tables of the pictures, wherever they are in the file. It never reads the pictures, because a file can have several GB. It gives codec, width and height after rotation, time base, [what the file says about its colours](#what-info-says-about-the-colours), the start of each picture in the order of showing, the length of picture and sound, and whether there is sound. The layout uses it.
- **`picture(bytes, number, kind)`** gives premultiplied sRGB pixels, as `pkg/picture` does. `kind` is 3, 4 or 5, as in the DisplayList, and decides only about the colours. The result is always the same, whatever was asked before.

A picture inside a group needs those before it, so a worker should get neighbouring frames, and the decoder may keep what it has decoded. That may change the speed, never a pixel.

### What `info` says about the colours

This is a proposal, and nothing here was recorded. The layout needs it to refuse what [the colours](#colours) call an error. `info` gives one of three answers:

| Answer | When |
|---|---|
| matrix, transfer, primaries and range, each with its value or "not named" | The stream and the container do not contradict each other. The code 2, "unspecified", is "not named". |
| "stream and container say different things" | Both name one of the four, with different values. |
| "not known" | The track has another type than `avc1`, such as `avc3`, or it has several descriptions that do not say the same about the colours. Also for every codec and container other than H.264 in MP4 and VP9 in WebM, until this page describes them. |

- **No decoder is needed for H.264 in MP4.** With `avc1`, the parameter sets of the stream are in the description of the track (`avcC`), and what the container says itself is beside them (`colr`). With `avc3` they may be between the pictures. The W3C page on [MP4 as a byte stream](https://www.w3.org/TR/mse-byte-stream-format-isobmff/) names the two types for these two places.
- **`info` relies on the type.** This is our choice. An `avc1` file can still have a parameter set inside a picture. If it is one that the description does not have, the decoder stops [with an error](#errors) when it reads that picture. It never takes the new one silently.
- **If only one of the two names a value, that value counts.** This is our choice and was not recorded: the file says it once, and nothing contradicts it.
- **For VP9 in WebM** `info` gives both sides as they are, those of the stream and those of the track, because the elements [follow different ones](#vp9-in-webm). The first key picture is needed for it.
- The layout refuses the second and the third answer, and of the first everything that [the table](#colours) does not have.

## Errors

Nothing here is drawn approximately. Each of these stops the render with the element's source position:

- a container, codec or pixel format that we cannot read, by its name
- a damaged picture, with its time in the file. The one before is never shown instead.
- a parameter set inside a picture that the description of the track does not have, with the time of that picture in the file
- a clip that has sound and is not `muted`, as long as there is no mixer (BV7001). A clip without a sound track needs no `muted`.
- an address on the network
- `effects`, `onVideoFrame`, and every other prop that would change the picture and is not on this page

## Open

These must be recorded before code depends on them:

- **The length of a round** if the header of the file gives another length than its tracks. In one MKV file the sound looped by the 1.042 s of the header and not by its own 1.041667 s. Until then a loop over the whole of such a file is an error.
- **A picture behind the end of a round of whole frames** that rule 1 would choose with its 1 ms, [as said above](#sceneops). In a loop over the whole file it is not chosen. Until it is recorded, such a frame is an error, and only such a frame: that the 1 ms goes over the end is no error by itself.
- **A background behind the soft edge of a clip**: on the clip itself if it has round corners or is turned or scaled, and on an element with `overflow: hidden` around it that is turned, scaled, or round where the clip reaches a corner. On Linux arm64 the three components did not agree. `OffthreadVideo` with `cover` hid the background of a round box in 15 of 15 cases, as an opaque `<img>` does, and with `contain` it did not. `Video` and `Html5Video` never hid that one, and up to 8 % of the pixels at the edge had another colour than the simple rule gives. Turned, `Video` hid its own background and `Html5Video` did not. Until there is a rule, these cases are an error.
- **`object-position`.** Until it is recorded, it is an error.
- **A turned `Video` at half its size or less.** Which filter a transform other than a move gives there was not recorded, so it has a warning (BV5013). `Html5Video` always has one.
- **The sound of a clip that loops over its whole length.** Its round is that of the clip, so the longer of the two tracks. The record of a sound says only that it loops and has no end. A mixer that takes the end of the sound track would drift away from the picture if the sound is shorter. Until the record carries the length of the round, the sound of such a clip is an error (BV3004) if its two tracks differ in length. This has to be settled before clips have sound.
- **A file on the network that forbids reading (CORS).** The original documents that `Video` then becomes an `OffthreadVideo`, and so rule 2 would hold. It matters only once such files are loaded.
- **A clip that `Video` cannot read**, H.265 in the recording. It then shows the same pixels as `OffthreadVideo`, while its sound stays its own. Which rule chooses the picture then was not recorded.
- **Pixels that are not square:** the size is recorded, the scaling is not compared.
- **Why ties of `Html5Video`** sometimes show the older picture.
- **Colours:** the combinations that [the table](#colours) does not have, full range without a matrix at other sizes than 640 x 360 and 1280 x 720 (known only for VP9 in `Html5Video`), other codecs, and HDR with `toneMapped`.
- **A new parameter set in an earlier group of pictures.** The decoder starts at the group of the picture that it is asked for, so it does not see one that came before. The later pictures are then read with the description of the track. What the two components show for such a file was not recorded.
- **Transparent clips.** `OffthreadVideo` needs `transparent` for them.
