# Mixing sound

`pkg/sound` turns the [audio records](contracts/scene-ops.md#audio-record) of the frames into samples: 48,000 a second, two channels, `f32`. [audio-timeline.md](contracts/audio-timeline.md) is the contract that it follows. The [render command](render.md) uses it for videos.

```blood
let m = bvideo.sound.Mixer.new(rate)
for clip in scene.audio { if m.lacks(clip.asset) { m.add_file(clip.asset, bytes)? } }
for clip in scene.audio { m.check(scene.frame, clip)? }
m.mix(scene.frame, scene.audio, mut samples)?
```

- `add_file` decodes a file and keeps it. The mixer opens nothing itself, so the caller reads the file.
- `mix` appends the samples of one frame, left and right in turn. They depend only on the records of that frame and on the files. The frames can be mixed in any order.
- `check` finds what `mix` would refuse in a record, without mixing. So a program can look at a whole film before it makes the first frame. If every file was added and `check` accepted every record, `mix` does not fail. If it does fail, it has appended nothing.
- A `volume` over 1e200 is an error. That limit is our own choice, far above any real use: up to there, the sum of all sounds is a number that an `f64` can hold, so `check` can promise that `mix` will not fail.
- One mixer is enough for a film. It keeps the decoded samples of every file, 4 bytes for each sample of each channel.
- `read_sound` reads a file without mixing it. `rate` and `len` of its answer are the exact sample rate and number of samples. The mixer uses the same function.
- A sound inside its address (`data:`) is an error, because the record does not hold the file.

## Files

WAV, by Microsoft's public description: PCM with 8, 16, 24 or 32 bits and 32-bit float, with one or two channels and up to 192,000 samples a second, also with the longer header. Everything else is refused with its reason. A file that ends before its last sample is damaged and is refused too. If a program that wrote into a pipe left the largest number as the length, the samples go to the end of the file.

All decoded files together may take 1 GiB of memory, which is about 46 minutes of stereo at 48,000 samples a second.

## Errors

| `Error` | Code | When |
|---|---|---|
| `Damaged` | BV7004 | The file contradicts itself or ends too early |
| `Unsupported` | BV7005 | The file is of a kind that cannot be read, a sound inside its address, or more than the memory limit |
| `Setting` | BV7003 | A setting of the project that does not work with this file. `feature` is `playbackRate`, `volume`, `loop` or `trimAfter` |
| `Invalid` | BV9004 | A record that breaks the contract, or a file that was not added: a fault of the caller |

The caller adds the code and the place in the project. An error of `mix` about a record names the file. An error of `add_file`, `check` and `read_sound` does not, because the caller knows it.

## Between two samples

A file with another sample rate, or another speed, needs values between its samples. They come from a windowed sinc, `sin(pi x) / (pi x)` under a Kaiser window. Both are textbook formulas.

| Setting | Value |
|---|---|
| Reach | 32 zeros of the sinc on each side |
| Window | Kaiser, with 10 as its shape |
| Table | 512 rows from one zero to the next, and a straight line between two rows |

- If the film has fewer samples than the file, or the speed is higher than normal, the filter gets wider and lets less through. Otherwise tones that are too high for the film would come back as other tones.
- At most 64 samples of the file may go into one of the film: a file with 192,000 samples a second 16 times as fast, or one with 48,000 64 times. A higher speed is an error.
- The table is made with `+ - * /` only, so every processor gets the same bits. A test compares them with a recorded checksum.
- A file with 48,000 samples a second at normal speed and full volume comes out with the same bits, up to full level.

## Past full level

A sound past -1 or 1 is cut there **before its volume**, so 1.4 at half the volume is 0.5 and not 0.7. All sounds together are cut once more at the end.

- Recorded with Remotion 4.0.550: `Html5Audio` and `Audio` of `@remotion/media` both do this for 32-bit float WAV, at 44,100 and 48,000 samples a second.
- The cut comes after a change of the sample rate, not before it. That is the order of `Html5Audio`.
- For `Audio` of `@remotion/media` with files at 44,100, the order could not be found out. We use the same one.
- At a speed other than 1, we cut after rate and speed are changed, which is one step here. That was not recorded.

## How good it is

Tones at half of full level, against the exact sine. The number is how far the error is below the tone, for the worst of five tones.

| File | Speed | Tones up to | Error below the tone |
|---|---|---|---|
| 44,100 | 1 | 18,000 Hz | 102.7 dB |
| 22,050 | 1 | 9,000 Hz | 102.7 dB |
| 32,000 | 1 | 13,000 Hz | 103.7 dB |
| 96,000 | 1 | 18,000 Hz | 113.3 dB |
| 48,000 | 1.1 | 16,000 Hz | 105.1 dB |
| 44,100 | 0.5 | 18,000 Hz | 102.7 dB |
| 44,100 | 1.9 | 9,400 Hz | 111.7 dB |

- The line is 90 dB, and 60 dB for a tone that the film cannot hold, measured well above the limit: 30,000 to 60,000 Hz after the speed. Both hold in every case that is tested.
- Close to the limit it is worse, because the step from what is kept to what is not has a width. From about 90 % of half the lower sample rate on, a tone gets quieter, and just above the limit some of it comes back.
- These are tests against mathematics. Nobody has listened yet.

Four films with a 32-bit float WAV file at 1.4 times full level, at volume 1 and 0.5, against the sound that Remotion 4.0.550 made with `Html5Audio` on Linux x86-64:

| File | Difference, of 32,768 | In the first 50 samples |
|---|---|---|
| 48,000 | at most 1.1 | the same |
| 44,100 | at most 1.0 | up to 48.6 |

Trims, loops and speed are not compared like this yet.
