# Sound

What a film sounds like, from the [audio records](scene-ops.md#audio-record) of its frames. The mixer that follows this page is [`pkg/sound`](../sound.md). The [render command](../render.md) uses it for videos.

**The samples of a frame depend only on the records of that frame and on the files.** Nothing is kept or added up from one frame to the next. So it makes no difference which worker evaluates a frame, or in which order.

The output has 48,000 samples a second, two channels, `f32`. The records of a frame are added in the order of the list, and the sum is cut off at -1 and 1. It is never turned down as a whole. No NaN and no infinite sample leaves the mixer.

## Where the samples are

Frame `n` has the samples from `samples_before(n)` up to, but not including, `samples_before(n + 1)`. A film of `n` frames has `samples_before(n)` samples. The function is `bvideo.samples_before` in `pkg/video`. It computes from frame zero with exact fractions and rounds down.

These are the only places where a time is rounded to a sample:

| What | Rule | Function in `pkg/video` |
|---|---|---|
| Where a sound begins in the film | `samples_before` of the frame in which it began, so rounded down. If it began before the film, minus `samples_before` of the frames in between | `bvideo.sound_start` |
| Where `trim_start` and `trim_end` are in the file | the nearest sample of the file | `bvideo.file_sample` |
| Where round `k` of a loop begins, counted from the start of the sound | the sample of the file nearest to `k * length`. The length itself is not rounded, or a loop would drift | `bvideo.round_start` |

**The directions are on purpose. Do not make them the same.**

- A start is rounded down, because it is a whole frame, and the picture of that frame begins at the same `samples_before`. Sound and picture stay together, two sounds that follow each other have no gap, and `@remotion/media` was recorded doing the same.
- A trim is rounded to the nearest sample, because projects compute it in seconds. `4.1 * 30` gives a little less than 123, and rounding down would lose a sample there. `Html5Audio` was recorded doing the same, at both ends of the part.

For output sample `s` and a sound that begins at `start`, the place in the file is

```text
file_sample(trim_start) + (s - start) * file_rate / 48000 * playback_rate
```

in samples of the file, computed in `f64` in this order. Between two samples of the file, the mixer resamples. `playback_rate` changes the pitch.

The part that is heard ends before `file_sample(trim_end)` or at the end of the file, whichever comes first. After that there is silence. For the resampler, the samples outside of this part are silence, too.

With `looped`, call what follows the first `+` the way `t`. The length of a round is the way from `trim_start` to `trim_end` or to the end of the file, from `bvideo.file_place`, which does not round. `t` is in round `k = bvideo.round_at(t, length)`, and the place in the file is `file_sample(trim_start) + t - round_start(k, length)`. So a length of 3203.2 samples gives rounds of 3,203 and 3,204 samples, without a gap. The longer ones go on with the next sample of the file, or with one sample of silence if the file has no more. A `trim_end` after the last sample of the file is an error (BV7003): the round then goes on in silence, and where the next one starts was not recorded. A length of less than one sample is an error (BV7003). For the resampler, the round before and the one after are the neighbours.

For an MP3 file, the file begins and ends where the sound that was encoded did, if the file says where that is. What an encoder adds before and after does not count.

## From one frame to the next

Each frame is mixed alone, so a speed that changes in the middle of a sound would jump to another place in the file. No frame can see that alone, and which frames one worker has must not matter. So **whoever puts the records of all frames together compares each frame with the next one, before anything is written.** The render command does it in its check.

Two records of frames `n` and `n + 1` are the same sound if source, asset, `looped` and the frame in which they began (`n - local_frame`) are equal. If a sound goes on, but only with another `playback_rate`, that is an error (BV7003) at frame `n + 1`. Several sounds can come from one place in the source, for example in a list. Then it is an error only if a speed is new and another one is gone.

`volume` may change. So may `trim_start`: it was recorded in both components that each frame is then heard from its own place. A `trim_end` that changes is taken in the same way for `Html5Audio`. For `Audio` of `@remotion/media` it was not recorded, so there it is the same error as a speed. Its records are those with a `mono_volume` of 1.

## Loudness

`volume` is one value for a whole frame, and it changes from one frame to the next in a step. A file with one channel is heard on both sides, each `volume * mono_volume` as loud. A file with two channels is not changed by `mono_volume`.

A sound past -1 or 1 is cut there before its volume, after the change of the sample rate. An MP3 file is cut when it is decoded, too.

## What is an error

The mixer never leaves out a sound or plays it differently in silence. Each of these stops the film, with the file or the setting in the message:

- a `playback_rate` that takes more than 64 samples of the file for one of the film (BV7003, `playbackRate`). The message gives the largest speed for this file,
- a volume of more than 1e200, with `mono_volume` if the file has one channel (BV7003, `volume`). Up to there, the sum of all sounds is a finite number,
- a loop with a round shorter than one sample (BV7003, `loop`),
- a loop whose `trim_end` is after the last sample of the file (BV7003, `trimAfter`),
- a file that is damaged or cut off (BV7004), or of a kind that is not supported (BV7005).

## Compared with Remotion

Recorded with Remotion 4.0.550 on Linux x86-64, from its output only. `Html5Audio` is also called `Audio` in `remotion`. The other one is `Audio` of `@remotion/media`.

| | `Html5Audio` | `@remotion/media` | Here |
|---|---|---|---|
| Start that is no whole sample | nearest sample | rounded down | rounded down: at most 1 sample away from `Html5Audio` |
| Length of the film that is no whole sample | nearest sample | rounded up | rounded down: at most 1 sample away from both |
| Changing volume | in blocks of 4,096 samples of the file, rounded to 1/97. In a fade of one second at 30 fps, up to 4.2 dB away from the value of the frame | on every frame | on every frame |
| File with one channel | 0.7071 as loud, 3 dB less | as loud as it is | follows each component |
| Loop of a file that is no whole number of frames | silent at the beginning of each round until the next whole frame, for up to 33 ms at 30 fps | no gap | no gap |
| Trim that is no whole sample | nearest sample, at the start and at the end | start rounded down, end rounded up | nearest sample: at most 1 sample away from `@remotion/media` |
| Loop of trims that are no whole sample | one sample of silence between some rounds | no gap | no gap |
| End of an MP3 file | where the sound ended | in the file that was measured, 422 samples later | where the sound ended |
| The same file twice, with the same start, trim and length | heard once, the first | heard once, the last | follows each component |

## Not decided

- How the writing API learns the length of a file. It needs it for a `volume` function in a loop, which gets the frame of the round.
