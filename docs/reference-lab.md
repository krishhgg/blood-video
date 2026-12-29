# Reference lab

The test projects under `fixtures/`, and the reference data that the renderer is measured against.

## Fixtures

| Path | What it is |
| --- | --- |
| `fixtures/fonts/` | Poppins and PT Serif, Regular and Bold, with licences and `SHA256SUMS` |
| `fixtures/title-card/` | A documentary title card. Composition `TitleCard`, 1920x1080, 30 fps, 150 frames |
| `fixtures/refusals/audio-and-blur/` | `Audio` and `filter: blur(4px)`, both present at frame 0 |
| `fixtures/refusals/late-audio/` | `Audio` that mounts at frame 30 and not before |

Each refusal project has an `expected.json` with the feature, its first frame, and the file and line that a pre-render check should report.

The river picture and the chime are original. `fixtures/scripts/make-media.mjs` computes them. The committed files are the reference, because compressed bytes can differ between Node versions.

You need Node 22 or newer. From the repository root:

```sh
npm --prefix fixtures ci
npm --prefix fixtures test
npm --prefix fixtures run typecheck
```

To render the title card:

```sh
cd fixtures/title-card
npx remotion render TitleCard out/video.mp4 --concurrency=2
```

The PT Serif copy avoids the letter pairs `fi` and `fl`, because that font replaces them with ligatures.

## Clean room

Remotion runs here as an installed program. Record its output, its version and the command. Do not open its package files, and do not paste its stack traces into this repository. See [CONTRIBUTING.md](../CONTRIBUTING.md).
