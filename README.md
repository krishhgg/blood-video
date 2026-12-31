# Blood Video

Render existing React video projects to video files without a browser. The renderer is written in [Blood](https://github.com/anomalyco/blood).

**Status: just started.** Nothing here renders a video yet. The repository holds the workspace, the CI setup and the first timing helper. This page will list what works as it lands, with measurements.

## What we are building

A video is a React component that takes a frame number and returns that frame. You keep that component and change the command that renders it.

- Our own implementation of the writing API, a bundler, layout, text, drawing, audio mixing and encoding.
- One renderer for the preview and the final file, on Metal, Vulkan and the CPU.
- A Studio, a web player, rendering across several machines, a CLI with JSON output and an MCP server.
- A check that runs before a render and lists each unsupported feature with its file, line and a fix.

React, a small embedded JavaScript engine and the platform's video encoders are the parts we use instead of writing.

## Build and test

You need Blood 0.0.23 and Clang 16 or newer.

```sh
blood pkg fetch
bash pkg/codecs/build.sh   # only on Linux
blood check
blood lint
blood test
```

`pkg/codecs/build.sh` builds the libraries for VP9 video and Opus sound from their official source. It needs curl, tar, make, perl, clang, sha256sum and flock, and on x86-64 also `nasm`. It installs nothing on your system. You run it once: the result is kept in `~/.cache/blood-video` for every other copy of the repository. Without it, everything works except the VP9 and Opus encoders and the programs that use it. A Mac does not need it.

## Independence

This project is not affiliated with or endorsed by Remotion. We work from public documentation and from the output of an installed copy, never from its source. [CONTRIBUTING.md](CONTRIBUTING.md) has the rule that every contributor follows.

## License

MIT. See [LICENSE](LICENSE).
