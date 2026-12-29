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
