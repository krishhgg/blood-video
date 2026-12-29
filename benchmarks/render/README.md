# Render benchmark

How long `blood-video render` takes, and which part takes how much. `project/` is 12 seconds of animated boxes in three scenes: 360 frames of 1920x1080. The prop `items` says how many animated elements a scene has. It has no text, images or shadows, so it does not stand for a normal video.

```sh
blood build bvideo.render.main --release -o out/blood-video
node benchmarks/render/measure.mjs out/blood-video            # PNG files, on any system
node benchmarks/render/measure.mjs out/blood-video --video    # MP4, where there is an encoder
```

On a Mac, `--video` uses its hardware encoder for many minutes. An encoder that hangs can take the whole system down, so do not start this on a Mac that somebody works on. The time of Apple's encoder is not measured yet.

Before each run, the script waits until others use at most 40 % of the machine, for 10 minutes at most. `--quiet` and `--wait` change both. The load at the start stands beside each result. Three rounds with 40 and 160 items at 1, 4 and 8 workers are 18 runs, or 24 on Linux.

The time of a part is the elapsed time inside a worker, so it also counts waiting for a processor. On Linux the setting "1 worker on 1 core" runs everything in series, and the output says how much of the processor time the parts add up to. If that is far from 100 %, something else used the core or the disk was slow, and the split must not be used. Storing many PNG files can wait a long time for the disk. `TMPDIR=/dev/shm` puts them in memory: with it the parts were 100 to 101 % on a machine that others used too.

## Results on Linux arm64

**Measured under load**, on a machine with 16 cores that others used too, on 29 December 2026. PNG files, three runs for each setting, median (lowest to highest). Bundling is not included; it took 0.3 s of processor time.

| Elements, workers | Processor time in s | Wall time in s | Load by others before the run | First frame in s | Peak memory |
|---|---|---|---|---|---|
| 40, 1 | 9.8 (9.7-9.8) | 12.6 (12.3-13.4) | 13-99 % | 0.68 | 33 MB |
| 40, 4 | 9.9 (9.9-10.0) | 5.2 (3.8-9.1) | 88-99 % | 0.30 | 94 MB |
| 40, 8 | 10.1 (10.1-10.3) | 4.2 (3.4-5.3) | 78-100 % | 0.31 | 174 MB |
| 160, 1 | 14.9 (14.9-14.9) | 18.8 (16.0-30.2) | 97-99 % | 2.50 | 36 MB |
| 160, 4 | 15.0 (14.9-15.4) | 6.7 (5.2-8.6) | 34-100 % | 0.85 | 103 MB |
| 160, 8 | 15.5 (15.4-15.6) | 3.7 (2.8-4.3) | 35-97 % | 0.42 | 192 MB |

The wall times depend on the load.

Processor time of the parts in ms for each frame, from three more runs with one worker on one core and files in memory. The parts were 100 to 101 % of the processor time seen from outside.

| Part | 40 elements | 160 elements |
|---|---|---|
| JavaScript in the check | 1.54 | 5.99 |
| Layout in the check | 0.11 | 0.50 |
| JavaScript | 1.97 | 6.56 |
| Layout | 0.17 | 0.54 |
| Drawing | 8.46 | 10.65 |
| PNG files | 13.91 | 16.12 |
| Encoder and video file | not measured | not measured |

JavaScript, check included, is 13 % of a render to PNG files with 40 elements and 31 % with 160. For a video it is at most 29 % and 52 %. That is an upper bound, because the encoder's time is missing. By calculation, it is below 25 % if encoding and writing take more than about 1.7 ms of processor time for each frame with 40 elements, or 26 ms with 160.
