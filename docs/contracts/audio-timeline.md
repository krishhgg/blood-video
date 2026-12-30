# Sound

What a film sounds like, from the [audio records](scene-ops.md#audio-record) of its frames. The mixer that follows this page is not built yet, and until then every sound is reported as BV7001.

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

With `looped`, call what follows the first `+` the way `t`. The length of a round is the way from `trim_start` to `trim_end`, or to the end of the file if there is no `trim_end`, from `bvideo.file_place`, which does not round. `t` is in round `k = bvideo.round_at(t, length)`, and the place in the file is `file_sample(trim_start) + t - round_start(k, length)`. So a length of 3203.2 samples gives rounds of 3,203 and 3,204 samples, without a gap. The longer ones go on with the next sample of the file, or with one sample of silence if the file has no more. A length of less than one sample is an error. So is a `trim_end` whose nearest sample is behind the end of the file (BV7003): Remotion makes such a round as long as the trims say, with silence after the end of the file, and where the next one begins was not recorded. For the resampler, the round before and the one after are the neighbours.

For an MP3 file, the file begins and ends where the sound that was encoded did, if the file says where that is. What an encoder adds before and after does not count.

## From one frame to the next

Each frame is mixed alone, so a speed that changes in the middle of a sound would jump to another place in the file. No frame can see that alone, and which frames one worker has must not matter. So **whoever puts the records of all frames together compares each frame with the next one, before anything is written.** The render command does it in its check.

Two records of frames `n` and `n + 1` are the same sound if source, asset, `looped` and the frame in which they began (`n - local_frame`) are equal. If a sound goes on, but only with another `playback_rate`, that is an error (BV7003) at frame `n + 1`. Several sounds can come from one place in the source, for example in a list. Then it is an error only if a speed is new and another one is gone.

`volume` may change. So may `trim_start`: it was recorded in both components that each frame is then heard from its own place. A `trim_end` that changes is taken in the same way for `Html5Audio`. For `Audio` of `@remotion/media` it was not recorded, so there it is the same error as a speed. Its records are those with a `mono_volume` of 1.

## Loudness

`volume` is one value for a whole frame, and it changes from one frame to the next in a step. A file with one channel is heard on both sides, each `volume * mono_volume` as loud. A file with two channels is not changed by `mono_volume`.

A `volume` function in a loop gets the frame of the round, with its fraction: `local_frame` minus the exact place `k * length` in frames of the film, and never less than 0. `k` is the same round as above. If the sound is first heard in the middle of its first round, the function counts from there until the second one. For this the writing API asks the host for the length of the file, as [its README](../../packages/api/README.md#a-volume-function-in-a-loop) says.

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

- Which frame a `volume` function gets in a loop with another speed than normal that also has a trim or is first heard in the middle, and in the rest of a later round that is first heard in the middle. Until it is recorded, that is an error (BV7003).
- Where the second round begins if `trim_end` is behind the end of the file.
