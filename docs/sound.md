# Mixing sound

`pkg/sound` turns the [audio records](contracts/scene-ops.md#audio-record) of the frames into samples: 48,000 a second, two channels, `f32`. [audio-timeline.md](contracts/audio-timeline.md) is the contract that it follows. No command uses it yet, so every sound is still reported as BV7001.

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
- `count`, `samples` and `range` give the samples of one file at 48,000 a second, before volume and speed, for projects that draw a sound. `count` is rounded down, as recorded in Chromium 161. `samples` gives at most 1,048,576 samples of one channel at once, the same that the mixer computes before it cuts them at full level. `range` gives the lowest and the highest one. It goes through the whole file each time, so keep its answer. A sample can be past -1 or 1: a float WAV can hold such samples, and a change of the sample rate can make them, also from an MP3 file. Chromium gives them to a project as well. None of the three changes the mixer.
- `read_sound` reads a file without mixing it. `rate` and `len` of its answer are the exact sample rate and number of samples. The mixer uses the same function.
- A sound inside its address (`data:`) is an error, because the record does not hold the file.

## Files

WAV, by Microsoft's public description: PCM with 8, 16, 24 or 32 bits and 32-bit float, with one or two channels and 3,000 to 192,000 samples a second, also with the longer header. Everything else is refused with its reason. The lowest rate is our choice, because with fewer samples a second a small file could keep a render busy for hours. The number is the lowest that the [Web Audio 1.1 draft](https://www.w3.org/TR/2026/WD-webaudio-1.1-20260922/#sample-rates) asks of a browser. A WAV file that ends before its last sample is damaged and is refused too. If a program that wrote into a pipe left the largest number as the length, the samples go to the end of the file.

MP3, by `pkg/mp3`: MPEG 1, 2 and 2.5, layer III, all nine sample rates, one or two channels, constant and variable bit rate. The file has to start with an ID3 tag, or with a frame that another one follows.

- **Start and end.** An encoder puts silence before and after the sound. If the file says how much (the note of LAME, which ffmpeg writes as well), that is taken away, and the first and last sample are those that went into the encoder. If the file says nothing, all of it is played. Recorded with Remotion 4.0.550: both of its components do the same at the start. At the end, `Html5Audio` does too, and `Audio` of `@remotion/media` plays 422 samples more in the file that was recorded.
- **Past full level.** A decoded sample past -1 or 1 is cut there. Loud music often has such samples. Chromium does the same.
- **Damage.** Bytes between two frames that are no frame are passed over. A frame that cannot be decoded is silent for as long as it lasts, for example the first one of a file that was cut at its start. A frame that is cut off at the end is left out. If no frame can be decoded, the file is refused.
- **Refused:** a sample rate or a number of channels that changes in the middle, and the free format, in which frames do not say how long they are.

[minimp3](https://github.com/lieff/minimp3) decodes the single frames. Tags, notes and the search for frames are our own code. **minimp3 has an open report of a heap overflow without any details** ([issue 144](https://github.com/lieff/minimp3/issues/144)), so nobody can check whether it still exists. This is what we did:

- We use a version with the fixes of December 2026, only its layer III decoder, and none of its code for special processor instructions.
- Our C code hands it one whole frame at a time. It checks the header, the length and the room for the samples before the decoder runs. The length of the whole sound is checked before the first frame is decoded.
- `pkg/mp3/fuzz.c` is a guided search for faults, with every frame in a block of memory of exactly its own size. On 30 December 2026 it made 8,305,715 runs on x86-64, in eight searches of 30 minutes, with checks for bad memory accesses and undefined behaviour. It found nothing. That is no proof that the fault of the report is gone.
- CI decodes a fixed set of damaged files with a check of every memory access.

All decoded files together may take 1 GiB of memory, which is about 46 minutes of stereo at 48,000 samples a second.

## Errors

| `Error` | Code | When |
|---|---|---|
| `Damaged` | BV7004 | The file contradicts itself or ends too early |
| `Unsupported` | BV7005 | The file is of a kind that cannot be read, a sound inside its address, or more than the memory limit |
| `Setting` | BV7003 | A setting of the project that does not work with this file. `feature` is `playbackRate`, `volume`, `loop` or `trimAfter` |
| `Invalid` | BV9004 | A record that breaks the contract, or a file that was not added: a fault of the caller |

The caller adds the code and the place in the project. An error of `mix` about a record names the file. An error of `add_file`, `check` and `read_sound` does not, because the caller knows it.

## What a script asks about a sound

While a script makes a frame, it can ask for the length of a sound file, for the lowest and highest sample of a channel, and for samples. `SoundFiles` in `pkg/render/src/sound_files.blood` answers with the numbers of this decoder.

- The length is that of the file: samples of each channel, samples a second, channels. The range and the samples are those at 48,000 a second, before volume and speed, so they can be past -1 and 1.
- A render reads and decodes a file when a script first asks about it, and only once. All workers get their answers from that one. They wait for each other while a file is read, and not while they take samples.
- Several workers can look for a range at the same time. They find the same one, and later it is known.
- If there is no answer, the script gets a report as JSON with `code`, `feature`, `message` and `fix`. It is the same one each time and for every worker, also if the file has come back meanwhile.
- The limit of 1 GiB counts for all files that scripts asked about together. A file that is also heard is decoded a second time for the mixer of the film and counts there once more, against that one's own 1 GiB. So a render can hold up to 2 GiB of sound. Over the limit, which file is refused depends on which one a worker asked for first. It is an error every time.

So far a script can ask only in a render whose time follows the video.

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
- A file with 48,000 samples a second at normal speed and full volume comes out with the same bits.

## Past full level

A sound past -1 or 1 is cut there **before its volume**, so 1.4 at half the volume is 0.5 and not 0.7. All sounds together are cut once more at the end.

- Recorded with Remotion 4.0.550: `Html5Audio` and `Audio` of `@remotion/media` both do this, for MP3 and for 32-bit float WAV, at 44,100 and 48,000 samples a second.
- An MP3 file is cut when it is decoded, and once more after a change of the sample rate. A float WAV is cut only after it. That is the order of `Html5Audio`.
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

Four films with one MP3 file each, at normal speed and full volume, against the sound that Remotion 4.0.550 made with `Html5Audio` on Linux x86-64. Every film starts at the same sample as ours:

| File | Difference, of 32,768 | Below the sound |
|---|---|---|
| 48,000, with the note of the encoder | at most 1.12 | 81.8 dB |
| the same file in a longer film: the sound ends at the same sample | at most 1.12 | 81.8 dB |
| 48,000, without the note | at most 1.12 | 81.7 dB |
| 44,100, with the note | at most 155 in the first 21 samples, at most 2.13 from sample 50 on | 75.6 dB, and 80.1 dB from sample 50 on |

The two filters treat the first samples of a sound that starts at once in different ways.

Eight films with a tone at 1.4 times full level, at volume 1 and 0.5, against `Html5Audio` as well:

| File | Difference, of 32,768 | In the first 50 samples |
|---|---|---|
| 48,000, WAV and MP3 | at most 1.1 | the same |
| 44,100, 32-bit float WAV | at most 1.0 | up to 48.6 |
| 44,100, MP3 | at most 8.8 | up to 37.6 |

Trims, loops and speed are not compared like this yet.
