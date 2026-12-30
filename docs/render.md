# The render command

```sh
blood build bvideo.cli.main --release -o out/blood-video
out/blood-video render [<entry>] [<composition>] [<output>] [options]
```

## Before the first render

You need:

- **Linux.** CI runs the whole program on x86-64 and arm64.
- **Blood 0.0.23 and Clang 16 or newer**, for the build.
- **Node 22.18 or newer**, because the bundler runs from the source in this repository. So the command has to be started in here.

```sh
blood pkg fetch
npm ci --ignore-scripts
blood build bvideo.cli.main --release -o out/blood-video
out/blood-video render path/to/project/src/index.ts MyVideo frames/
```

The packages of the project have to be installed too, in its own folder.

| Works today | Stops with an error today |
|---|---|
| One PNG file for each frame | A video file (BV6005) |
| Inline styles and style sheets with the properties in [css.md](css.md) | Other properties and values (BV2001, BV2002) |
| Animations of style sheets, by the time of the video | A transition that a browser would start (BV2007) |
| Blocks, flex boxes and absolute boxes | `display: grid` (BV2002) |
| Text in a font file that the project loads | Text in a font of the computer (BV4004) |
| Images | Sound, and elements such as `<video>` and `<svg>` (BV3020 for elements) |
| The writing API in [packages/api](../packages/api/README.md) | Code that needs a browser, such as `window` (BV3007) |

This is not all of it. Before it writes a frame, the command checks the project and names what it does not support, with the place in the source. After 20 different errors it stops looking for more.

## The command

The arguments are those of [Remotion's `render`](https://www.remotion.dev/docs/cli/render). Each one that this command does not follow is named.

`<entry>` is the entry file of a project, or a folder with a `bundle.json`. A first argument without a dot or a slash is the composition, unless it is such a folder. Then the bundler looks for the entry file of the project in the current folder: the one that `setEntryPoint` names, or a usual one such as `src/index.ts`. For an entry file the command starts `node packages/dev-bundler/src/cli.ts`, so it has to run in this repository, and needs Node. For a bundle it needs neither.

`<composition>` can be left out if the project has only one. If it has more, the error lists their ids.

`<output>` ends with `/`, for example `frames/`. It becomes a folder with one PNG file for each frame, `000000.png` and up. The number is the number of the frame in the composition.

**This version writes no video.** For a name such as `video.mp4` or `video.webm`, or without a name, it stops before any work with BV6005, and shows the command for a folder of PNG files. Any other name is an error.

An option is written as `--name value` or `--name=value`.

| Option | Meaning |
|---|---|
| `--props <JSON or file.json>` | Props over the composition's `defaultProps`. Anything but a JSON object is refused before the project is bundled (BV3031). |
| `--frames <first>-<last>` | Only these frames, both included. `100-` goes on to the end, and `5` is one frame. |
| `--output <output>` | The same as `<output>` |
| `--overwrite=false` | Stops if the output exists. `setOverwriteOutput(false)` in `remotion.config.ts` does the same, unless `--overwrite` is given. |
| `--codec <h264 or vp9>` | Only says again what the output's name says: `.mp4` or `.webm`. Anything else is an error. |
| `--ignore-bundler-settings` | Accepts that settings of `remotion.config.ts` are not applied (BV1016) |
| `--concurrency <n or n%>` | As `--workers`, or a part of the threads of the task pool |
| `--workers <n>` | How many frames are made at the same time, at most 64. The default is half the number of threads of the task pool, at least 1 and at most 8. That is a first choice, not measured. |
| `--json` | Prints the problems as one [diagnostics report](contracts/diagnostics.md) on standard output, instead of text on standard error |

### Options of Remotion that are not followed

Each is BV6023, and none shows its value.

- **An error**, with exit code 2 and before any work, if another film would come out or other files would be read: `--scale`, `--every-nth-frame`, `--width`, `--height`, `--fps`, `--duration`, `--public-dir`, `--env-file`, `--config`, `--sequence`, `--image-format=none` and a `--pixel-format` with transparency. Also any option that is not known, a list for `--frames`, and an argument too many. All of them are named at once.
- **A warning** if it is the same film: `--crf`, `--x264-preset`, `--video-bitrate` and the other options for the quality, the sound, metadata, dark mode, flags of Chrome, and `--timeout`.
- **Nothing** for what only says how the video is made, such as `--gl`, `--log`, `--hardware-acceleration` and `--browser-executable`, and for a value that changes nothing, such as `--scale=1`.

## What it does

1. **Bundle**, only for an entry file. The bundle goes to a temporary folder beside the output.
2. **Open** the bundle. Every file is checked against its SHA-256.
3. **Choose** the composition, its props and its rate.
4. **Check** every frame, without drawing it: JavaScript, fonts, layout, painting, pictures and the limits of the drawer (BV5011). A component can appear at any frame, so all of them are looked at. No frame has been written yet.
5. **Draw** the frames and store them in a temporary folder beside the output.
6. **Rename** that folder to its final name.

Worker `k` of `n` makes the frames `k`, `k + n`, `k + 2n` and so on, in both 4 and 5. Each has its own JavaScript runtime, tree, drawer and caches. A frame of a correct project depends only on its number, so `n` changes nothing in the picture.

**If a style sheet moves something,** a frame also depends on those before it: an animation starts in the frame that shows its element first, and a transition where a value changes. As soon as the check meets an element with one of them, it begins again at frame 0. Then each worker goes through all frames in their order, also those before `--frames`. It checks one block of them, and later draws every `n`-th one. Of the others it makes the JavaScript, and the styles if they are needed, but places and draws nothing. So such a video gains less from more workers. A frame that cannot be made ends the check.

**Memory for pictures.** The picture files of one frame may take 1 GiB when they are decoded, else the check stops with BV5011. Between frames a worker keeps up to 256 MiB of pictures and smaller copies, and reads the others again when they are needed. So at most, pictures take about 1 GiB plus 256 MiB for each worker, and their smaller copies up to 256 MiB more, but only if a frame needs that much. The number of workers is not chosen by the free memory.

## Problems

Each problem is printed once, with its first frame, sorted by that frame and then by file and line:

```text
src/Title.tsx:12:5: warning[BV5013]: box-shadow: the element is stretched by more than 4 to 1, so the picture may differ. Look at ...
  in 38 frames, first in frame 12
```

A frame that has an error but was made is still laid out, so that one run reports what JavaScript found and what CSS found. For a frame that was not made, because a component threw or never got ready, it reports only what JavaScript found. The text does not depend on the number of workers, as long as every frame was checked.

The check ends early after 20 different errors in one worker, after a frame that reached the limit of time or memory, or if the project cannot be started, or not again after an error. BV3032 then says that some frames were not checked. As text, 20 problems are printed, errors before warnings, and the number of the others. At most 200 different errors and 200 different warnings are kept, and BV3032 says if there were more. `--json` has all that were kept, with the same numbers of frames. A report that is larger than the contract allows has only BV9001, which says so.

| Exit code | Meaning |
|---|---|
| 0 | The output is complete. There can be warnings. |
| 1 | The project, the bundle or the system has a problem, and there is no output |
| 2 | Wrong arguments |
| 130 | Stopped with Ctrl-C, or with SIGTERM |

**After an error, the final name has what it had before.** The command looks at the name before it does any work. An older folder is replaced only if it is empty or has nothing but frames, that is files such as `000000.png`. It is replaced as a whole, so no frame of a longer render is left, and the new folder has the usual permissions. It keeps its name until every new frame is stored. Then it is renamed, the new one gets the name, and the old one is deleted. If the process is killed between the two renames, both are beside the output, with `.old` and `.part` at the end. Anything else with that name, such as a file or a link, is never touched, and is an error (BV6020).

**Ctrl-C** sets a flag that the workers read between frames. Then the temporary files are deleted. A worker inside JavaScript ends at the latest after the runtime's limit of 60 seconds, except in one long built-in call, which can run past it. If the process is killed, temporary files can stay, but never the final name. Their names are the output's name with `.part` or `.bundle` at the end.

## Only for projects that you trust

The JavaScript engine is not a security border. Its code runs inside our process, and a mistake in it could give a project everything that the process can reach. Whoever renders projects from strangers must start the command in a closed-off process, with a limit of time and memory from outside.

## Checking the whole program

```sh
npm ci --ignore-scripts
node tools/end-to-end/end-to-end.mjs out/blood-video
```

CI runs this on Linux x86-64 and Linux arm64.

- Both projects in `fixtures/refusals` must stop with the features, first frames, files and lines in their `expected.json`, and with a code and a fix. No file may appear, and a video that had the name must stay as it was.
- The title card must stop with exactly the problems in `fixtures/title-card/unsupported.json`. If that list is empty, it must render without a warning, twice with the same bytes. Whether its frames look like the reference is not part of this check.
- Ctrl-C while frames are written must end with 130 and leave the older frames as they were. A whole render must replace them.
- A folder with something else than frames, and any folder with `--overwrite=false`, must be refused and stay as it was. The name of a video must stop before any work.
