# Pictures of a video: provisional note

**Not frozen, and not implemented.** `OffthreadVideo`, and `Video` of `@remotion/media`, are still errors. This page proposes which part decides what, so that the writing API, the layout, the drawing and a decoder can be built apart. Sound is not on this page.

**Recorded** means: the output of Remotion and `@remotion/media` 4.0.550 with Chromium 158.0.8127.2 on Linux x64, on 30 December 2026 (UTC). In the films for [which picture is shown](#which-picture), for loops and for `trimBefore`, one tab and four tabs gave the same picture in every frame, and so did the single stills that were taken. This was not compared for the size, the colours, 29.97 fps and the loop with a sound shorter than the picture: those are stills taken once, and for the sound films made once with two tabs. **Documented** means the linked public page. **Our choice** is neither. What is not known yet stands under [Open](#open).

## Who does what

1. **The writing API** turns frame, trim, speed and loop into a time in the file. It never opens the file.
2. **The layout** reads the size, the length and the times of all pictures from the start of the file, chooses one picture, and places it like an image. This needs a reader for the container but no decoder.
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

- **Sources.** The formulas and "to the end of the parent": documented, [timing](https://www.remotion.dev/docs/timing). `trimBefore` counts frames at normal speed: documented there, and recorded. Both loops are recorded at normal speed only, and the effect of `from` for sound only.
- **The end is not rounded.** Recorded: 20 frames at speed 1.5 are shown for 14 frames, and 25 for 17.
- **Only `Video` has `loop`.** [OffthreadVideo](https://www.remotion.dev/docs/offthreadvideo#looping-a-offthreadvideo) does not have it, as documented, so there it is an error (BV3004). Inside `<Loop>` the rows above hold with the frame that `<Loop>` gives.
- **`playbackRate` as a function** is [documented for `Video`](https://www.remotion.dev/docs/media/video#playbackrate). In the recorded version it is an error, and it stays one here.

### The frame rate, and how exact the time is

**`fps` is the number that the project wrote**, and not the exact fraction that the output file has. Recorded for both components with stills up to frame 999 and clips made so that the two numbers give another picture there: 29.97 is used as it is written, and does not become 30000/1001. So the two differ on purpose. With 29.97, frame 1,000,000 reads the source at 33366.7000333667 s. In the output file it is shown at 33366.6666666667 s, because [there](media.md#time) the rate is 30000/1001. On a track of 90 kHz the first is another picture.

**The writing API makes the `f64`, and nobody before the layout changes it.** It calculates `position` and `time` for each frame anew, from the frame and the written props, in the order of the formulas. It never adds up from frame to frame.

**How exact.** One operation on `f64` is wrong by at most 1.2e-16 of its result. The remainder itself adds no error. But it makes the number smaller and keeps the error that was there before. So the size of the error follows the full time, and not `time`.

- **`time`** takes four other operations, and the terms are never negative. So it is wrong by at most 4.8e-16 of the full time.
- **The writing API refuses a full time of more than 500,000 s** (BV3004), which is almost six days. It checks this before it takes the remainder, because nobody could see it afterwards. So `time` is wrong by at most 0.24 ns.
- **The layout** needs up to nine more operations: for a loop over the whole file, for the start of a picture and for the 1 ms of rule 1. Together that is at most 13 times 1.2e-16 of the larger of two numbers: the full time, and the length of all rounds before it if they were not trimmed. The layout refuses more than 500,000 s for the second one. So the error is at most 0.8 ns.

That is why the rules below allow **1 ns**. It is our choice. It cannot reach another picture by itself, because the ticks of a 90 kHz track are 11,111 ns apart.

## Which picture

The times of the pictures are those that the file says, in the order of showing. A file with a variable frame rate needs no rule of its own.

Both rules are recorded. They were compared with all 7,606 recorded frames, with no difference.

| Rule | For | The picture shown |
|---|---|---|
| 1 | `Video` | The last one that starts at most 1 ms after `time`. 1 ns more still counts (our choice). |
| 2 | `OffthreadVideo` | Round `time` to the nearest tick of the video track's time base. Then the last one that starts at or before it. Exactly in the middle goes up, and so does up to 1 ns below it (our choice). |

- **The 1 ms is fixed.** Recorded with clips of 10 and 30 fps in films of 30 and 60 fps: a picture that is 1.0 ms late is shown. One that is 1.034 ms late is not.
- **The nearest tick.** Recorded: with a time base of 1/1000 s the limit is between 0.45 and 0.55 ms, in MP4 and in WebM. A time exactly between two ticks goes up, always and not to the even one: recorded at 62.5, 187.5, 312.5, 437.5 and 562.5 ms. With 1/90000 s, a picture that is 0.044 ms late is not shown.
- **Before the first picture**, the first one is shown. Its start is not taken off the times. Recorded with a clip that starts at 0.5 s.
- **After the end**, the last one stays, also if `trimBefore` is already after the end. Recorded.

The two rules differ in ordinary films. Recorded for all 1,011 frames of a clip of 30000/1001 fps in a film of 30 fps: `Video` shows picture N up to frame 30, and N - 1 after it. `OffthreadVideo` shows N - 1 from frame 1 to 1001, and N - 2 after it.

## A clip that loops over its whole length

Only for `Video`, as said above. The round is as long as the file, and not in whole frames. Recorded: a clip of 31.25 frames starts again at 31.25, and one with 31.25 frames of picture and 45 of sound starts again at 45. Its last picture stays until then. One with 45 frames of picture and 31.25 of sound also starts again at 45 (MP4 and MKV). So the longer of the two counts.

**With `trimBefore`**, each round starts at the trimmed place and is shorter by it. Recorded: a clip of 31.25 frames with `trimBefore={5}` starts again after 26.25 frames, and again after 52.5, each time with the picture at frame 5.

The writing API does not know the length of the file. It sends the time without the loop and the start of a round, and the layout does the rest:

```text
time in the file = round_from + (time - round_from) modulo (length - round_from)
```

- **The 1 ms of rule 1 does not reach over the end of a round.** Recorded with rounds of 1.0002, 1.0005, 1.0009 and 1.0015 s in a film of 30 fps: frame 30 still shows the last picture. Inside the next round the 1 ms counts as usual.
- A remainder less than 1 ns below the length of the round counts as 0 (our choice, for the same reason as above).
- The length of all rounds before this one, not trimmed, may not be more than 500,000 s ([why](#the-frame-rate-and-how-exact-the-time-is)). Beyond that it is an error.
- If `round_from` is at or after the end of the file, there is no round. What is shown then was not recorded, so it is an error.

## Size and place

**The box is that of an `<img>`** with the natural size of the clip and the same style, in the same parent. Neither component has a rule of its own. Recorded in 53 cases, each beside an `<img>`, an `<Img>` and a `<canvas>`, with no difference in the box: clips of 320 x 180, 180 x 320 and 1280 x 720, in a block, an inline block, an absolute box, flex rows and columns and an `<AbsoluteFill>`, with a width, a height, both, neither, `100%` and `maxWidth`. Some of them, for the clip of 320 x 180:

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
| `scale-down` | like `contain`. A box larger than the clip was not recorded. | yes | yes |

- **Without a word it is `contain` for both** (recorded), also for `OffthreadVideo`, although the default of CSS for an `img` is `fill`.
- `OffthreadVideo` follows the CSS property `object-fit`. `Video` ignores it, with every value, and follows its [prop `objectFit`](https://www.remotion.dev/docs/media/video#objectfit).
- **Place with `contain`:** the picture is centered, and each of its four edges goes to the nearest whole pixel. That rule is ours and gives all eight places that were measured, in boxes of 150 x 150, 200 x 400, 900 x 200, 500 x 200 and 640 x 640. For other fittings it is a proposal until it is recorded.
- The drawing gets the visible part of the picture and its place, as in DrawImage for images.

A clip that `Video` cannot read gives the same places and sizes.

## Colours

Recorded with H.264 clips of six flat colours, made by libx264, in 640 x 360 and 1280 x 720. The matrix and the range are what the file says, for both components. If it does not say:

| The file says | `Video` | `OffthreadVideo` |
|---|---|---|
| no matrix, limited range or nothing about it | BT.709 | BT.601 in 640 x 360, BT.709 in 1280 x 720 |
| no matrix, full range | BT.601 | BT.601 |

Every channel is within 2 of 255 of what the ITU matrix gives, with one exception: in `Video`, with limited range and BT.709, blue is up to 7 away. There the blue channel is almost that of BT.601. The cause is not known.

**So one picture of one file can have two results**, one for each component. The decoder and the DisplayList have to know which one is meant.

## SceneOps

The element is an `img` for [`OffthreadVideo`](https://www.remotion.dev/docs/offthreadvideo#style) and a `canvas` for [`Video`](https://www.remotion.dev/docs/media/video), as documented. Its `src` is an attribute, as for images. One new operation, from the range that is reserved for media:

| Number | Name | Fields | Meaning |
|---|---|---|---|
| 64 | SetVideo | `time: f64`, `rule: u8`, `loop: u8`, `round_from: f64`, `round_length: f64`, `fit: u8` | The element shows a picture of the video in `src`. Each SetVideo replaces the one before. |

- `time` is in seconds, from 0 to 500,000.
- `rule` is 1 or 2, from the table above.
- `loop` says which row of [the table of loops](#from-the-frame-to-the-time) holds. With rule 2 it is always 0. A `<Loop>` around the clip does not count.

  | `loop` | `time` | `round_from` | `round_length` |
  |---|---|---|---|
  | 0 none | the full time | 0 | 0 |
  | 1 whole frames | already inside its round, from `round_from` to less than `round_from + round_length` | `trimBefore / fps` | `durationInFrames / fps`, more than 0 |
  | 2 whole file | the full time | `trimBefore / fps` | 0, because the writing API does not know it |

- All numbers are finite, and `0 <= round_from <= time` always holds.
- With `loop` 1 the layout does not calculate with the round. It only needs it to refuse a round that is longer than the rest of the file.
- `fit` is 0 with rule 2: the CSS property `object-fit` decides, and without one it is `contain`. With rule 1 it is the prop `objectFit`: 1 `contain` (the default), 2 `cover`, 3 `fill`, 4 `none`. 5 `scale-down` is reserved until a box larger than the clip is recorded.

**Who refuses what**

| Who | What | How |
|---|---|---|
| The writing API | A prop with a wrong value, such as a negative `trimBefore`, a `playbackRate` of 0 or less, a number that is not finite, an `objectFit` of `scale-down` (as long as that is open), a full time of more than 500,000 s, or a loop at another speed than 1 (as long as that is [open](#open)) | BV3004, with the source position |
| The message reader, and the writer before it | Any field that breaks the list above | The whole message is refused, as for every operation. That is a mistake of ours and not of the project, so it has no code of its own. |
| The scene tree | SetVideo for an id that does not exist, for a text node, for an element that is not an `img` with rule 2 or a `canvas` with rule 1, or for a node that had the other rule before | An error, as for the other operations |
| The layout | No `src` after the message, or a file that is not among the loaded ones | BV5003, as for images |
| The layout | With `loop` 1: a round that ends more than 1 ns after the last picture of the file does. In every frame, not only in those after it. | BV3004 |
| The layout | With `loop` 2: `round_from` at or after the end of the file, or more than 500,000 s of rounds, as said above | BV3004 |

**How long it holds.** A node that has had a SetVideo shows a video until it is removed. There is no operation that turns it back into an image, so the writing API makes a new node for that. If only `src` changes, the last SetVideo holds for the new file.

A new node gets SetVideo in the message that creates it. It is sent again only if a value changed. The layout looks at the tree after the whole message, so the order of SetVideo and `src` does not matter.

## DisplayList

No new command. Two new kinds of `Resource` are enough, and DrawImage takes them in place of an image. There are two because [the colours](#colours) of the components differ, and also [how they are scaled](#open). This is a proposal.

| Kind | Number after the kind | SHA-256 |
|---|---|---|
| 1 image | 0 | the file |
| 2 font | index of the face | the file |
| **3 picture of a video, as in `Video`** | **number of the picture, from 0, in the order of showing** | the file |
| **4 the same, as in `OffthreadVideo`** | **the same** | the file |

The record keeps its size, and its second field gets a name that fits all of them. Two pictures of one file are two resources. The list holds a number and not a time, so the drawing has nothing to round, and two frames that show the same picture have the same list.

## The decoder

It has two parts, which can be written and tested apart:

- **`info(bytes)`** reads the container only: codec, width and height after rotation, time base, matrix and range of the colours, the start of each picture in the order of showing, the length of picture and sound, and whether there is sound. The layout uses it.
- **`picture(bytes, number, rule)`** gives premultiplied sRGB pixels, as `pkg/picture` does. `rule` is 1 for `Video` and 2 for `OffthreadVideo`, and decides only about the colours. The result is always the same, whatever was asked before.

A picture inside a group needs those before it, so a worker should get neighbouring frames, and the decoder may keep what it has decoded. That may change the speed, never a pixel.

## Errors

Nothing here is drawn approximately. Each of these stops the render with the element's source position:

- a container, codec or pixel format that we cannot read, by its name
- a damaged picture, with its time in the file. The one before is never shown instead.
- a clip that has sound and is not `muted`, as long as there is no mixer (BV7001). A clip without a sound track needs no `muted`.
- an address on the network
- `effects`, `onVideoFrame`, and every other prop that would change the picture and is not on this page

## Open

These must be recorded before code depends on them:

- **The length of a round** if the header of the file gives another length than its tracks. In one MKV file the sound looped by the 1.042 s of the header and not by its own 1.041667 s. Until then a loop over the whole of such a file is an error.
- **A loop at another speed**, over whole frames or over the whole file. Until then the writing API refuses it.
- **A loop over whole frames that is longer than the rest of the file**, such as 30 frames of a file of 10. Until then the layout refuses it.
- **Placing** with `cover`, `fill` and `none`: how the edges are rounded. And `object-position`: until then it is an error.
- **`scale-down`** in a box that is larger than the clip. Until then the layout refuses it for `OffthreadVideo`, and the writing API refuses the prop.
- **Scaling.** The rules for [scaling images](display-list.md#scaling-images) are recorded for images. A scaled picture of one H.264 clip without a matrix differed by up to 77 of 255 between `Video` and `OffthreadVideo`, at the same place and size. Part of that can be [the matrix](#colours). How much is left was not measured. Until it is, a `canvas` needs rules of its own.
- **A clip that `Video` cannot read**, H.265 in the recording. It then shows the same pixels as `OffthreadVideo`, while its sound stays its own. Which rule chooses the picture then was not recorded.
- **Rotation** and pixels that are not square.
- **Edit lists.** The recorded clip that starts at 0.5 s was not checked for one.
- **Colours:** from which size on `OffthreadVideo` takes BT.709 for a clip that names no matrix, and whether the width or the height decides. Until then such a clip in another size than the two recorded ones is an error in the layout. Also the blue channel of `Video`, other codecs, how the smaller colour planes are enlarged, and HDR with `toneMapped`.
- **Transparent clips.** `OffthreadVideo` needs `transparent` for them.
