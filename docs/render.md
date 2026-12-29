# The render command: design

Status: a proposal. Nothing on this page is promised before the code that does it is merged.

```sh
blood-video render <entry> <composition> <output> [options]
blood-video openh264 <command>
```

The second line is the tool of `pkg/openh264`, which installs or removes the H.264 library on Linux. There is one program.

The kind of output follows from its name:

| Output | Result |
|---|---|
| `video.mp4` | H.264 in MP4 |
| `frames/` (ends with `/`) | One PNG file for each frame, `000000.png` and up. Needs no encoder. Nothing with this name may exist, see [below](#names-that-are-in-use). |

Any other name is an error, and says these two.

## Options

| Option | Meaning |
|---|---|
| `--props <JSON or file.json>` | Props over the composition's `defaultProps` |
| `--frames <first>-<last>` | Only these frames, both included |
| `--workers <n>` | How many frames are made at the same time. The default follows from the number of processors, once we have measured which number is best. |
| `--hashes <file>` | Writes the SHA-256 of the raw pixels of each frame. CI compares this file between platforms and worker counts. |
| `--timings <file>` | Writes the time of each stage as JSON. [`benchmarks/render`](../benchmarks/render/README.md) uses it. |
| `--json` | Prints problems as one diagnostics report instead of text |

Nothing else. An option that changes the picture, such as a scale or a quality, comes only when somebody needs it.

## Stages

```text
1 bundle    entry -> folder            Node, for development only
2 open      bundle.json, script        checks every file against its SHA-256
3 choose    composition, props, rate
4 check     look for problems          no output exists yet
5 frames    worker 0..n                evaluate -> tree -> layout -> display list -> pixels
6 write     in frame order             encoder -> muxer -> file, or PNG files
7 finish    rename to the final name
```

**Bundling.** Until there is a bundler in Blood, the command starts `node packages/dev-bundler/src/cli.ts` in this repository. An entry that is a folder with a `bundle.json` skips this step, so rendering itself never needs Node.

**The check** evaluates and lays out frames without drawing them, with all workers. This costs a fraction of drawing: in the first run on boxes 0.9 ms against 6 ms for a frame. It looks at every frame, because a component can appear at any of them. A problem at frame 30 is therefore found before anything is written. Its time is a stage of its own in `--timings`.

**The frames** are checked again when they are rendered. The two are equal unless the project depends on something outside the frame number, which is a problem of its own. An error here deletes the partial output.

## Workers and memory

The main thread writes. Each of the `n` workers owns one JavaScript runtime, one tree, one drawer and its caches. Workers share only what never changes: the script, and the bytes of the images and fonts.

- Worker `k` makes the frames `k`, `k + n`, `k + 2n` and so on. Neighbouring frames cost about the same, so the workers stay busy. A fixed pattern also means that a project with a mistake, such as a counter in `useState`, gives the same output in every run with the same `n`.
- Each worker has one channel with one place to the writer. The writer takes from the channels in turn, which gives the frames in order. A worker waits while its place is full. At most `2n + 1` pictures therefore exist, whatever the length of the video.
- The writer gives the memory of a written picture back to its worker.
- `pkg/draw` splits a picture into bands and draws them on the task pool that the workers use too. Whether that helps when several workers run is not measured yet. With one worker it gives the shortest time to the first frame.
- For a correct project, `n` changes nothing, because a tree depends only on its frame. The hashes are compared for 1, 4 and 8 workers.
- The encoder decides about its own threads. It gets every frame from the writer, one after another.

## Fonts and images

`evaluate` lists the fonts of a frame. Before a worker lays the frame out, it loads each font that it does not have yet: it looks the URL up in the bundle, checks the SHA-256 and reads the file. This happens for every frame, because a later frame can name more. A font that is not in the bundle, does not load, or asks for something that we cannot do (a range of weights, `stretch`, `unicodeRange`) is an error at that frame. Images are read once, when the bundle is opened, so that layout has their sizes.

## Errors

All problems are [diagnostics](contracts/diagnostics.md) with a code, a file, a line and a fix. A frame with an error is still laid out, so that one run reports what JavaScript found and what CSS found. Each problem is printed once, with the first frame that has it, sorted by that frame and then by file and line.

| Exit code | Meaning |
|---|---|
| 0 | The output is complete |
| 1 | The project, the bundle or the system has a problem, and there is no output |
| 2 | Wrong arguments |
| 130 | Stopped with Ctrl-C |

After an error, a runtime refuses more calls. During the check, the worker goes on with a new runtime from the next frame, so that the report is complete. It stops its check when a frame reached the time limit, because every such frame can take a minute, when the engine has no memory left, and after 20 different problems. The JavaScript of each worker may use 1 GiB. That is a first choice and not measured. Code that asks for more normally gets an ordinary exception, and then the check goes on. The report then says with BV3032 that some frames were not checked. As text it has at most 20 problems and the number of the others, with `--json` all of them. During the render everything stops.

**Nothing with the final name exists after an error.** A video is written to temporary files beside it, and `rename` is the last step. PNG files go to a temporary folder beside the final one, which is renamed in the same way. A file that was there before stays as it was.

### Names that are in use

The command looks at the name of the output before it does any work.

- **A folder for PNG files must not exist yet, not even as an empty folder.** The finished frames take the name in one step, by renaming their temporary folder. That would replace an empty folder together with its permissions, so a folder that only its owner may read could become readable for others. A link to a folder would make the last step fail, after all the work.
- **A video may replace a file or a link, but not a folder.** The old file stays until the new video is complete. What a link points to is not touched.

**Stopping.** The first failure, or Ctrl-C, sets one flag. Workers look at it between frames, the writer stops, and the temporary files are deleted. A worker inside JavaScript normally ends at the latest after the runtime's limit of 60 seconds. If the process is killed, temporary files can stay, but never the final name.

**An encoder that does not return** cannot be interrupted: the call runs inside Apple's or Cisco's code. Therefore a task of its own reads Ctrl-C. While the writer is inside an encoder, that task says what the program waits for. After 5 seconds, or at the next Ctrl-C, it deletes the temporary files and ends the process with exit code 130. The encoder is closed before the video gets its name, so this never leaves a new video. Without Ctrl-C the program waits as long as the encoder does.

### Projects from strangers

**`blood-video render` is for projects that you trust.** The JavaScript engine is not a security border: its code runs inside our process, and a mistake in it could give a project everything that the process can reach. A project from a stranger needs a closed-off process of its own.

The runtime checks its time limit between steps of JavaScript, so one long built-in call can run past it, and a thread cannot be stopped from inside the process. The command therefore does not promise to end. Whoever renders projects from strangers must therefore start `blood-video render` in such a closed-off process, with a time limit and a memory limit from outside, and kill it when it passes one. That is safe for the output: a killed render never leaves a file with the final name, and its temporary files can be recognised by theirs.

This limit belongs to the service that starts the command. A `--timeout` option could later do the same by starting the render as a child process. Phase 1 does not have it.

## The encoder

Stages 1 to 5 do not know which encoder follows. The workers make PNG files themselves, because that takes longer than drawing. For a video, the writer gives each finished picture to Apple's encoder or to OpenH264. The two encoders have the same functions, so everything before them is the same code on every platform.

One type, `Sink`, holds the encoder, and the system decides which: Apple's on macOS, OpenH264 on Linux. The command never downloads anything. The encoder is opened after the check and before the first frame is drawn, so that a missing library does not hide the problems of the project. If it is missing, the command stops with BV6001 and says how to install it. The encoder checks the size and the rate at the same point.

A rate such as 29.97 becomes 30000/1001. A rate that has no exact fraction with a small denominator is an error.

A picture that is not opaque goes into H.264 on black. Remotion 4.0.550 does the same: in a video that it wrote, 50% white over nothing was grey (128 of 255), and an empty area was black. Its PNG still kept the alpha.

**The colours are BT.709, and the file says so.** The default MP4 of Remotion 4.0.550 uses the matrix of BT.601 instead, and its file does not name a matrix. We saw this in a video of flat boxes: decoded as BT.601, `rgba(255, 0, 0, 0.5)` on black was 128, 0, 0 as expected, and decoded as BT.709 it was 139, 13, 0. `ffprobe` shows `color_space=unknown`. To compare the two videos, decode each with its own matrix.

## Checking a video

[`tools/check-video`](../tools/check-video/README.md) compares a video with the PNG frames of the same render.

## Checking the whole program

```sh
blood build bvideo.render.main --release -o out/blood-video
node tools/end-to-end/end-to-end.mjs out/blood-video
```

CI runs this on Linux x86-64, Linux arm64 and macOS arm64. macOS is left out for drafts.

- Both projects in `fixtures/refusals` must stop with the features, first frames, files and lines in their `expected.json`, and with a code and a fix. No file may appear, and a video that had the name must stay as it was.
- The raw pixels of all 90 frames of `fixtures/first` must have the SHA-256 in `fixtures/first/frames.sha256`, with 1, 4 and 8 workers. All platforms compare with this one file. After a change that is meant to change pixels, `--update` writes it again.
- The title card must stop with exactly the problems in `fixtures/title-card/unsupported.json`: today gradients, opacity, text, shadows and images. The output and the CI run say that it was not rendered. When a part arrives, the check fails until `--update` has written the shorter list. When the list is empty, the title card must render, and `--reference FRAMES` compares its frames with those of the installed Remotion, which `tools/reference/capture-remotion.mjs` makes. The lines are an SSIM of 0.985 for each frame and 0.95 for each box around text, and 2 of 255 in flat areas, where the 5 by 5 pixels around have one colour in both pictures. This comparison needs `npm --prefix tools/reference ci`. The Title card workflow runs it on Linux x86-64, on pushes to `main` and by hand. It first makes the frames, or takes them from the cache, and checks them against the hashes in Git. If one differs, the job says that the reference differs, and compares nothing. When a frame of ours misses a line, the job uploads the four worst frames: ours, the reference and the difference. Until the list is empty, there is nothing to compare, and the job says so.
- The video of `fixtures/first` must pass `tools/check-video`. So must the video of `SeeThrough` in `fixtures/see-through`, whose frames are not opaque. It is compared with `OnBlack`, the same boxes on black.

Linux has no encoder until somebody agrees to Cisco's terms. The videos are then left out, and the output and the CI run say so. On a Mac, the videos use its hardware encoder, and one encoder that hangs can take the whole system down. Outside CI they are therefore only made with `--encode`.

## Open questions

1. For phase 2: the check could give the frames to the workers in another order than the render, and compare the hashes of the display lists. That finds projects whose picture depends on the order of the frames.

## A known difference from the reference

On the box project in `fixtures/first`, single pixels at rounded corners differ from the reference by up to 53 of 255. Chromium draws a page in tiles of 256 pixels, and its rounded corners depend on where a tile ends. With an earlier version of `pkg/draw` we drew the same box, 100x100 with a radius of 24, at 24 distances from the edge of a tile: at 17 of them the largest difference was 25 at the top corners and 13 at the bottom ones, and at the distances 5, 9 and 13 pixels it was 25 and 51. The 25 and 13 are the rest that the corner rule in `pkg/draw` leaves. We do not copy the tiles.
