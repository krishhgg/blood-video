# JavaScript engine: QuickJS-ng 0.19.0

**Decision:** embed QuickJS-ng 0.19.0. It passes every line set for it, in a scene of 500 nodes and 150 frames where every card moves in every frame. [With React and our writing API](#with-react-and-the-writing-api), the same number of elements misses one of the lines.

| Pass line | Limit | Measured | |
| --- | ---: | ---: | --- |
| Time per frame, amortised over 8 runtimes, start-up included | 2 ms | 0.98 ms (0.97 to 1.01) | pass |
| Memory for all 8 runtimes, as the peak of the whole process | 50 MB | 23.6 MB | pass |
| One runtime, next frame, p95 | 16 ms | 7.4 ms (7.2 to 7.5) | pass |
| One runtime, random jump, p95 | 50 ms | 7.6 ms (7.5 to 7.7) | pass |

These are medians of 10 runs from bytecode on Linux arm64, with 0% to 24% of the machine used by others. The first line needs 8 free processors: with fewer, the runtimes share them and the time per frame rises.

**These runs are from before a small change to the scene's host code**, which now also keeps style entries in order. We compared old and new code in 16 alternating pairs at 8 runtimes. Processor time changed by 0% in QuickJS-ng (pairs from -2% to +4%) and by 2% in V8 (-8% to +14%). That is under our 10% limit, so the numbers stand. The machine was overloaded then (load average 26 to 28 on 16 cores). Total time was too noisy to compare: in 10 pairs at load 33 to 48, QuickJS-ng's median ratio was 1.14, with pairs from 0.67 to 2.07.

## When to add V8 as a second engine

QuickJS-ng passes the lines, but V8 is much faster once warm: 0.46 ms for a frame against 7.24 ms on one core, about 16 times. V8 pays more to start. At 8 runtimes, in a scene where everything moves, V8 uses less processor time from:

| Nodes | Frames |
| ---: | ---: |
| 100 | about 430 (14 s at 30 fps) |
| 500 | about 100 (3 s) |
| 2000 | about 50 (2 s) |

These come from a straight line through runs of 150 and 1200 frames. A second person repeated them and got 415, 99 and 51. When V8 *finishes* first is less certain, because total time depends on the load of the machine. With 500 nodes and 150 frames, both took about 160 ms from process start to exit. (An earlier version of this page said that V8 finishes first from about 50 frames. That came from runs on a busy machine and was wrong.)

A 10-minute video at 30 fps with 500 moving nodes would need about 129 s of processor time for JavaScript in QuickJS-ng and about 22 s in V8, by the same line. On 8 free cores that is about 19 s and 4 s of waiting. Whether it matters depends on how long drawing and encoding take, which we cannot measure yet.

**The rule.** Add V8 with one or two isolates if, with real drawing and encoding, either of these holds:

- JavaScript takes more than 25% of the render time on a realistic video of 300 frames or more.
- A jump to a frame takes more than 50 ms at p95.

The SceneOps writer now runs in the host and not in JavaScript. In a scene with React and our writing API, that took a frame from 23.9 to 15.5 ms.

What V8 would cost, measured in Node:

- **Memory:** 8 runtimes peak at 201 to 250 MiB with 500 nodes and 296 to 433 MiB with 2000. QuickJS-ng takes 23 and 62 MiB. The goal for a whole render is 300 MB, so 8 V8 runtimes leave little or nothing for the rest. An embedded V8 without Node may need less; we have not measured that.
- **Fewer runtimes:** V8 may not need 8. One V8 runtime renders the 150 frames in 129 ms at 76 MiB, while 8 QuickJS-ng runtimes take 147 ms at 22.5 MiB.
- **Size:** QuickJS-ng adds 1.06 MB. V8's share is not measured, but the whole Node program is 122 MB.
- **Start-up:** about 40 ms per runtime before the first frame, against 2 ms.
- **Same bits everywhere:** V8's math differs from itself between x86-64 and arm64 (see below). We would have to replace it.

**Room for it in the host:** `Runtime.compile` makes a cache, `Runtime.load` runs it, and frames come back as bytes. Nothing outside `pkg/js` sees a QuickJS type. V8 needs the source as well as its compiled code, and a cache has both, so it fits behind the same calls.

### Measured cost by length and size

The whole process at 8 runtimes, 3 runs, with the final scene and engines taking turns:

| nodes | frames | engine | runs | total ms | processor ms | peak MiB | other load % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 150 | quickjs-ng | 3 | 111 (110 to 128) | 270 (250 to 280) | 12 (12 to 12) | 84 (80 to 86) |
| 100 | 150 | v8 | 3 | 160 (141 to 182) | 530 (530 to 540) | 153 (153 to 159) | 64 (53 to 76) |
| 100 | 1200 | quickjs-ng | 3 | 258 (220 to 300) | 1730 (1710 to 1740) | 12 (12 to 12) | 39 (23 to 44) |
| 100 | 1200 | v8 | 3 | 183 (181 to 321) | 1000 (970 to 1030) | 190 (189 to 190) | 48 (46 to 74) |
| 500 | 150 | quickjs-ng | 3 | 261 (251 to 344) | 1170 (1160 to 1200) | 23 (23 to 23) | 65 (60 to 72) |
| 500 | 150 | v8 | 3 | 173 (173 to 311) | 860 (850 to 1000) | 201 (199 to 201) | 55 (53 to 72) |
| 500 | 1200 | quickjs-ng | 3 | 1341 (1138 to 1741) | 8680 (8670 to 8830) | 23 (23 to 23) | 52 (47 to 61) |
| 500 | 1200 | v8 | 3 | 381 (249 to 532) | 2140 (1960 to 2260) | 250 (242 to 266) | 54 (24 to 68) |
| 2000 | 150 | quickjs-ng | 3 | 629 (619 to 632) | 4510 (4490 to 4570) | 62 (62 to 62) | 28 (18 to 34) |
| 2000 | 150 | v8 | 3 | 274 (261 to 288) | 1870 (1820 to 1920) | 296 (296 to 297) | 27 (16 to 27) |
| 2000 | 1200 | quickjs-ng | 3 | 4563 (4542 to 5007) | 35040 (34760 to 35300) | 62 (62 to 62) | 36 (31 to 47) |
| 2000 | 1200 | v8 | 3 | 553 (537 to 560) | 4630 (4390 to 4670) | 433 (432 to 434) | 29 (26 to 32) |

## With React and the writing API

The scene above does little besides moving nodes. This one is a bundle with React and our writing API, at commit cbcf4f1, and with the native SceneOps writer. In **500 elements, all moving**, every element is a component that gets a new transform, opacity and colour in every frame.

| Pass line | Limit | 500 elements, all moving | Title card |
| --- | ---: | --- | --- |
| Random jump, p95 | 50 ms | 15.6 ms: **pass** | 0.84 ms: pass |
| Next frame, p95 | 16 ms | 15.95 ms: **a tie, not a pass** | 0.69 ms: pass |
| Per frame over 8 runtimes, start-up included | 2 ms | 2.07 ms: **miss** | 0.26 ms: pass |
| Memory of the process, 8 runtimes | 50 MB | 47.7 MB: pass, [but only in this case](#memory-with-the-writing-api) | 22.3 MB: pass |

**The title card times are out of date.** In them, a frame in order sends 313 bytes on average. Since commit 45679f4 of the writing API, a frame after one in which a component added a font builds its tree again. So the title card now sends all of it in every frame, 4,215 bytes on average. We have not measured that time with the native writer yet.

At commit 565ee64, the native writer and the one in JavaScript wrote the same bytes in 15,090 frames: the title card and the moving elements in order and shuffled, 300 random projects, and projects whose frames fail or add fonts.

These are processor times on a busy, shared 16-core arm64 machine. The third line is processor time divided by 8, so it assumes 8 free processors.

Elapsed times depend on what else runs. These are three runs each, 300 frames, with the native writer and the writing API at commit cbcf4f1. The load is the number of busy processors out of 16 during the run, ours included:

| | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Per frame over 8 runtimes | 3.19 ms | 2.54 ms | 2.07 ms |
| Load | 15.8 | 14.7 | 14.2 |
| Next frame, p95 | 17.9 ms | 16.8 ms | 15.7 ms |
| Load | 10.9 | 11.4 | 10.2 |
| Random jump, p95 | 16.1 ms | 15.7 ms | 16.3 ms |
| Load | 10.9 | 12.1 | 11.3 |

At least 8 processors were free before each run, except before the last two (4.8 and 2.5). The machine never stayed quiet for a whole set. In the same runs the processor time of the next frame was 15.7 to 16.1 ms at p95.

**In a scene where most elements stand still**, 25 of 500 move, and frames are much cheaper. All numbers are medians of 3 runs, one runtime:

| | p95 |
| --- | ---: |
| Only the 25 elements read the frame number | 2.8 ms |
| Their parent reads it too, so React calls all 500 components again | 10.5 ms |

**An option that we do not use:** our JSX function could wrap every component in React's `memo`, so that React skips the ones whose props did not change. The messages stayed the same in these three scenes. Processor time per frame, median:

| | Now | With `memo` everywhere |
| --- | ---: | ---: |
| 25 of 500 move, only they read the frame number | 2.72 ms | 2.80 ms |
| 25 of 500 move, their parent reads it too | 10.24 ms | 5.40 ms |
| All 500 move | 15.2 ms | 15.8 ms |

It changes `child.type`, which projects compare, and it hides components that are not pure. A project can use `memo` itself where it helps. We decide at the end of phase 1, when we know the share of JavaScript in the time of a whole render.

### Memory with the writing API

**Where the memory went**, for each runtime in the scene where all 500 move, before the steps below:

| Part | MB |
| --- | ---: |
| React: its records of the elements | 1.7 |
| Our API: styles, tree and source positions | 1.5 |
| Bytecode, and what loading the bundle creates | 1.4 |
| Elements and styles that the project creates | 0.8 |
| Native writer | 0.1 |
| Built-in objects | 0.1 |
| **In use after a frame** | **5.7** |
| Gaps, stack, buffers and what parsing left behind | 1.7 |
| **Added to the process by each runtime** | **7.4** |

The parts count each block of memory for the function that asked for it.

**What brings it down.** The peak of the whole process with 8 runtimes, 500 moving elements and the writing API at commit 21167a6e, in MB. The test program is in C. Each step includes the ones above it. The table shows the median of 4 to 6 runs, which differ by up to 1 MB:

| Step | Peak |
| --- | ---: |
| Every runtime loads the source | 62 |
| One runtime compiles, and all load its cache | 56 |
| The memory of the parser goes back to the system | 53.3 |
| The native writer gives its bytes away instead of copying them | 52.6 |
| `fn.toString()` works with a cache: one copy of the source for the process | 53.1 |
| The writing API keeps equal source positions and lists of style names once | 49.3 |

The same with `bench project-split`, which is written in Blood, and the writing API at that time. Median of 12 runs, with the lowest and highest in brackets, in MB:

| | 500 elements, all moving | Title card |
| --- | ---: | ---: |
| Native writer only | 62.7 (62.6 to 62.7) | 50.0 (49.9 to 50.0) |
| With the steps in the writing API only | 59.0 (59.0 to 59.0) | 49.9 (49.9 to 49.9) |
| With the steps in the host only | 53.2 (53.1 to 53.2) | 22.0 (21.9 to 22.0) |
| **With both** | **49.5 (49.4 to 49.5)** | **22.0 (22.0 to 22.0)** |

**Today the peak is 47.7 MB** with 300 frames and 47.6 MB with 150 (10 runs each, all within 0.01 MB). The title card needs 22.3 MB. Two later changes count here: elements share their empty lists and keep their source position in their props, which saves 2.2 MB. The check for changed built-in objects takes 0.2 MB.

**It takes the steps in the host and in the writing API to stay under 50 MB, and 2.3 MB is left.** So the pass holds only for this case:

- Linux on arm64 with glibc. We have not measured macOS.
- 500 elements and 8 runtimes.
- The renderer compiles the bundle once and gives every runtime the cache. `bench project-split` does that. If every runtime loads the source, the limit is missed.

Since then, the process also has the source and the compiled code only once. A cache is one block that all runtimes read, and the renderer does not keep the source next to it. With 500 elements and 8 runtimes, that took the peak from 49.68 MB (49.66 to 49.68) to 49.05 MB (49.04 to 49.06). These are the medians of 10 runs each, taking turns on a busy machine, with the lowest and highest in brackets.

About 15 of the 16 processors were busy during the runs in the tables. At the end of phase 1 we measure again, on a quiet machine and on macOS. If the peak is over 50 MB there, this line is a miss again.

**What belongs to React:** its records of the elements take 1.7 MB in each runtime, so about 14 MB of the 47.7 MB with 8 runtimes. We cannot make this part smaller without a change in React or in the engine. For comparison, our API takes 1.0 MB in each runtime after a frame, and the elements and styles of the project 0.6 MB.

What does not help: a garbage collection after loading finds nothing to free. In this scene there is no garbage between frames either. The instructions of the bytecode take 0.8 MB in all 8 runtimes together, so sharing them would save at most 0.7 MB. Removing the line tables would save 0.4 MB, and errors would lose their positions.

**V8 with the same bundle**, one isolate, in Node 22.24.0, 300 frames with loading:

| Engine | Processor time per frame | Memory of the process |
| --- | ---: | ---: |
| V8, JavaScript writer | 2.6 ms | 110 MiB |
| QuickJS-ng, JavaScript writer | 23.9 ms | 10 MiB |
| QuickJS-ng, native writer | 15.5 ms | 10 MiB |

V8 stays out for now. The rule above decides it at the end of phase 1, when we can measure drawing and encoding too.

## Method

- Neoverse-V2, 16 cores, 61 GiB, Ubuntu 24.04, Blood 0.0.23, Clang 19.1.1, Node 22.24.0 (V8 12.4). The machine is shared.
- The tables under Results have 10 runs of every row, with engines and configurations taking turns.
- "Other load" is the processor time that other processes used during the run, as a share of all 16 cores. Runs above 25% were repeated: 26 of 266. The load alone decided that, never the result.
- Cells show the median run, with the lowest and highest in brackets.
- QuickJS-ng runs in Blood on Blood's thread pool. V8 runs in Node, one worker thread per runtime. Both copy each frame's bytes out.
- Every engine produced the same number of operations for every configuration. The trees are not identical: QuickJS-ng and V8 differ in 130 of the 150 frames, by the last digit of numbers that come from `Math.sin`. QuickJS-ng gives the same bytes with 1, 4 and 8 runtimes.
- V8's times leave out the start of Node itself, about 29 ms. They start when the first worker starts, and QuickJS-ng's when the first thread starts. Only "process start to exit" and the table by length and size include it.
- "Code cache" is V8's saved compiled code. "Bytecode" is QuickJS's.
- For the tables, the bytecode was made by an earlier process and read from a file. A cache can no longer be saved, so the benchmark now compiles in the process that it measures. That adds the compiling to its peak memory and to "process start to exit".

[The benchmark's README](../../benchmarks/js/README.md) has the commands.

## Results

### 150 frames split over N runtimes

From the first thread start to the last runtime closed.

| engine | runtimes | runs | total ms | ms per frame | process peak MiB | other load % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| quickjs-ng source | 1 | 10 | 1082 (1058 to 1094) | 7.21 (7.05 to 7.29) | 6.1 (6.0 to 6.1) | 14 (6 to 23) |
| quickjs-ng bytecode | 1 | 10 | 1063 (1037 to 1074) | 7.09 (6.92 to 7.16) | 5.4 (5.3 to 5.4) | 10 (6 to 21) |
| v8 source | 1 | 10 | 139 (137 to 143) | 0.93 (0.91 to 0.96) | 76.3 (74.8 to 77.1) | 7 (2 to 22) |
| v8 code cache | 1 | 10 | 129 (126 to 135) | 0.86 (0.84 to 0.90) | 75.7 (75.1 to 77.6) | 8 (1 to 16) |
| quickjs-ng source | 4 | 10 | 295 (294 to 301) | 1.97 (1.96 to 2.01) | 15.1 (15.0 to 15.1) | 7 (1 to 16) |
| quickjs-ng bytecode | 4 | 10 | 285 (282 to 288) | 1.90 (1.88 to 1.92) | 12.8 (12.8 to 12.8) | 8 (0 to 24) |
| v8 source | 4 | 10 | 114 (112 to 122) | 0.76 (0.75 to 0.81) | 133.6 (132.8 to 134.5) | 9 (0 to 23) |
| v8 code cache | 4 | 10 | 106 (100 to 110) | 0.71 (0.67 to 0.73) | 133.5 (133.1 to 134.3) | 10 (0 to 23) |
| quickjs-ng source | 8 | 10 | 159 (157 to 161) | 1.06 (1.05 to 1.07) | 27.1 (27.1 to 27.1) | 10 (1 to 17) |
| quickjs-ng bytecode | 8 | 10 | 147 (146 to 152) | 0.98 (0.97 to 1.01) | 22.5 (22.5 to 22.6) | 10 (0 to 19) |
| v8 source | 8 | 10 | 109 (106 to 118) | 0.73 (0.71 to 0.79) | 190.4 (189.8 to 191.5) | 9 (5 to 21) |
| v8 code cache | 8 | 10 | 102 (99 to 108) | 0.68 (0.66 to 0.72) | 190.3 (189.4 to 190.8) | 14 (7 to 21) |
| quickjs-ng source | 16 | 10 | 133 (108 to 151) | 0.89 (0.72 to 1.01) | 50.5 (50.5 to 50.5) | 8 (5 to 20) |
| quickjs-ng bytecode | 16 | 10 | 121 (92 to 128) | 0.81 (0.62 to 0.86) | 42.0 (42.0 to 42.0) | 12 (2 to 17) |
| v8 source | 16 | 10 | 165 (155 to 181) | 1.10 (1.03 to 1.21) | 295.1 (292.5 to 296.4) | 8 (0 to 15) |
| v8 code cache | 16 | 10 | 160 (143 to 173) | 1.07 (0.95 to 1.15) | 293.1 (291.5 to 294.4) | 7 (2 to 16) |

At 16 runtimes, no core is left for other work, so other load shows up in the spread.

### One runtime, next frame

| engine | runs | p50 ms | p95 ms | max ms | other load % |
| --- | ---: | ---: | ---: | ---: | ---: |
| quickjs-ng source | 10 | 7.28 (7.13 to 7.36) | 7.45 (7.28 to 7.57) | 7.52 (7.41 to 10.77) | 14 (6 to 23) |
| quickjs-ng bytecode | 10 | 7.24 (7.06 to 7.33) | 7.40 (7.20 to 7.51) | 7.46 (7.25 to 7.62) | 10 (6 to 21) |
| v8 source | 10 | 0.47 (0.41 to 0.49) | 1.19 (1.16 to 1.25) | 2.76 (2.65 to 2.98) | 7 (2 to 22) |
| v8 code cache | 10 | 0.46 (0.41 to 0.51) | 1.23 (1.20 to 1.30) | 2.77 (2.67 to 2.94) | 8 (1 to 16) |

### One runtime, random jump

| engine | runs | p50 ms | p95 ms | max ms | other load % |
| --- | ---: | ---: | ---: | ---: | ---: |
| quickjs-ng source | 10 | 7.39 (7.29 to 7.60) | 7.62 (7.51 to 7.90) | 8.50 (8.38 to 8.68) | 7 (3 to 18) |
| quickjs-ng bytecode | 10 | 7.38 (7.24 to 7.43) | 7.61 (7.46 to 7.69) | 8.43 (8.35 to 8.51) | 8 (3 to 24) |
| v8 source | 10 | 0.42 (0.41 to 0.43) | 1.26 (1.20 to 1.30) | 2.93 (2.89 to 3.02) | 9 (6 to 18) |
| v8 code cache | 10 | 0.42 (0.41 to 0.43) | 1.26 (1.21 to 1.35) | 3.00 (2.85 to 3.17) | 10 (6 to 22) |

### Start-up of one runtime in a new process

| engine | runs | create ms | load bundle ms | first frame ms | process start to exit ms | other load % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| quickjs-ng source | 10 | 0.20 (0.20 to 0.21) | 12.03 (11.94 to 12.12) | 11.09 (10.94 to 11.19) | 26.4 (26.1 to 26.6) | 7 (5 to 24) |
| quickjs-ng bytecode | 10 | 0.20 (0.20 to 0.21) | 1.49 (1.48 to 1.51) | 11.06 (10.93 to 11.24) | 15.7 (15.4 to 15.8) | 8 (0 to 22) |
| v8 source | 10 | 30.05 (29.15 to 31.12) | 11.27 (10.98 to 11.45) | 8.87 (8.84 to 8.94) | 77.6 (74.8 to 79.5) | 14 (0 to 23) |
| v8 code cache | 10 | 30.78 (29.26 to 37.02) | 2.18 (2.11 to 2.27) | 9.04 (8.81 to 9.17) | 69.5 (66.8 to 75.5) | 8 (2 to 25) |


"Create" for V8 includes starting a Node worker thread.

### Where QuickJS-ng's time goes

One runtime, 5 runs of each variant, median frame:

| Part | ms |
| --- | ---: |
| Animation functions and style strings | 0.67 |
| React: elements, comparison and commit | 4.0 |
| Writing changes to the buffer, in JavaScript | 2.6 |
| Total | 7.2 |

Writing was a third of the time in this scene, which still writes byte by byte in JavaScript. Projects with our writing API use [the native writer](#with-react-and-the-writing-api).

### Size, build and licence

| Engine | Licence | Added to the program | Build |
| --- | --- | --- | --- |
| QuickJS-ng 0.19.0 | MIT | 1.06 MB stripped (0.82 MB with `-Os`) | 13 s of Clang on one core, then cached |
| V8 | BSD-3-Clause | not measured; the whole Node 22 program is 122 MB | needs a prebuilt library; we did not build it |
| JavaScriptCore | LGPL-2.1 and BSD-2-Clause | nothing on macOS, where it is part of the system | none on macOS; not part of Linux |

`-Os` made frames about 25% slower (8.98 ms against 7.18 ms, 5 runs each), so we use `-O2`.

### All three engines on a Mac

Apple M5, 10 cores, 32 GB, macOS 26.2, Node 22.19.0. Medians of 10 runs, with the lowest and highest in brackets. These are from another machine than the tables above, so compare engines only within this section.

| 150 frames, total ms | 1 runtime | 4 | 8 | 16 |
| --- | ---: | ---: | ---: | ---: |
| quickjs-ng bytecode | 500 (482 to 514) | 148 (134 to 200) | 113 (104 to 128) | 115 (110 to 128) |
| v8 code cache | 60 (59 to 73) | 62 (58 to 75) | 82 (79 to 106) | 142 (128 to 188) |
| jsc source | 329 (323 to 351) | 111 (106 to 141) | 108 (94 to 280) | 124 (105 to 251) |

| One runtime | next frame p50 ms | p95 ms | random jump p95 ms | process start to exit ms |
| --- | ---: | ---: | ---: | ---: |
| quickjs-ng bytecode | 3.35 (3.27 to 3.40) | 3.55 (3.35 to 4.05) | 3.57 (3.49 to 4.77) | 8.5 (8.3 to 9.1) |
| v8 code cache | 0.21 (0.20 to 0.23) | 0.58 (0.53 to 0.70) | 0.62 (0.53 to 0.91) | 39.1 (37.8 to 44.7) |
| jsc source | 2.17 (2.14 to 2.28) | 2.34 (2.27 to 2.81) | 2.49 (2.42 to 4.10) | 20.0 (18.8 to 21.2) |

Peak memory at 8 runtimes: 23.8 MiB for QuickJS-ng, 200 MiB for V8 in Node and 82 MiB for JavaScriptCore.

QuickJS-ng passes all four lines here too, with 0.75 ms per frame at 8 runtimes. The results for one runtime are clear. At 8 and 16 the runs are too noisy to rank the engines. Other work was running, and JavaScriptCore ran after the other two, not in turns with them.

### Not measured

- **Hermes:** the prebuilt Linux programs are x86-64 only (0.13.0 command line tools, `hermes-compiler` 250829098.0.19) and do not run on this arm64 machine.
- **Title card project** in all three engines. With our writing API, it is only measured [in QuickJS-ng](#with-react-and-the-writing-api).

## Deterministic math

QuickJS calls the platform's math library, and those round differently. We compile it against FDLIBM, from FreeBSD 14.2, for `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `exp`, `expm1`, `log`, `log1p`, `log2`, `log10`, `pow`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `cbrt` and `hypot`. The `**` operator uses the same `pow`. The vendored QuickJS source is unmodified.

FDLIBM and not Blood's `std.f64`, because Blood has no `asinh`, `acosh` or `atanh`, and because V8 also derives from FDLIBM, so results stay close to what authors see in Chrome.

Fused multiply-add is off, by `#pragma STDC FP_CONTRACT OFF`. Blood does not accept the flag `-ffp-contract=off`. `pkg/js/check-determinism.sh` compiles the engine and finds no fused instruction. Without the pragma, FDLIBM's `k_sin.c` alone has 8.

The same script lists every system function that the compiled files use, and fails on one that we have not looked at. CI runs it on each platform. What the engine still takes from the system:

- **Operations that a standard fixes for every input:** `sqrt`, `fabs`, `floor`, `ceil`, `trunc` and `lrint` are IEEE 754 operations. C11 Annex F requires the exact value from `fmod`, the `%` operator (F.10.7.1), `modf` (F.10.3.12) and `frexp` (F.10.3.4). `lrint` follows the rounding mode, which nothing here changes. The bit test below covers all of them.
- **Functions that no result depends on:** memory, threads, debug printing and error messages. The host replaces the clocks, the UTC offset and the random bytes.

QuickJS turns numbers into text and back with its own code, except that `JSON.parse` calls the system's `strtod`. We send that call to QuickJS's own parser too. It gave the same bits as glibc's `strtod` for 12 million numbers of up to 38 digits. Beyond 38 digits it ignores the rest, so a number almost exactly between two doubles can round the other way. JavaScript allows that, and number literals in QuickJS do the same.

`scalbn` is not on that list, although it only multiplies by a power of two. The C standard leaves results that underflow open, and macOS 26.2 rounds some of them twice. That changed the last bit of 59 of 60,000 very small `pow` results, and the bit test found it. We ship FreeBSD's `scalbn`, which comes from musl. `check-determinism.sh` compares it with integer arithmetic in 2 million cases.

**Limit:** when arithmetic such as `0 / 0`, `Math.sqrt(-1)` or `Infinity % 1` makes a NaN, its sign bit differs between x86-64 and arm64. JavaScript sees it only by reading a NaN's bytes through a typed array. SceneOps carries no NaN: visual operations have no floating-point fields, and the reader refuses a NaN in the audio fields. So the bit reaches a picture only if a project reads those bytes and draws something that depends on them.

`pkg/js/src/math_tests.blood` runs 60,000 inputs through each function and compares hashes of the raw bits. The hashes match on Linux x86-64 and Linux arm64. They also match on an Apple M5 with macOS 26.2. It also covers the exact functions above and `JSON.parse`, which all match V8 bit for bit. The inputs cover special values, random bit patterns, animation ranges and multiples of pi/2.

### Memory checks

`blood test --asan` finds bad memory accesses but no leaks: a planted leak passes. `pkg/js/check-memory.sh` therefore runs the host from a C program with leak detection, and first checks that detection works. It repeats each bundle with every allocation failing in turn, and again with a little more memory each time. A call may then fail, but a call that says OK must return the right bytes. It checks compiling in the same way, from the moment the parser is done, and with a memory limit that grows by 16 bytes. CI runs it and `blood test --ubsan` on Linux.

QuickJS-ng has known limits when memory runs out. So our host does this:

- **The parser runs without the memory limit**, except for regular expressions. The limit counts again right after. A limit on the size of the source bounds what the parser can take. [The README](../../pkg/js/README.md#memory) has the numbers.
- **A failed allocation always fails the call.** `engine.c` notes each one, also while a promise job is queued. So a frame with missing parts never counts as complete.
- **A cache is made only if writing the bytecode had no error.**
- **A block that cannot be made smaller stays as it is**, because it is large enough.
- **The JavaScript stack limit always stays below the stack that the thread really has left.** Endless recursion then throws. The check covers threads from 192 KiB up and a call with 48 KiB left. Threads other than the first have 512 KiB on macOS.

**What stays open:** if the system itself has no memory left while a source is parsed, the process can still end. Our host cannot prevent that.

### Compared with V8

Share of the 60,000 results that differ from Node 22's V8, and the largest difference in units in the last place (ulp):

| Function | x86-64 | ulp | arm64 | ulp |
| --- | ---: | ---: | ---: | ---: |
| `sin` | 0.56% | 1 | 1.03% | 1 |
| `cos` | 0.67% | 1 | 0.97% | 1 |
| `tan` | 0.00% | 0 | 0.75% | 1 |
| `asin` | 0.00% | 0 | 0.21% | 1 |
| `acos` | 0.00% | 0 | 0.09% | 1 |
| `atan` | 0.00% | 0 | 0.03% | 1 |
| `sinh` | 0.14% | 2 | 0.17% | 2 |
| `cosh` | 0.26% | 2 | 0.26% | 2 |
| `tanh` | 0.00% | 0 | 0.02% | 2 |
| `asinh` | 0.00% | 0 | 0.02% | 1 |
| `acosh` | 0.00% | 0 | 0.00% | 0 |
| `atanh` | 0.00% | 0 | 0.01% | 1 |
| `exp` | 0.06% | 1 | 0.07% | 1 |
| `expm1` | 0.00% | 0 | 0.04% | 1 |
| `log` | 0.00% | 0 | 0.00% | 0 |
| `log1p` | 0.00% | 0 | 0.03% | 1 |
| `log2` | 0.00% | 0 | 0.09% | 1 |
| `log10` | 3.42% | 1 | 3.42% | 1 |
| `cbrt` | 0.00% | 0 | 0.00% | 0 |
| `atan2` | 0.00% | 0 | 0.09% | 1 |
| `pow` | 0.52% | 1 | 0.52% | 1 |
| `**` | 0.52% | 1 | 0.52% | 1 |
| `hypot` | 26.95% | 2 | 26.95% | 2 |
| `hypot`, 3 arguments | 34.19% | 3 | 34.19% | 3 |

- One ulp is far below anything visible. It can change the last digit of a number printed into a style string.
- V8's own results depend on the processor. `tan`, `asin` and `atan2` match ours exactly on x86-64 but not on arm64. Building FDLIBM with fused multiply-add on arm64 makes `tan` and `asin` match V8 there on all of 60,000 other inputs, so fusing explains those two.
- `hypot` differs most most likely because V8 uses another method.

## Random numbers and dates

`Math.random()` is seeded, and `Date` and `performance` follow the frame's time in UTC. Nothing reads the machine's clock, time zone or entropy. [The package page](../../pkg/js/README.md) has the rules.

## Security

The engine is not a security border. It suits a user's own projects. A project from a stranger needs its own process, with no access to files, network or secrets that it must not see, and with limits on time and memory from outside. [The README](../../pkg/js/README.md#projects-from-strangers) lists the open reports, and says which of them we checked.

This does not favour another engine: V8 would need the same separate process.

**No patches of our own for now.** The vendored files stay as released.

**Next version to look at:** the first release after 0.19.0 that contains [#2007](https://github.com/quickjs-ng/quickjs/pull/2007), which was still open on 29 December 2026. Before an update:

1. Run `pkg/js/check-memory.sh`. It makes every allocation after parsing fail in turn, so it is the test that counts most. If #2007 is in, extend it to the parser. If that passes, the memory limit can stay on while the parser runs.
2. Run `check-determinism.sh` and the bit tests, on Linux and macOS.
3. Check which reports in #1902 and #1917 the release fixes.

## Reused code

QuickJS-ng and FDLIBM are vendored from their own releases. [Blood React](https://github.com/krishhgg/blood-react) (MIT, commit `73666e3`) already embeds QuickJS-ng 0.19.0. We checked our copy against its copy and learned from its design, but did not copy its host: that one serves a user interface, with its own thread, measuring and input.
