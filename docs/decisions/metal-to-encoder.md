# From Metal to the hardware encoder

**Decision: convert to NV12 on the GPU, and give that surface to the encoder.** A frame drawn with Metal reaches Apple's hardware H.264 encoder without a CPU copy. The code and checks are in `pkg/encode_mac`.

## The two routes

| | NV12 from a compute pass | BGRA straight in |
|---|---|---|
| CPU readbacks | 0 | 0 |
| Lowest SSIM at 1080p: Y, Cb, Cr | 0.9983, 0.9922, 0.9917 | 0.9979, **0.9859, 0.9861** |
| Lowest SSIM at 2160p: Y, Cb, Cr | 0.9992, 0.9951, 0.9954 | 0.9989, 0.9923, 0.9924 |
| Largest error in a flat patch | 0 codes | 1 code |
| Encoder shares our surface pool | yes | no |

**Why NV12:**

- We choose the chroma filter, the matrix and the rounding, and the surface we make is what the encoder reads. With BGRA, Apple chooses them, does not document them, and may change them.
- It passes the 0.99 line at both sizes. BGRA misses it at 1080p.
- It costs 0.21 ms of GPU time per frame at 1080p and 0.81 ms at 2160p, and does not slow the encoder.

BGRA is not a damaged picture. Its scores are lower because it is compared with our filter and Apple uses another one, and at 2160p it passes. NV12 does not win on energy or memory either: in the tables below, both are about equal or slightly better for BGRA. A frame is smaller as NV12 (3.1 MB against 8.3 MB), but we draw in BGRA first, so we hold both.

**BGRA hides a conversion.** The list of input formats the encoder reports (`VideoEncoderPixelBufferAttributes`) has no BGRA, and `PixelBufferPoolIsShared` is false on that route. VideoToolbox must therefore convert each frame into a surface of its own. Its chroma filter is not ours. The edges of a flat patch show a sharp step across and a soft one down, which fits weights of 1, 1 across and 1, 3, 3, 1 down. Ours are 1, 2, 1 across and 1, 1 down. Flat areas, where no filter matters, also differ by one code, so its matrix or rounding differs too.

**What we could not see:** which hardware does that conversion, and how long it takes. It takes no pixel locks in our process, and the encoder's helper process used under 0.1 s of CPU time for 150 frames at 2160p on every route, so a CPU conversion is unlikely. It did not slow the encoder either. We read that time every 0.1 s while `./encode_mac encode ROUTE 2160 150 60 out.h264` ran, and took the last value of the process that the run had started:

```
ps axo pid,time,comm | awk '/VTEncoderXPC/{print $1,$2}'
```

It showed 0.09 s for NV12, 0.08 s for BGRA and 0.07 s for the readback route, one run each.

## Measurements

Apple M5, macOS 26.2, 150 frames, B-frames off. Each value is the median over runs, with the lowest and highest run in brackets where they matter. There were 9 runs per route at 1080p and 3 at 2160p, with the routes taking turns. The bitrate target was 20 Mbit/s at 1080p and 60 Mbit/s at 2160p, for example `./encode_mac encode nv12 2160 150 60 out.h264`. The laptop was in use, at a load average of 8 to 10.

| 1920x1080 | NV12 | BGRA | CPU readback |
|---|---|---|---|
| Draw, GPU ms per frame | 0.55 | 0.55 | 0.55 |
| Convert, GPU ms per frame | 0.21 | hidden | hidden |
| Copy, CPU ms per frame | 0 | 0 | 0.97 (0.88 to 1.36) |
| Encode, ms per frame | 3.63 | 3.63 | 3.63 |
| Frames per second | 259 (191 to 266) | 252 (165 to 266) | 260 (232 to 265) |
| Peak memory, MB | 185 | 149 | 166 |
| CPU energy, mJ per run | 257 (201 to 290) | 252 (234 to 294) | 765 (674 to 877) |

| 3840x2160 | NV12 | BGRA | CPU readback |
|---|---|---|---|
| Draw, GPU ms per frame | 2.10 | 2.10 | 2.10 |
| Convert, GPU ms per frame | 0.81 | hidden | hidden |
| Copy, CPU ms per frame | 0 | 0 | 4.88 (4.12 to 5.26) |
| Encode, ms per frame | 13.72 | 13.73 | 13.74 |
| Frames per second | 72.0 (71.9 to 72.1) | 71.6 (69.5 to 71.8) | 71.2 (68.6 to 71.3) |
| Peak memory, MB | 354 | 339 | 404 |
| CPU energy, mJ per run | 517 (257 to 632) | 450 (324 to 478) | 2410 (1760 to 2506) |

**Skipping the readback did not make this scene faster.** The encoder is the slowest step and the other steps overlap with it. What it saves is CPU work: it cuts our CPU energy to about a third at 1080p and to about a fifth at 2160p. That should matter more once the CPU is also running JavaScript and layout, but we have not measured that.

Under heavier load (14 to 19) speeds at 1080p spread widely on every route, for example 51 to 260 frames per second for BGRA. Those runs are not in the tables.

- Encode time is the median gap between two finished frames while more are waiting.
- Frames per second excludes opening the encoder, which took about 75 ms at 1080p and 75 to 92 ms at 2160p.
- CPU energy comes from `proc_pid_rusage` and covers our process only. It leaves out the GPU and the encoder, which cannot be read without administrator rights.
- The clip compresses easily: about 5 Mbit/s at 1080p, against a target of 20.

## Colours of flat areas: still open

A pixel is flat if every pixel up to 16 pixels away has its colour. In flat areas, red, green and blue may be off by at most 4 of 255. **The encoder misses this line today**: it is off by up to 7 on moving coloured edges, although the video uses a small part of the bit rate it may have.

We tried Apple's `MaxAllowedFrameQP`, which limits how coarsely a frame is compressed, and **do not use it**. Apple M5, macOS 26.2, 1920x1080 at 30 fps, 90 frames, target 20 Mbit/s, one run each. Every run but the last returned 90 frames.

| Content | Highest QP | Largest error in flat areas | Flat pixels off by more than 4, in all frames | Lowest SSIM | Size | Time |
|---|---|---|---|---|---|---|
| Boxes | none | **5** | 5 | 0.9995 | 156 KB | 0.37 s |
| | 20 | **6** | 9 | 0.9997 | 157 KB | 0.35 s |
| | 15 | 4 | 0 | 0.9999 | 234 KB | 0.34 s |
| | 10 | 3 | 0 | 1.0000 | 324 KB | 0.34 s |
| | 5 | 3 | 0 | 1.0000 | 360 KB | 0.34 s |
| Slow dark gradient | none | 4 | 0 | 0.9990 | 95 KB | 0.33 s |
| | 20 | 4 | 0 | 0.9990 | 94 KB | 0.33 s |
| | 15 | 4 | 0 | 0.9985 | 225 KB | 0.34 s |
| | 10 | **5** | 24 | 0.9988 | 416 KB | 0.33 s |
| | 5 | 3 | 0 | 0.9995 | 649 KB | 0.33 s |
| Moving coloured edges | none | **7** | 11624, in 67 frames | 0.9968 | 900 KB | 0.34 s |
| | 20 | **6** | 466 | 0.9979 | 894 KB | 0.35 s |
| | 15 | **5** | 4 | 0.9994 | 1.04 MB | 0.35 s |
| | 10 | 3 | 0 | 1.0000 | 1.14 MB | 0.35 s |
| | 5 | 3 | 0 | 1.0000 | 1.23 MB | 0.34 s |
| Noise | none | no flat area | | 0.1046 | 11.3 MB, 30 Mbit/s | 0.40 s |
| | 20 | | | 0.9880 | 189 MB, 505 Mbit/s | 2.47 s |
| | 15 | | | 0.9963 | 275 MB, 734 Mbit/s | 3.27 s |
| | 10 | | | 0.9988 | 385 MB, 1027 Mbit/s | 4.09 s |
| | 5 | | | none | the encoder hung | 120 s |

- Only 5 passes the line on all flat content.
- The encoder keeps the QP limit and gives up the bit rate. It dropped no frame in the runs that finished.
- **On noise with the highest QP set to 5, the encoder hung.** After 120 seconds it reported status -17691 for the first picture. Later encodes hung too, also without a limit. The machine restarted later with a kernel panic in the encoder's driver (`dart-ave`). The cause is not proven. **Do not repeat this on a computer that somebody is using.**
- Not measured: a cut from flat to noise, 60 fps, and 2160p.

The program that made this table is not in the repository. It gave the encoder NV12 frames and compared the video, decoded by ffmpeg, with the RGB pictures. SSIM is the lowest of Y, Cb and Cr in any frame, with windows of 8 by 8.

Next candidates, not tried yet: Apple's `Quality` and `SpatialAdaptiveQPLevel`.

## Evidence that no pixel is read back

1. All pixel reads in the package go through one function, which counts them. The count is 0 on both direct routes and 150 on the readback route.
2. `tools/count_reads.m` replaces the system's own functions and counts calls from every library in the process, Apple's included.

| 150 frames at 1080p | NV12 | BGRA | CPU readback |
|---|---|---|---|
| `CVPixelBufferLockBaseAddress` | 0 | 0 | 300 |
| `IOSurfaceLock` | 0 | 0 | 300 |
| Metal texture reads | 0 | 0 | 0 |
| Bytes through `memcpy` and `memmove` | 15 MB | 16 MB | 2505 MB |

One 1080p frame is 3.1 MB as NV12 and 8.3 MB as BGRA. So 150 frames would be 467 MB or 1244 MB, and 15 MB in total cannot be a copy of them.

The tool has blind spots:

- copies that a compiler wrote inline;
- a Metal blit into a shared buffer that the CPU then reads;
- reads through a surface's base address without a lock;
- other processes, such as the encoder's helper.

The package's own source does none of the first three on the direct routes. We did not take an Instruments trace, because it needs developer mode, which only an administrator can turn on.

## What surprised us

- **Decode times need a shift.** With B-frames on, VideoToolbox counts decode times 0, 1, 2 in decode order, so some frames decode after they should be shown. The contract requires a decode time no later than the presentation time in every packet, so the encoder must shift them before it returns a packet. The code in `pkg/encode_mac` does not do that yet.
- **"Hardware" must be required.** The session is asked for hardware only, and the answer is read back. Virtual machines may have no encoder, so tests that need one report themselves as skipped.

## What a frame must carry

| Field | Why |
|---|---|
| Storage kind: GPU surface or CPU bytes | A sink that only takes bytes forces a readback. The type must make that visible. |
| Surface handle | On macOS, a `CVPixelBuffer` backed by an IOSurface. Opaque to every other part. |
| Width and height | The visible size in pixels. |
| Coded size and crop | H.264 codes 16-pixel blocks, so 1080 rows are stored as 1088. The visible size must survive. |
| Pixel format | An exact list, such as BGRA 8-bit and NV12 8-bit video range. |
| Planes, each with offset, stride and height | NV12 has two planes. The stride comes from the allocator and is often wider than the row. Never compute it from the width. |
| Primaries, transfer, matrix and range | Four separate fields, all required. A missing tag means the player guesses. |
| Chroma position | 4:2:0 needs it. H.264 assumes left if the stream does not say. |
| Alpha: opaque or premultiplied | H.264 has no alpha, so a sink for it must refuse a frame that is not opaque. |
| Frame index | Output is matched to input by this number, not by arrival order. |
| Presentation time and duration | Integer ticks and an integer timescale. 30000/1001 must stay exact. No floats. |

## Who owns the surface, and until when

1. The sink owns the pool. The renderer asks for a surface and draws into it.
2. The renderer hands it back with a completion signal for its GPU work. The sink must not encode before that signal.
3. After submission nobody may write to the surface until the encoder releases it. The encoder may keep several for prediction.
4. The surface returns to the pool on every path: success, dropped frame, error and cancel.

Asking for a surface must be able to wait or answer "none free". That is the back-pressure: the number of surfaces is fixed, so a slow encoder slows the renderer and memory stays flat.

## What the encoder must report

- Submit accepts one frame and may finish it later. Errors arrive later too, so finish must return them.
- Finish waits for every frame, then says how many went in and came out. Fewer out than in is an error.
- Each packet has a presentation time, a decode time, a duration, a keyframe flag and the bytes. With B-frames the two times differ and packets arrive in decode order.
- The parameter sets (SPS and PPS) come separately from the packets, with the NAL length size. An MP4 muxer needs them in its header.
- Whether the encoder in use is hardware, read back from the session and not assumed.
- The number of CPU readbacks and the bytes copied.
