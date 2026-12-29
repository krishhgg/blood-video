# Writing API

What a video project gets from `import … from "remotion"`: components, hooks and animation functions. It is written from Remotion's public documentation and from watching what version 4.0.550 returns. No code comes from Remotion.

The source assumes nothing but the JavaScript language: no DOM, no Node and no timers.

## Animation functions

`interpolate`, `spring`, `measureSpring`, `Easing` and `staticFile` match the recorded values that Remotion returned within 1e-6, and exactly where it returned a whole number. The tables below name every exception.

We differ on purpose here:

| Input | Remotion | Ours |
| --- | --- | --- |
| `staticFile()` with `! ' ( ) *` in the name | Leaves them as they are | Percent-encodes them, like the bundler's asset list |
| `Easing.bezier()` or `Easing.ease` called with NaN or undefined | Returns a number close to the start of the curve | Returns NaN |
| `Easing.bezier()` with a vertical tangent, within about 1e-6 of that end | Up to 7.6e-5 away from the exact curve | The exact curve |
| An unknown `extrapolateLeft` or `extrapolateRight` | Treats it as `extend` | Throws |
| `spring({ delay: NaN })` | Returns the start value | Throws |

### Limits

Everything here is refused with a diagnostic.

- **The length of a spring that swings past its end, and that includes the default spring** (damping 10, mass 1, stiffness 100). This concerns `measureSpring()`, `Easing.spring()`, and `spring()` with `durationInFrames` or `reverse`. They work only with a damping of at least `2 * sqrt(mass * stiffness)`, which is 20 for the default mass and stiffness. `Easing.spring()` without a configuration is refused too. The diagnostic names the smallest damping that works.
- **Such a length above 120 fps, or of more than 5 seconds.**
- **`spring()` and `measureSpring()` below 23 fps.** How a spring moves there has not been worked out yet. 23.976 is the lowest frame rate that real projects use, and `frame / fps` is the time there and at 23.
- `interpolate()` to text, tuples or booleans, `outputType`, and `Easing.spring({ allowTail: true })`.

`spring()` without `durationInFrames` and `reverse` works for every spring from 23 fps on.

### Known gaps

**Open: how long a spring takes if it swings past its end.** The [documentation](https://www.remotion.dev/docs/measure-spring) says that a spring is finished "when the value never leaves the range [0.99, 1.01] after the end point", for a threshold of 0.01. By general maths, a spring with a damping of at least `2 * sqrt(mass * stiffness)` never passes its end. It enters that range once and stays, so the sentence has one meaning. For a spring that swings, Remotion often returns something else than the sentence says, and we do not know why.

We tried wider limits first, and measurements showed that they were wrong. Each set was chosen before it was recorded. This is how the documented rule did in all of them, without lengths of more than 5 seconds:

| Set | Springs | Lengths that differ |
| --- | --- | --- |
| `springs` | Usual ones and low damping, 23 to 240 fps | 99 of 2,782, and 104 of 1,920 values of `spring()` with a length |
| `springs60` | Wide range, 59.94 and 60 fps, thresholds up to 0.005 | 18 of 3,350 |
| `springs50` | Wide range, 23.976 to 50 fps | 64 of 12,596 |
| `limits` | Damping of 6 or more, 23.976 to 50 fps | 146 of 23,851 |
| `steady` | **Never pass their end, 23 to 120 fps** | **0 of 34,862, and 0 of 11,632 values of `spring()`** |

We thought of the last limit after we had seen the misses of the other sets. So `steady` is the only set that tested it. In all recorded sets together, none of 53,759 lengths of springs that never pass their end differs. That is a measurement and not a proof.

### Math

Platforms round some `Math` functions differently. The Blood engine replaces those, so this package always calls them through `Math` when it needs them and never keeps a reference. It uses `cos`, `exp`, `pow` and `sin`, which engines round differently, and `abs`, `floor`, `max`, `min` and `sqrt`, which they do not. It does not use `**`, because nothing can replace an operator.

## How it is checked

`test/fixtures/observe/` is a small project that runs the installed Remotion and writes down what it returns:

```sh
cd packages/api/test/fixtures/observe
npm ci
node observe.mjs development ../../observed-development.json
```

It downloads a browser into its own `node_modules`. For a call that failed it records only that, not the message. The other sets are `heldout`, `confirm`, `confirm2`, `confirm3`, `springs`, `springs60`, `springs50`, `limits` and `steady`.

Each constant and formula in the source says where it comes from: a page of the documentation, a recorded value, general maths, or, for `elastic`, `back` and `bounce`, memory of React Native's public Easing (MIT).

The `development` cases were chosen by hand while the code was written. The others are drawn from a fixed seed. Each was recorded only after the code had been finished, and the first result is the one that counts:

| Set | Values that differ at first | Pages that differ at first | Cause |
| --- | --- | --- | --- |
| `heldout` | 2 of 4,543 | 5 of 2,400 | `interpolate` used the wrong segment for a value exactly between two. A spring at rest was one rounding step short of its end. Nested `Sequence` starts were subtracted in another order, which changes the last digit of a fraction. |
| `confirm` | 0 of 5,571 | 148 of 3,600 | `freeze` in a `Sequence` that begins before its parent |
| `confirm2` | 0 of 971 | 1 of 7,200 | Rounding at the end of a `Sequence` with fractional times |
| `confirm3` | 0 of 503 | 1 of 9,000 | The same, in a case that the fix did not cover |

A page is one tree of `Sequence` elements at one frame. This package has no `Sequence` yet, so nothing here compares the pages. All causes among the values are fixed.

The first run of these sets used a formula for springs at low frame rates whose source could not be shown. It has been removed, so for springs these results say nothing about the code that is here now. The five sets under "Known gaps" were recorded later.

All recorded values stay in the files, also those that we refuse. Of 110,261 values, the test compares 76,563 and counts the others by reason: 30,678 need the length of a spring that swings, 1,935 a length of more than 5 seconds, 260 a length above 120 fps, 803 are below 23 fps, and 22 differ on purpose.

Left out, because the installed Remotion did not return in time: `measureSpring()` with a stiffness of 0, `spring()` with a `durationInFrames` and a `durationRestThreshold` of 0, and `spring()` with a `delay` of -Infinity.

## Diagnostics

The codes are listed in [the contract](../../docs/contracts/diagnostics.md#codes).
