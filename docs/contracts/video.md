# Pictures of a video: provisional note

**Not frozen, and not implemented.** `OffthreadVideo`, and `Video` of `@remotion/media`, are still errors. This page proposes which part decides what, so that the writing API, the layout, the drawing and a decoder can be built apart. Sound is not on this page.

The rules marked **recorded** come from the output of Remotion and `@remotion/media` 4.0.550 with Chromium 158.0.8127.2 on Linux x64, on 30 December 2026 (UTC). In each film, one tab and four tabs gave the same picture in every frame, and so did the single stills that were taken. The two rules for the picture were compared with all 7,606 recorded frames, with no difference. Rules marked **documented** come from the public pages [timing](https://www.remotion.dev/docs/timing), [OffthreadVideo](https://www.remotion.dev/docs/offthreadvideo) and [Video](https://www.remotion.dev/docs/media/video). Everything else is our own choice, or it is listed under [Open](#open).

## Who does what

1. **The writing API** turns frame, trim, speed and loop into a time in the file. It never opens the file.
2. **The layout** reads the size, the length and the times of all pictures from the start of the file, chooses one picture, and places it like an image. This needs a reader for the container but no decoder.
3. **The drawing** gets "picture 41 of this file". It decodes that picture and draws it like an image.

The picture depends only on the file and on what one message says. It never depends on the frame before, so workers may take frames in any order.

## From the frame to the time

`frame` is the frame that the component's children would see without its own timing props, `rate` is `playbackRate`, and `fps` is that of the composition, as the project wrote it.

```text
position = trimBefore + (frame - from) * rate
time     = position / fps          in seconds
```

- The effect of `from` is recorded for sound only.
- `trimBefore` counts frames of the film at normal speed, and is not sped up. Documented and recorded.
- With `loop` and `durationInFrames`, `(frame - from) * rate` is taken modulo `durationInFrames`. Documented, and recorded at normal speed.
- The clip is there while `frame - from` is less than `durationInFrames / rate`, without rounding. Recorded: 20 frames at speed 1.5 are shown for 14 frames, and 25 for 17.
- `playbackRate` as a function is documented for `Video`. In the recorded version it is an error, and it stays one here.

## Which picture

The times of the pictures are those that the file says, in the order of showing. A file with a variable frame rate needs no rule of its own.

| Rule | For | The picture shown |
|---|---|---|
| 1 | `Video` | The last one that starts at most 1 ms after `time` |
| 2 | `OffthreadVideo` | Round `time` to the nearest tick of the video track's time base. Then the last one that starts at or before it. |

- **The 1 ms is fixed.** Recorded with clips of 10 and 30 fps in films of 30 and 60 fps: a picture that is 1.0 ms late is shown. One that is 1.034 ms late is not.
- **The nearest tick.** Recorded: with a time base of 1/1000 s the limit is between 0.45 and 0.55 ms, in MP4 and in WebM. A time exactly between two ticks goes up, always and not to the even one: recorded at 62.5, 187.5, 312.5, 437.5 and 562.5 ms. With 1/90000 s, a picture that is 0.044 ms late is not shown.
- **Before the first picture**, the first one is shown. Its start is not taken off the times. Recorded with a clip that starts at 0.5 s.
- **After the end**, the last one stays, also if `trimBefore` is already after the end. Recorded.

The two rules differ in ordinary films. Recorded for all 1,011 frames of a clip of 30000/1001 fps in a film of 30 fps: `Video` shows picture N up to frame 30, and N - 1 after it. `OffthreadVideo` shows N - 1 from frame 1 to 1001, and N - 2 after it.

**Rounding.** `time` is an `f64`, so 11 frames may come out as 11.000000000000002. In rule 1, count a picture up to 1 ns beyond the limit too. In rule 2, a time up to 1 ns below the middle of two ticks counts as the middle, so it goes up.

## A clip that loops over its whole length

`Video` has this. `loop` is not documented for `OffthreadVideo` and was not tried with it, so there it is an error. The round is as long as the file, and not in whole frames. Recorded: a clip of 31.25 frames starts again at 31.25, and a clip with 31.25 frames of picture and 45 frames of sound starts again at 45. Its last picture stays until then. Sound that is shorter than the picture was not recorded.

**With `trimBefore`**, each round starts at the trimmed place and is shorter by it. Recorded: a clip of 31.25 frames with `trimBefore={5}` starts again after 26.25 frames, and again after 52.5, each time with the picture at frame 5.

The writing API does not know the length of the file. It sends the time without the loop and the start of a round, and the layout does the rest:

```text
time in the file = round_from + (time - round_from) modulo (length - round_from)
```

- **The 1 ms of rule 1 does not reach over the end of a round.** Recorded with rounds of 1.0002, 1.0005, 1.0009 and 1.0015 s in a film of 30 fps: frame 30 still shows the last picture. Inside the next round the 1 ms counts as usual.
- A remainder less than 1 ns below the length of the round counts as 0.
- If `round_from` is at or after the end of the file, there is no round. What is shown then was not recorded, so it is an error.

## Size

Recorded with a clip of 320 x 180 in boxes whose width and height are both given:

| Fitting | The picture in a box of 150 x 150 at 60, 10 |
|---|---|
| nothing said, or `contain` | the whole picture, 150 x 84, at 60, 43 |
| `cover` | the whole box, with the sides cut off |
| `fill` | the whole box, squeezed |

- **Without a word it is `contain` for both**, also for `OffthreadVideo`, although the default of CSS for an `img` is `fill`.
- `OffthreadVideo` follows the CSS property `object-fit`. `Video` ignores it and follows its prop `objectFit`.

A clip that `Video` cannot read gives the same places and sizes.

## SceneOps

The element is an `img` for `OffthreadVideo` and a `canvas` for `Video`, as documented. Its `src` is an attribute, as for images. One new operation, from the range that is reserved for media:

| Number | Name | Fields | Meaning |
|---|---|---|---|
| 64 | SetVideo | `time: f64`, `rule: u8`, `looped: bool`, `round_from: f64`, `fit: u8` | The element shows a picture of the video in `src`. Each SetVideo replaces the one before. |

- `time` is in seconds, 0 or more.
- `rule` is 1 or 2, from the table above.
- `looped` is only for a loop over the whole length. It is never set with rule 2.
- `round_from` is `trimBefore / fps` if `looped` is set, and 0 otherwise.
- `fit` is 0 for `OffthreadVideo`: the CSS property `object-fit` decides, and without one the picture is fitted like `contain`. For `Video` it is the prop `objectFit`: 1 `contain` (the default), 2 `cover`, 3 `fill`, 4 `none`, 5 `scale-down`. The CSS property has no effect there. The names are documented, and 1 to 3 are [recorded](#size). 4 and 5 are errors until they are recorded.

A new node gets SetVideo in the message that creates it. It is sent again only if a value changed.

## DisplayList

No new command. A third kind of `Resource` is enough, and DrawImage takes it in place of an image:

| Kind | Number after the kind | SHA-256 |
|---|---|---|
| 1 image | 0 | the file |
| 2 font | index of the face | the file |
| **3 picture of a video** | **number of the picture, from 0, in the order of showing** | the file |

The record keeps its size, and its second field gets a name that fits all three. Two pictures of one file are two resources. The list holds a number and not a time, so the drawing has nothing to round, and two frames that show the same picture have the same list.

## The decoder

It has two parts, which can be written and tested apart:

- **`info(bytes)`** reads the container only: codec, width and height after rotation, time base, the start of each picture in the order of showing, the length of picture and sound, and whether there is sound. The layout uses it.
- **`picture(bytes, number)`** gives premultiplied sRGB pixels, as `pkg/picture` does. The result for a number is always the same, whatever was asked before.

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

- **The size** if CSS gives no width, no height or neither, and `objectFit` with `none` and `scale-down`. Until then a missing width or height is an error.
- **Scaling.** The rules for [scaling images](display-list.md#scaling-images) are recorded for images. A scaled picture of one H.264 clip differed by up to 77 of 255 between `Video` and `OffthreadVideo`, at the same place and size. So a `canvas` needs rules of its own.
- **A clip that `Video` cannot read**, H.265 in the recording. It then shows the same pixels as `OffthreadVideo`, while its sound stays its own. Which rule chooses the picture then was not recorded.
- **Rotation** and pixels that are not square.
- **Edit lists.** The recorded clip that starts at 0.5 s was not checked for one.
- **The length in the header** of a file, if it is not that of its sound or picture. In one MKV file the sound looped by the 1.042 s of the header and not by its own 1.041667 s.
- **Colours:** BT.601 and BT.709, full and limited range, how the smaller colour planes are enlarged, and HDR with `toneMapped`. The two components do differ. A green drawn as (0, 200, 90) into an H.264 clip without colour tags was (0, 175, 90) in `Video` and (0, 200, 89) in `OffthreadVideo`. The cause is not known.
- **Transparent clips.** `OffthreadVideo` needs `transparent` for them.
