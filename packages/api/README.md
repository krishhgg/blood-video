# Writing API

What a video project gets from `import … from "remotion"`: components, hooks and animation functions. It is written from Remotion's public documentation and from watching what version 4.0.550 returns. No code comes from Remotion.

The source assumes nothing but the JavaScript language: no DOM, no Node and no timers.

## Animation functions

`interpolate`, `interpolateColors`, `spring`, `measureSpring`, `Easing` and `staticFile` match the recorded values that Remotion returned within 1e-6, and exactly where it returned a whole number. The tables below name every exception.

We differ on purpose here:

| Input | Remotion | Ours |
| --- | --- | --- |
| `staticFile()` with `! ' ( ) *` in the name | Leaves them as they are | Percent-encodes them, like the bundler's asset list |
| `Easing.bezier()` or `Easing.ease` called with NaN or undefined | Returns a number close to the start of the curve | Returns NaN |
| `Easing.bezier()` with a vertical tangent, within about 1e-6 of that end | Up to 7.6e-5 away from the exact curve | The exact curve |
| An unknown `extrapolateLeft` or `extrapolateRight` | Treats it as `extend` | Throws |
| `spring({ delay: NaN })` | Returns the start value | Throws |
| `interpolateColors()` called with NaN | Returns a colour | Throws |
| `hwb()` in `interpolateColors()` with numbers that have no `%` | Draws a grey | Throws |

`interpolateColors()` takes hex colours, the 148 names of CSS, `rgb()`, `rgba()`, `hsl()` and `hsla()` with commas, and `hwb()`, `lab()`, `lch()`, `oklab()` and `oklch()` with spaces. It mixes in sRGB and returns `rgba()`. **`lab()` and `lch()` give the colours that Remotion gives, and a browser shows others for the same text**, because Remotion's numbers do not have the step from D50 to D65 that CSS has.

### Random numbers

**`random()` with a seed does not give the numbers that Remotion gives, so the picture may differ.** The four values on [their page](https://www.remotion.dev/docs/random) are not ours either. A film that uses it gets one warning (BV3017), which names who called it first and with which seed. The same seed gives the same number in every frame, every render and every engine: the first 53 bits of the SHA-256 ([FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final)) of `s:` or `n:` and the seed, for a text or a number, divided by 2^53. `random(null)` is like `Math.random()`, see [below](#repeatable-frames).

A new seed takes about 30 µs in the Blood engine, and one of the last 10,000 less than 1 µs. So 500 calls cost about 17 ms in a frame if the seeds are new in every frame, for example with the number of the frame in them, and 100 calls about 3 ms. With the same seeds in every frame, 500 calls cost about 0.3 ms.

### Slides

**`slide()` puts the scene that leaves in a slightly different place, and it does not center its content. Both give a warning (BV3003).** We made it from one sentence of [the documentation](https://www.remotion.dev/docs/transitions/presentations/slide), "the entering slide pushes out the exiting slide": both scenes move by their own size. So two scenes of the same size always touch, unless something else transforms them. We compared it with 540 recorded pages afterwards and did not change it.

- The scene that enters is at the same place. The scene that leaves is 0.01% of its size further on, on the side it moves to, than in Remotion. In the recorded picture of 64 x 48 that is 0.0064 pixels across and 0.0048 pixels down. Calculated from it, and not recorded: 0.19 pixels at a width of 1,920, and 0.11 at a height of 1,080. **There an edge between black and white can be some 50 of 255 off, in every frame of the slide.** So every `slide()` gives this warning while the scene that leaves is shown, also before the slide begins, and it says how many pixels that is, for a scene as large as the composition or for the `width` or `height` that `exitStyle` gives as a number. The warning also comes for an empty scene if `exitStyle` may show something itself, such as a background. It does not come if `exitStyle` has a `transform`, which takes the place of ours.
- In Remotion the element around a sliding scene has `justify-content: center` and `align-items: center`, and ours does not. This is so in every frame of the scene. Content that is neither absolute nor as large as the scene is in the middle there, and at the top left here. Such content gets a warning, and in the scene that leaves it is part of the one above. Put it into an `AbsoluteFill`, or give `slide()` an `enterStyle` and an `exitStyle` with `{ justifyContent: "center", alignItems: "center" }`, and both are the same. The check does not see what a stylesheet does.

A `<TransitionSeries.Transition>` without a `presentation` is a `slide()` too.

### Limits

Everything here is refused with a diagnostic.

- **The length of a spring that swings past its end, and that includes the default spring** (damping 10, mass 1, stiffness 100). This concerns `measureSpring()`, `Easing.spring()`, and `spring()` with `durationInFrames` or `reverse`. They work only with a damping of at least `2 * sqrt(mass * stiffness)`, which is 20 for the default mass and stiffness. `Easing.spring()` without a configuration is refused too. The diagnostic names the smallest damping that works.
- **Such a length above 120 fps, or of more than 5 seconds.**
- **`spring()` and `measureSpring()` below 23 fps.** How a spring moves there has not been worked out yet. 23.976 is the lowest frame rate that real projects use, and `frame / fps` is the time there and at 23.
- **`springTiming()` without a `damping`**, because it needs the length of its spring, and the default spring swings. `springTiming({ config: { damping: 200 } })` works. The other limits of `spring()` apply too.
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

We thought of the last limit after we had seen the misses of the other sets. So `steady` is the only set that tested it. In all recorded sets together, none of the 53,619 lengths that we return differs. That is a measurement and not a proof.

### Math

Platforms round some `Math` functions differently. The Blood engine replaces those, so this package always calls them through `Math` when it needs them and never keeps a reference. It uses `cos`, `exp`, `pow` and `sin`, which engines round differently, and `abs`, `floor`, `max`, `min` and `sqrt`, which they do not. It does not use `**`, because nothing can replace an operator.

## How it is checked

`test/fixtures/observe/` is a small project that runs the installed Remotion and writes down what it returns:

```sh
cd packages/api/test/fixtures/observe
npm ci
node observe.mjs development ../../observed-development.json
```

It downloads a browser into its own `node_modules`. For a call that failed it records only that, not the message. The other sets are `heldout`, `confirm`, `confirm2`, `confirm3`, `springs`, `springs60`, `springs50`, `limits`, `steady`, `edges`, `edges2`, `far1000`, `far10000`, `far100000`, `margin0`, `margin1000`, `margin100000`, `still`, `freeze`, `series`, `loop`, `track`, `colors`, `mixed`, `mixed2`, `colors2`, `looks`, `order`, `scenes`, `whole`, `overlays`, `timings`, `slides`, `halves`, `drawn` and `drawn2`.

Each constant and formula in the source says where it comes from: a page of the documentation, a recorded value, general maths, or, for `elastic`, `back` and `bounce`, memory of React Native's public Easing (MIT).

The `development` cases were chosen by hand while the code was written, and `still`, `freeze`, `series`, `loop`, `track`, `colors`, `looks`, `order`, `scenes`, `whole`, `overlays` and `timings` before it was. `slides` was chosen by hand after it, and `halves` to test one rule about overlays that `drawn` had shown. The others are drawn from a fixed seed. Each was recorded only after the code had been finished, and the first result is the one that counts:

| Set | Values that differ at first | Pages that differ at first | Cause |
| --- | --- | --- | --- |
| `heldout` | 2 of 4,543 | 5 of 2,400 | `interpolate` used the wrong segment for a value exactly between two. A spring at rest was one rounding step short of its end. Nested `Sequence` starts were subtracted in another order, which changes the last digit of a fraction. |
| `confirm` | 0 of 5,571 | 148 of 3,600 | `freeze` in a `Sequence` that begins before its parent |
| `confirm2` | 0 of 971 | 1 of 7,200 | Rounding at the end of a `Sequence` with fractional times |
| `confirm3` | 0 of 503 | 1 of 9,000 | The same, in a case that the fix did not cover |
| `edges` | – | 12 of 12,000 | The same. In this set every `Sequence` has fractional times that begin and end exactly on a frame. |
| `edges2` | – | 0 of 12,000 | |
| `far1000`, `far10000`, `far100000` | – | 0 of 27,000 | Like `edges`, for the 60 frames from frame 1,000, 10,000 and 100,000 |
| `mixed` | – | Not counted, of 18,000 | `Sequence`, `Series`, `Loop`, `Freeze` and `Track` inside each other. `Freeze` counted from the composition and not from the nearest parent. Rounding kept a frame in the round of a loop before. Last digits, see below. |
| `mixed2` | – | 9 of 12,000 | The same with more fractions. Only the last digit: `Series` added up the starts of its scenes in another order. |
| `colors2` | 0 of 3,200 | – | `interpolateColors` |
| `drawn` | – | 137 of 9,000 | `TransitionSeries` inside each other, without `slide()`. A mistake in a series was an error before the series was visible. The limits of an overlay of odd length were rounded. |
| `drawn2` | – | 0 of 9,000 | The same with another seed |

A page is one tree of `Sequence` elements at one frame. All causes are fixed, but for the last digit of a frame number in one tree of `mixed` (6 pages) and one of `mixed2` (1 page). There a `Loop` whose length is a fraction gives 7e-15 or -2e-15 where Remotion gives 0, so `useCurrentFrame() === 0` is false. The test names these pages. **A component in a loop that hands out a frame closer than 1e-9 to a whole one, but not whole, gives a warning (BV3003).** All 7 pages have it, and so do 236 others in which the frame is the same as in Remotion. Outside of loops such frames exist too. There they are the same on all recorded pages, so nothing is said.

The last cause was rounding: `-5.13 + 10.13` is 5.000000000000001 in JavaScript, but Remotion ends that `Sequence` at frame 5. We count a begin or an end as being on a frame when only rounding keeps it off, with a margin of up to and including `4 * Number.EPSILON` of the largest number involved. The `margin0`, `margin1000` and `margin100000` sets were written by hand to find that border: they move a begin or an end by one step at a time, near frames 10, 15, 17, 1,010 and 100,010, and inside a `Sequence` that began long before. All 19 borders in them agree with it. They were recorded before the margin was set, so they are not a held-out test. The sets in the table do not reach the border.

The first run of these sets used a formula for springs at low frame rates whose source could not be shown. It has been removed, so for springs these results say nothing about the code that is here now. The five sets under "Known gaps" were recorded later.

In the first recording of `drawn`, 272 pages were errors that Remotion does not have: after an error, our recorder showed one for all later frames of the same tab. Now each frame begins again. All sets for transitions were recorded again with it, and the 137 pages are the first code against that recording.

In the sets for transitions, numbers count with 12 digits, because our springs differ in the last ones. An element that Remotion puts around overlays is not compared. It has `display: contents` and draws nothing, and we leave it out, so only CSS that counts children can see it.

All recorded values stay in the files, also those that we refuse. Of 114,927 values, the test compares 81,225 and counts the others by reason: 30,678 need the length of a spring that swings, 1,935 a length of more than 5 seconds, 260 a length above 120 fps, 803 are below 23 fps, and 26 differ on purpose.

Left out, because the installed Remotion did not return in time: `measureSpring()` with a stiffness of 0, `spring()` with a `durationInFrames` and a `durationRestThreshold` of 0, and `spring()` with a `delay` of -Infinity.

## Diagnostics

The codes are listed in [the contract](../../docs/contracts/diagnostics.md#codes).

## Components and hooks

| Name | Supported |
| --- | --- |
| `registerRoot`, `Composition` | `id`, `component`, `width`, `height`, `fps`, `durationInFrames`, `defaultProps`. Not `calculateMetadata` or `lazyComponent`. `schema` is not applied, with a warning. |
| `Still`, `Folder` | Like `Composition`, always with one frame at 1 fps. A folder only checks its name. |
| `useCurrentFrame`, `useVideoConfig` | Everything |
| `Sequence`, `AbsoluteFill`, `Img` | `from`, `durationInFrames`, `trimBefore`, `freeze`, `hidden`, `loop`, `layout`, `style`, `className`, `width`, `height`. Not `playbackRate`, `crop…` or `effects`. `onError` of an `Img` never runs, because a picture that cannot be read is an error for the renderer. |
| `Series`, `Series.Sequence` | `durationInFrames`, `offset` and what `Sequence` has, but not `loop` on a scene |
| `Loop`, `Loop.useLoop` | `durationInFrames`, `times` and what `Sequence` has. Not `from`, which is not in the documentation: put the `Loop` into a `Sequence`. |
| `Freeze` | Everything |
| `Track` | The timing of a `Sequence`. It draws nothing itself. |
| `delayRender`, `continueRender`, `cancelRender` | Everything except time limits and retries, which have no effect |
| `useDelayRender` | The three functions above |
| `useRemotionEnvironment`, `getRemotionEnvironment` | Always `isRendering: true`, and everything else false |
| `getInputProps` | In components, also in the root component. At the top of a module only with a host that gives [`bloodVideo.inputProps`](#input-props), otherwise an error there. |
| `random` | Everything, but [with other numbers](#random-numbers) |
| `Audio` | Always refused, at the place where it is written |
| `TransitionSeries` | What `Sequence` has |
| `TransitionSeries.Sequence` | `durationInFrames`, `offset` and what `Sequence` has, but not `loop`. `from` has no effect. |
| `TransitionSeries.Transition` | `timing` and `presentation`, also your own. Not `motionBlur`. |
| `TransitionSeries.Overlay` | `durationInFrames`, `offset`, `hidden` |
| `linearTiming`, `springTiming`, `useTransitionProgress` | Everything but the [springs that swing](#limits) |
| `none`, `fade`, `slide` | Everything, but `slide` with [small differences](#slides) |

Anything else in this table's right column is reported when it is used. Other names from `remotion` and `@remotion/transitions` are reported by the bundler, and so are the other presentations, such as `@remotion/transitions/wipe`.

- **Styles** go out as React writes them for a browser: `marginTop: 5` is `margin-top` and `5px`. Shorthands stay as they are. The CSS side decides what is supported.
- **React is always version 19**, also for a project written for React 18. Two things that 19 took away change the picture without an error of React, so they get a warning here (BV3019), also in npm packages. With React 19 installed, Remotion shows the same picture as we do:
  - `defaultProps` of a function component, also inside `memo()`, `forwardRef()` and `lazy()`. The warning is only for elements where a value was missing. `React.createElement()` still fills them in, and classes keep them. A component that throws because a value was missing gets no such warning. React says only its name, which others can have too, so the error (BV3001) says that name. Then look for `defaultProps` in it.
  - The old context with `contextTypes`, if a component around it gives the value, for classes and functions.

  For string refs, `createFactory()` and components that return an object with `render()`, React 19 throws. `propTypes` never changed a picture.
- **Class names** that look like Tailwind's switch off the inline styles of `AbsoluteFill` and `Sequence` that they would override, as observed.
- **`useId()`** gives React's ids while a component runs. In messages they are numbered from the top of the tree, because React's numbers depend on which frames came before.
- **Refs** have no DOM element. Reading anything from one is an error, except `addEventListener` and `removeEventListener`.
- **Events** such as `onLoad` never happen, so a function for one is an error. Events that need a person, such as `onClick`, are ignored.
- **`addEventListener()` works for events that never come while a video is made**, on `window`, `document`, `document.documentElement` and refs. The function is never called, except for `resize`. Any other event is an error (BV3007, on a ref BV3006). Recorded in Remotion 4.0.550 on Linux x64 and macOS:

  | In Remotion | Events | Here |
  | --- | --- | --- |
  | Never | Keys, `pointermove`, `mousemove`, `scroll`, `focus`, `blur`, `visibilitychange`, `online`, `offline`, `storage`, `popstate`, `hashchange`, `message`, `pagehide`, `fullscreenchange`, `selectionchange`. The other events that need a person, such as `click`, follow from that. | Never |
  | Once for each browser tab, before the first effect | `load`, `pageshow`, `DOMContentLoaded`, `readystatechange` on `window` and `document` | Never in a component, but `load` on `document` with `capture` is an error, because it also hears images. All are an error at the top of a module |
  | In every frame | `resize` on `window` | In every frame, [see below](#resize) |
  | By real time | `transitionend`, `animationend` and the like | An error |

  **One known difference:** on Linux, Remotion's browser has a mouse at the corner 0,0. An element that covers the corner gets `mouseenter`, `pointerenter` and `mouseover` once for each tab, and is drawn with `:hover`. On macOS it does not. Here these events never come on any system.
- **`MutationObserver`** works for the attributes of `document.documentElement`, which never change. If [the time follows the video](#time-that-follows-the-video), it also works for the attributes of an element behind a ref. Any other use is an error.
- **Parts of the page answer as recorded in Remotion 4.0.550** on Linux x64 and macOS:

  | Name | Answer |
  | --- | --- |
  | `window.innerWidth`, `window.innerHeight` | The size of the composition. An error at the top of a module and in the list of compositions, where it is not known yet. |
  | `window.devicePixelRatio` | 1. In Remotion it is the scale of the render, which we do not have. |
  | `window.matchMedia()` | `min-`, `max-` or exact `width` and `height` in px, `orientation`, `prefers-reduced-motion`, `prefers-color-scheme`, `hover`, `any-hover`, `pointer`, `any-pointer: fine`, joined by `and` or commas, after `screen` or `all`. The page is light, and nobody asks for less motion. There is no mouse, as on Linux; on macOS there is one. Any other query is an error. |
  | `document.hidden`, `document.visibilityState` | `false`, `"visible"` |
  | `document.documentElement` | `className` is empty, `classList.contains()` is `false`, `lang` is `"en"`. Changing them is an error. |

- <a id="resize"></a>**A listener for `resize` is called in every frame, and must do the same each time.** Remotion sends `resize` once in every frame, after the effects, although the size stays the same, and the picture shows what the listener did. We do that too. Then we call the listeners a second time, which must change nothing. If it does, the picture would depend on how many frames a browser tab has rendered, so it is an error (BV3008). `setWidth(window.innerWidth)` is fine, and `setCount((count) => count + 1)` is not. At the end the frame is rendered once more from the start, and must give the same picture. That finds a listener that writes to a variable at the top of a module, if the picture of this frame shows it. If only a later frame shows a value that is the same each time, such as a width, nothing is reported. In Remotion such a frame is wrong only if it is the first one of its tab. A listener that is gone after its first call, for example with `once: true`, is checked in this way too.
  - **What it costs:** a frame with such a listener is built twice, each time from an empty tree, instead of once as a change of the last frame. If the listener sets a new value, each of the two builds also renders again. With 500 moving elements a frame took 25 ms instead of 4.3, or 33 ms if the listener set a new width, and its message had 198 KB instead of 86 (Node 26.15.1 on macOS, medians of 119 frames). Other frames cost nothing more. Use `useVideoConfig()` where you can.
  - Ids from `useId()` may differ between the two pictures. If they differ in anything else, the frame is built twice more without calling the listener. Where the pictures differ only by the numbers in ids, such as `clip1`, `mask-12` or `url(#a_7)`, and these rise by the same step in all four and are written in the same way (`a9` and `a10`, but not `a1` and `a02`), something else counts, such as a package. That alone is a warning (BV3008). A number that can be a value does not count as an id, such as `12`, `0.8`, `0:01`, `translate(10px)` or the colour `#a10`. This is a guess from the form: a text that people can see and that looks like an id, such as `clip1`, counts too if its numbers happen to rise evenly in all four pictures. Any other difference is an error, also if it cannot be told where it comes from, for example because the element is only there after the listener was called. Then decide with `useVideoConfig()` whether the element is there.
  - **Not found:** a listener that turns a variable of a module on and off, because each picture is made with two calls. Here the picture is the same in every order of the frames. In Remotion it depends on how many frames a tab has rendered.
  - Listeners for `change` of a media query are only called in the second round, because it is not recorded for which queries Remotion sends it. So what they set must be there already. For `prefers-reduced-motion` it never comes.
  - After the second call we compare the elements, the state of components, and what is in refs and memos. A change to a variable outside the components, to a field of a class instance, or to a store outside React is found only by the picture of the last rendering. A value of `motion` cannot be set in a frame at all (BV3008).
  - More than about a million values in the state cannot be compared and are an error.
- **`window.innerWidth` works, and there is still no `window`**, unless [the time follows the video](#time-that-follows-the-video). `typeof window` is `"undefined"`, so code that checks it first takes another path than in a browser, and the bundler warns about that. The names also work after `globalThis.` and `self.`, but not alone, as in `innerWidth`, and not by a name that is worked out: `globalThis[name]` is undefined.
- **Components of `motion` and `framer-motion`**, such as `<motion.div>`, animate by real time, and here only their first render counts. Every frame with one starts from a fresh tree, so these are right:
  - `style` with values from `useCurrentFrame()`, also the shorthands such as `x` and `rotate`
  - `animate` with such values, if the component itself has `initial={false}`
  - `initial` alone, and `whileHover` and the like, which need a person

  `animate` in any other way, `whileInView`, and `exit` inside `<AnimatePresence>` are errors (BV3016). So is a child that follows the `animate` of its parent but starts elsewhere, for example with an `initial` of its own: give it `inherit={false}`. **A prop that changes while the frame waits or renders again is an error too**, except for those that the packages read each time, such as `children`, `className`, handlers such as `onClick` and most of `style`. Render the component only when its values are known, and define other functions outside the component, because a new function counts as a change. In `<MotionConfig isStatic>` nothing moves and everything is read each time, so only `exit` in `<AnimatePresence>` is an error. `layout` and `layoutId` are warnings, because the element is at its new place at once. `<AnimatePresence initial={false}>` does not count: a browser would animate a child that appears later, and one frame alone cannot tell.

  **`exit` in `<AnimatePresence>` is an error in every frame, also while nothing leaves.** `exit` moves nothing while the element is there. But when a child is removed or gets another `key`, a browser goes on showing the old one and moves it out by real time. We saw this with version 15.0.3 in a simulated page: a frame that came after the change still had the old child, and the same frame alone had only the new one, or nothing. So a frame alone looks right and may not be. Whether something has left depends on the frames before, which another worker may render, and on how long the exit takes. Without `<AnimatePresence>` a browser removes the element at once, as we do, so there `exit` is allowed.

  **A still, or a range of frames that starts after a child has left, gets no error for it, and the old child is missing in the picture.** The child is no longer in the code of those frames, so there is no `exit` to see. In a browser that has drawn the earlier frames, the picture differs until the exit is over. If another child with `exit` is still in the frame, there is an error. A full render has the error too, from the frames in which the child is present.

  **An old render in Remotion may differ from ours where `animate` with `initial={false}` gets new values from the frame.** There the component stays from frame to frame and moves to each new value by real time, so it lags behind and depends on the order of the frames, while we draw the exact value of each frame. With the frame as its key, as in `<motion.div key={frame} …>`, Remotion draws that value too.

  Hooks and functions such as `useMotionValue`, `useSpring`, `useTime` and `animate()` ask for the time, so they stop with BV3008. The packages turn `initial={{ opacity: 0 }}` into 0.001 by themselves.

  The tests use version 15.0.3 of both packages. Version 11.18.2, 12.43.0, 13.5.1 and 14.14.0 of `framer-motion` gave the same in a short check. We know the components by an internal mark of the packages, and a test fails if a new version no longer has it.

### Repeatable frames

The same frame must look the same in every run and from every starting point. Remotion's documentation asks for this too, and warns against `Math.random()`.

- During a frame, `Math.random()`, `random(null)`, `crypto.randomUUID()`, `crypto.getRandomValues()`, `Date.now()`, `new Date()` and `performance.now()` are errors in the project's own code.
- **An npm package gets an answer to them, and the render a warning (BV3008).** The time is that of the frame, counted from 1970-01-01, so `dayjs()` shows a date in 1970. Random numbers are the same in every frame. The next frame then starts from a fresh tree, which costs time; a project whose packages do not ask pays nothing.
  - An animation library is right if the project sets its time, for example with a function such as `seek()`. **If it runs by itself, the picture is wrong**, and we cannot tell the two apart. Such a library may ask only once, so the warning stays for all later frames of the same runtime.
  - For `motion`, `framer-motion` and `motion-dom` the clock stays an error. They move things by it on their own.
  - Who asked is the code that made the call. `_.times(3, () => Math.random())` is a call of the project and an error. In `_.times(3, Math.random)` lodash makes the call, so that is a warning. In `useState(Math.random)` React makes it, but React does not count as a package, so that is an error.
  - The bundler writes down which lines of the bundle belong to which package. Everything else counts as the project, also code from `eval()` and packages of a workspace. Without this list all of them are errors.
- While the project loads they give the same values in every run, with a warning.
- Timers fire only while a frame waits for something. They run in the order in which they are due and take no real time. After 30 seconds of their time or 2000 timers, a frame that still waits is an error.
- **`setTimeout(run, 0)` also fires if the frame waits for nothing.** So does one that such a timer sets, up to five in a chain: Remotion 4.0.550 showed what the fifth did in all recorded frames. Nobody has recorded a longer chain, so its sixth timer is stopped and reported. These timers count towards the 2000 too, and what is left then is reported.
- **Any other timer that is left when the frame is complete is stopped, and reported with BV3014.** In Remotion it fires at some moment of the render, so no frame is certain. It is an error in the project's own code and a warning in an npm package. In lodash and gsap it was a time limit or a clean-up that does not show. This also holds for a time limit of your own that you do not stop with `clearTimeout()`. Timers set while the project loads run before the first frame.
- **A font belongs to the frames whose components add it.** The same holds for timers, for a `delayRender()` of the project that a component ends, and for everything else in the environment that a component changes. After such a frame, and after an error, the next one starts from a fresh tree and from the state after loading. That costs time in every frame, so load fonts outside the components if you can.
- What a frame writes to `process.env` holds for that frame only, also if it deletes `process.env` or makes a getter of it. Putting another object in place of `process` or `process.env`, and changes that cannot be undone, such as `Object.freeze(process.env)`, are errors in a frame. While the project loads they are allowed. An object that becomes `process` is copied, so what the project writes to its own one later does not reach `process`. This also holds if the host brings its own `process`. Its `env` and its other plain values are kept, but not its functions and objects, such as `argv`. Only Node's own `process` is not protected, for a host that runs the bundle in Node's global realm.
- `console` has the usual methods in every host. They go to the methods of the host where it has them, and otherwise do nothing. They never return anything, and an error while something is logged is ignored. Whether logging an object calls its `toJSON()` depends on the host.
- **Fonts that the project asks for while it loads are settled before the first frame.** The code that waits for them, the fonts it asks for next and the timers it sets still count as loading. Loading and a frame settle fonts before any timer fires. Timers from loading always run, also one that is only a time limit for a font that has arrived, so what it does counts for every frame. Within a frame such a timer is stopped, and reported with BV3014.
- An error in a timer fails the frame, like an error in a component. An error in a timer while the project loads is reported once with every frame, and the timer is stopped.
- A frame waits until no `<Suspense>` shows its fallback. If nothing is left that could finish it, that is an error. So a fallback is never part of a video.
- After an error boundary has caught an error, the next frame starts from a fresh tree.
- **The time zone is UTC on every computer.** Remotion uses the one of the computer, or of its browser. `new Date(2020, 0, 1)`, `getHours()` and text without a zone all mean UTC here.
- **`new Date(text)` and `Date.parse(text)` read only forms with one clear meaning.** These are the forms of the language, such as `2020-06-01T10:00:00Z`, those that `Date` writes, and `2020-06-01 10:00`, `2020/6/1`, `6/1/2020`, `June 1, 2020` and `1 June 2020`, with or without a time. A zone is `Z`, `UTC`, `GMT`, an offset such as `+02:00`, or `EST` and the like. A text without a digit, such as `"nonsense"`, gives an invalid date, as in every engine we tested. Any other text is an error, also when the project catches it. Remotion gives an invalid date for some of those texts, and guesses others.
- **`react-dom` has all its documented parts.** `flushSync()`, `unstable_batchedUpdates()` and `version` work. `preload()`, `preloadModule()`, `preconnect()` and `prefetchDNS()` do nothing, because they are only hints about what to load early. Everything else needs a page and is BV1006 when it is called: `preinit()`, `preinitModule()`, the functions for forms, and `createRoot()` and `hydrateRoot()` of `react-dom/client`. `createPortal()` is BV1006 when its result is in the tree. The report has the place of what is in the portal, or of the nearest element around it that the project has written.
- **A package may look at `document` to find out where it runs.** `document.compatMode` and `document.childNodes` answer as in a browser, because packages were seen to look at them. Reading anything from `document.childNodes`, or any other part of `document` except `document.fonts`, is BV3007.
- **Code that uses a global that only a browser has, such as `navigator` or `HTMLElement`, stops with BV3007.** The report names the global, and the npm package if one uses it. Nothing is put in its place: `typeof navigator` is `"undefined"`. So code that only asks whether such a part exists, or that catches the error itself, takes another way than in a browser, and the picture may differ. The bundler warns about such questions in the project's own code (BV1021), but not in that of an npm package. The known names are in `src/browser-names.ts`. A `ReferenceError` that code throws itself with the same text, such as "navigator is not defined", is reported in the same way. Any other name keeps the ordinary error, and so does `globalThis.navigator.userAgent`, because the engine only says that something is undefined there. If a module needs the browser while it loads, the bundle stops as with every error. A host with `onFailedLoad` gets the report as a diagnostic. For any other host, the error's message holds it.
- **Code that asks for such a global and catches the error gets a warning, BV3018.** `try { localStorage.getItem("a") } catch {}` goes one way in a browser and another way here, so the picture may differ. This also covers npm packages, error boundaries and rejected promises.
  - The warning names the global once for the whole video, but not the frame or who asked. A project may ask once and keep the answer, and then that depends on which frames a worker gets. So the warning belongs to the video, and it can come with a later frame than the one that asked.
  - If the code asked for more undefined names in one frame than the host notes, which is 256, one warning says that the list is not complete (BV3032). Then the order of the frames can decide which names are missing. The order can also decide whether the limit is reached at all, because code that asks once and keeps the answer adds a name only to the first frame.
  - **The order of the frames, and so the number of workers, can decide whether there is a warning.** We know of two ways: more than 256 names, as above, and a component that is removed while another frame is drawn, as below. If neither happens, the warnings of all frames together are the same in our tests, with 1, 4 and 8 workers.
  - It needs a host that offers `bloodVideo.takeUndefinedNames()`. With one that does not, such as Node or a `pkg/js` without it, there is no warning.
  - `typeof navigator`, `"navigator" in globalThis` and `globalThis.navigator` throw nothing, so this warning does not find them.
  - What a component asks for while it is removed is left out if the whole tree goes. If it is removed because the next frame does not have it, React cleans up its effects during that frame, and then there is a warning. That depends on the frame before: if frame 5 has the component and frame 0 does not, the order 5, 0 gives the warning and the order 0, 5 does not. If code asks for the first time while its component is removed and keeps the answer, a later picture may use that answer without a warning.
- `structuredClone()` copies plain objects, lists and simple values, also with loops, and sets, maps, errors, and objects such as `new Number(1)`. Dates, functions, objects of a class, errors with a `cause`, and options with something in `transfer` are BV3007. A plain object or list in `transfer` is a `DataCloneError`, as in a browser. Two copies are made where a browser throws or copies something else: of a `Proxy`, and of a built-in object such as a `Date` whose prototype was replaced by that of a plain object.
- `TextEncoder` and `TextDecoder` read and write UTF-8 as in a browser, also in parts and with `fatal` and `ignoreBOM`. `TextDecoder` also has windows-1252, which browsers call `ascii` and `latin1` too. Any other encoding is BV3007.
- `Intl.getCanonicalLocales()` takes simple codes such as `en`, `zh-Hant` and `pt-BR`. Other codes, and those that have been renamed, are BV3007.
- Everything else in `Intl`, `toLocaleString()` and its relatives, `localeCompare()` and `toLocaleUpperCase()` are errors, also while the project loads. Their results depend on the language of the computer, and not every engine has them. `Temporal` is removed.

A promise that is rejected and never handled cannot be seen from inside JavaScript. The host has to report it.

**State that a component keeps from earlier frames is not detected.** The picture then depends on which frames were rendered before, and nothing reports it. Four examples:

```tsx
let count = 0;
const Module = () => <p>{++count}</p>; // A variable of the module.

const Counter = () => {
  const frame = useCurrentFrame();
  const [seen, setSeen] = useState(0); // State of React, and the same with useRef().
  useEffect(() => setSeen((n) => n + 1), [frame]);
  return <p>{seen}</p>;
};

const show = _.throttle((frame) => frame, 1000); // A package that keeps a time in a variable of a module.
const Throttled = () => <p>{show(useCurrentFrame())}</p>;

const First = () => {
  const frame = useCurrentFrame();
  const [text, setText] = useState("");
  useEffect(() => setText(`Frame ${frame}`), []); // Runs only in the first frame that is rendered.
  return <p>{text}</p>;
};
```

The clean-up function of an effect belongs to this too. If its component is only there in some frames, the function runs in the next frame that is rendered, and only if an earlier one had the component.

Calculate what you show from `useCurrentFrame()` instead. Work that takes time belongs at the top of a module. In a component, keep the frame waiting with `delayRender()`, put the result into `useState`, and then call `continueRender()`.

### Time that follows the video

**A host can let the time follow the video.** It sets `globalThis.bloodVideo = { time: "video" }` before it runs the bundle. Without that, everything above holds. No host in this repository sets it yet. With it, `n / fps` seconds have passed in frame `n`:

- `performance.now()` is 0 in frame 0. `Date.now()` and `new Date()` start at 1 January 2026, 00:00 UTC, on every day and every computer.
- `setTimeout()` and `setInterval()` run when the video gets there, each at its own time. As in the [HTML standard](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html), a timer at the end of a long chain of timers waits at least 4 ms.
- `requestAnimationFrame()` has a fixed number of calls for each frame of the video, evenly spread, and the last is exactly at the frame: 3 at 24 fps, 2 at 25 and 30, and 1 at 50 and 60. That is 60 calls in a second at 30 and 60 fps, 72 at 24, and 50 at 25 and 50. Code that looks at the time moves at the right speed at every rate. Code that only counts its calls is faster or slower than on a screen with 60 pictures per second.
- `Math.random()` and `crypto` give one fixed series for the whole project. Each call takes the next number, so two components get different ones. If the project changes the order of its calls, its numbers change.
- **A component shows the time at which it was last rendered**, as in a browser. `<p>{new Date().toISOString()}</p>` alone stays at the time of frame 0. A component whose clock has to be right in every frame calls `useCurrentFrame()`, or sets its state with a timer or an animation frame.
- **Waiting takes no time of the video.** While `delayRender()` holds a frame, the timers of the next 30 seconds run early. They, and the promises that they settle, see a clock that goes on with them, so a chain of timers or a `debounce()` comes to its end. Components still see the time of the frame. After the wait, timers that were started or repeated in it go on as if it had taken no time.
- Timers that the project sets while it loads also belong to the video. They run early only if a `delayRender()` at the top of a module is still open, or if `registerRoot()` has not been called.
- Warnings name the first call: BV3033 for the time, and again for the first date, and BV3034 for random numbers.

The start date, the number of animation frames, the seed and the limits below are our own choices.

**State then grows from frame to frame, so frame `n` is always made from frames 0 to `n`.** If the host asks for a later frame, the ones in between are rendered too, but no message is sent for them. **The answer does not have every problem of the frames in between.** It has what their code asked for and did not get, such as a missing part of the browser. A style that is not valid or an element that is not supported is only told for the frame that was asked for, so a host that wants all problems asks for every frame. A frame is therefore the same, whichever frames were asked for before it. To go back, or on after an error, the host has to load the bundle again.

These are errors: more than 2000 timers and animation frames in one frame (BV3009), and a frame after the first 18,000 (BV3035).

**A ref gives an element that takes writes**, and keeps them from frame to frame. Without the switch, every use of one is BV3006. A write is in the picture also if React does not render:

| Supported | How |
| --- | --- |
| `style.x = v`, `Object.assign(style, …)`, `style.setProperty()`, `style.removeProperty()` | A number without a unit is ignored where CSS needs one, as in a browser: write `` `${x}px` `` |
| `querySelector()`, `querySelectorAll()` | As those of `document`, for what is inside of the element. There `div` is fine too |
| `classList` | As in a browser, also for writing. `supports()` is an error |
| `setAttribute()`, `removeAttribute()`, `getAttribute()`, `hasAttribute()` | Not for events. Of `style`, only `setAttribute()`, which replaces all of it |
| `textContent` | The text goes in place of the children |
| Reading `style.x` and `style.getPropertyValue()` | Only if it is certain which text a browser gives. It writes `#fff` as `rgb(255, 255, 255)`, so that is an error here |
| `"x" in style` | For the 758 styles that Chrome 161 has a name for, in `src/style-names.ts`. Any other name is not there, also when it is read |
| `ownerDocument`, `getRootNode()` | The `document`, and for an element that is not in the page, the topmost element around it. As everywhere, what `document` does not have is an error with its name |
| `tagName`, `ownerSVGElement`, `compareDocumentPosition()` | The last one only with an element that is in the same element of the project |
| `x instanceof Node`, `Element`, `HTMLElement`, `SVGElement` | Also for `document`, `document.documentElement` and `document.body`. Not the class of one tag, such as `HTMLDivElement` |
| Constants of `Node`, such as `Node.DOCUMENT_POSITION_FOLLOWING` | Also on the other three classes and on their `prototype`. Anything else there is BV3007, also if code only asks whether it is there |

- **React and the project take turns.** React writes only what changed between two of its own renders. So a write stays until the project writes the same name again, or until React gets another value for it. Recorded with react-dom 19.3.1 in Chrome on Linux arm64, without comparing pixels: 53 cases with 186 steps, in `test/observed-refs.json`.
- **Numbers come back as Chrome writes them:** with six digits that count, so `translateX(33.33333333px)` is read as `translateX(33.3333px)`. Of small values, Chrome drops what is after the seventh decimal in some properties and transforms. That was recorded for transforms. For other lengths it is an error where it makes a difference, and so is a number exactly between two.
- **Of a short form and one of its parts, such as `margin` and `margin-top`, the later write counts.** To take away one part of a short form that is set is an error, because what is left has no text here.
- **It is an error if React adds, moves or takes away children of an element whose `textContent` the project has set.** A browser shows a mix or throws.
- **`""` and `null` clear a style**, as in a browser. `undefined` does not: a browser ignores it, and so do we where it is certain, such as for `opacity`, `transform` and `width`. Elsewhere it is an error, and so are `NaN` and `!important`. Any other value that CSS does not know goes to the renderer, which reports it. A browser would ignore it.
- Everything else of an element is BV3006 with its name, such as `innerHTML`.
- **Of an `<input>`, use `value` for a text that changes.** Once it has shown a `defaultValue`, a browser keeps that text, so another `defaultValue` is BV3006, with and without the switch. So are `autoFocus`, `focus()`, and writing or reading `value` through a ref: the ring and the cursor of the focus are not drawn. Recorded with react-dom 19.3.1 in Chrome on Linux arm64: 17 cases, in `test/observed-fields.json`.
- **Sizes are there only if the host has a layout at hand**, in `bloodVideo.sizes`. No host in this repository has one yet, and then they are BV3006 too. With it, these work: `getBoundingClientRect()`, `offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight`, `clientLeft`, `clientTop`, `clientWidth` and `clientHeight`. On an element of SVG only the first does.
  - The layout sees everything that React and the project have changed up to the question. An element that is not in the page gives 0, as in a browser.
  - **A size that the layout is not certain of is an error (BV3036), and never a guess.** The frame fails also if the project catches the error.
  - Reading many sizes in a row costs one layout. Changing something before each one costs a layout every time, and more than 100 in one frame are an error. The number is our own choice. What an observer looks at by itself does not count.
  - It is an error to ask while React changes the elements: in the clean-up function of `useLayoutEffect()`, or in a function given as `ref`, when it is called with `null`.
- **[A listener for `resize`](#resize) is called twice for each frame**, also in those that nobody asked for and before the last timers of the frame, to find one that does something else each time. After each call, all components that read the frame or the size of the video are rendered once more. If the second picture differs, for example because the listener counts in a variable of a module, that is BV3008. A listener may stop its timer or animation frame and start it again for the same moment, as one that waits until the size is at rest. Not found: a component in `memo()` that reads such a variable, but neither the frame nor the size.

**There is a `window`, for the project and for packages**, because a browser has one for both. So code that asks `typeof window` takes the way that it takes in a browser. It is also there as `self`, and at the top of a module.

| Code | Answer |
| --- | --- |
| `innerWidth`, `innerHeight`, `devicePixelRatio`, `matchMedia()`, `addEventListener()`, `removeEventListener()` | As in the table above, with or without `window.`. An error at the top of a module stays one |
| A name that a browser does not have, such as `window.global` or `document.get` | `undefined`. A name that it has in `document` and we do not is BV3007 when it is read, and `in` says that it is there |
| A function or class that a browser has and we do not, such as `fetch` or `document.createTextNode` | `typeof` says `"function"`. Every use is BV3007 with its name: a call, `new`, or reading a part of it. A part that no function of a browser has is `undefined`. Many packages only look, to find out where they are |
| `x instanceof` such a class | The window is a `Window` and an `EventTarget`. So are the other objects of the page what they are in a browser, such as `document` or a 2D context. Otherwise it is `false` if we did not make `x`, and BV3007 if we did. For the element of a ref, only the classes of elements are an error, such as `HTMLDivElement` |
| `scrollX`, `scrollY`, `pageXOffset`, `pageYOffset`, and `scrollTop` and `scrollLeft` of `document.scrollingElement` | 0, because nobody scrolls the page. Scrolling is an error |
| `scrollWidth` and `scrollHeight` of `document.documentElement` | How far the page reaches with everything in the composition. The host has to say it, in `bloodVideo.pageScroll`. No host in this repository does that yet, and then it is BV3007. It is one too if the layout cannot tell it, or if a script has put an element into `document.body` |
| `clientWidth`, `clientHeight` of `document.documentElement` | The size of the composition, also if the content is larger or a style sheet gives scroll bars a size, because Remotion's browser hides scroll bars. An error where `innerWidth` is one |
| `AbortController`, `AbortSignal` | As in a browser, also as the option `signal` of `addEventListener()`. `AbortSignal.timeout()` and `AbortSignal.any()` are errors |
| `URL`, `URLSearchParams`, `webkitURL` | As in Chrome, which does not follow [the standard](https://url.spec.whatwg.org/) everywhere. An address is BV3007 with its text if we are not certain what Chrome makes of it: a host with other letters than those from a to z, of Western Europe, Cyrillic, Japanese, Chinese or Korean, `file:` with four slashes or without a path, a backslash in an address relative to one such as `foo:/a`, and a few rare forms more. `URL.createObjectURL()` is BV3007, because there is no page that could keep the file |
| `NodeList`, `DOMTokenList`, and `.prototype` of other lists such as `CSSRuleList` | What packages look at while they load: the iterator, the name, and `keys`, `values`, `entries` and `forEach`, which only some lists have. Where they are missing, a package can put its own in. Anything else in there is BV3007. `document.all` gives `undefined`. In a browser it is an object that says that it is `undefined`, which no script can copy |
| `MessageChannel`, `MessagePort` | As in a browser. A message takes no time of the video. It comes after the promise jobs, in its order among the timers that are due, and before the next animation frame. What can be sent is what `structuredClone()` copies. The event `close` and a list of what to transfer are errors, and so are more than 2,000 messages, timers and animation frames together in one frame |
| `ResizeObserver`, `IntersectionObserver` | See below. Only if the host has a layout at hand, otherwise BV3036 when something is watched |
| `document.createElement()`, `createElementNS()` | An element that is not in the page, with the same parts as that of a ref. Packages look at the `style` of one while they load. Whatever would show it is an error, such as its `appendChild()` |
| `document.defaultView` | The `window` |
| `navigator` | That of Chromium 161.0.8219.4 on Linux x86-64 on every computer, which is our reference browser. `userAgent` has this version, `platform` is `Linux x86_64`, `language` is `en-US`, `onLine` is true and `maxTouchPoints` is 0. `hardwareConcurrency` is 4, which is our own choice. `scheduling.isInputPending()` is false, because nobody touches the page. `connection.effectiveType` is always `4g` and `connection.saveData` false, whatever network the computer has. The rest of `connection`, such as `downlink`, is BV3007, because Chromium measures it anew in each start. **A difference to Remotion on purpose:** its page is a secure context, and ours is not, so `isSecureContext` is false, and `clipboard`, `serviceWorker`, `mediaDevices`, `gpu` and the like are not there. Packages have a way of their own for this, which is safer than an object that fails when it is used. One warning for the whole video, BV3018, lists all names that the code has asked for. `navigator.clipboard.writeText()` without a look first is BV3007. `crypto.randomUUID()` is there all the same, with our fixed random numbers. Using `permissions`, `sendBeacon()` and other parts that need a real browser is BV3007 with the name |
| `MutationObserver` | For the attributes of an element behind a ref, whoever writes them: React or the project. Several observers are told in the order in which they were made, as in Chrome. These are BV3007: `childList`, `characterData`, `subtree`, `attributeOldValue`, and `addedNodes` and `removedNodes` of a record |
| `document.getElementById()` | The first element of the project with this id, or `null`. What else is on the page of a render is not known here |
| `document.querySelector()`, `querySelectorAll()` | The elements of the project, by tag, `#id`, `.class` and `[attribute]`, joined with a space, `>`, `+` or `~`, and lists of these. An empty list always means that there is nothing. It is BV3007 with the text of the search if a selector is another one, such as `:first-child`, or if the search could find something of the page around the project, as `div` could. `div.card` and `.card div` are fine |
| `document.body` | An object to compare with. `appendChild()` and `removeChild()` take an empty `<div>` that the project has made itself, see below. Every other use is BV3007 |
| `error instanceof DOMException` | As in a browser, with `name`, `code` and constants such as `ABORT_ERR`. An aborted signal has an `AbortError` |
| `"x" in document.documentElement` and the like | `true` for every name that Chrome has there, also if using it is an error. The names were recorded: `src/kind-names.ts`. For an object whose names we do not know, asking is BV3007 |
| `Element.prototype`, `HTMLInputElement.prototype` and those of all other elements | A look gives what Chrome gives: `"closest" in Element.prototype` is `true`, `Element.prototype.closest` is a function, and `Object.getOwnPropertyDescriptor()` says what kind of part it is. Many packages look there while they load, and most never use what they find. Calling such a function, or the `get` and `set` of an attribute, is BV3007 with the name. So are reading an attribute from a prototype, such as `HTMLElement.prototype.inert`, changing a prototype, and a list of its parts |
| `performance` | `now()` and `timeOrigin`. `mark()` and `measure()` do nothing that could be seen, and every way to read a mark is BV3007, as is the rest |
| `new Path2D()` | An object with `addPath()`. Nothing can draw it, because there is no canvas |
| Anything else that a browser has and we do not, such as `window.localStorage` | `"localStorage" in window` is `true`, and reading it is BV3007. Without `window.` it is still missing: `typeof localStorage` is `"undefined"` |
| `window.x = 1` | Kept for all later frames, also as `x`. An error for names where a browser would do something, such as `window.onresize` and `window.location` |
| `Object.getOwnPropertyNames(window)` | The names that Chrome has there, and those of the project, in another order. `Object.keys(window)` and the like are BV3007 |
| `new OffscreenCanvas()` | One with a 2D context and `transferToImageBitmap()`, which gives a picture without pixels. Everything that would show it is BV3007. `HTMLCanvasElement.prototype` has no `transferControlToOffscreen`, which is also what a browser without this part gives. So a package draws without a worker, and a warning says so once (BV3018). The [README of canvas-confetti](https://github.com/catdad/canvas-confetti#readme) says of `useWorker`: "If it is not supported by the browser, this value will be ignored" |
| `new VTTCue()` | A cue with its parts, as in Chrome. Nothing shows it, because there is no track. A listener and `getCueAsHTML()` are BV3007 |
| `reportError()` | An error of the frame (BV3001) with its text |

- **`getComputedStyle(ref.current)` knows `transform` and `opacity`**, as properties and with `getPropertyValue()`, where it is certain what a browser says: `"none"` and `"1"` if nothing gives the element a value, and `transform: none` or a number for `opacity` from its `style`. Anything else is BV3007 with its name, such as `getComputedStyle().height`. It is also an error if a rule of a style sheet may match, because only the renderer knows which rule wins. For that, the host gives the text of all sheets as `bloodVideo.styles`, or `""` if there is none. Without it, every answer is an error. The cases are in `test/fixtures/computed/`.
- **`getComputedStyle()` of `document.documentElement` and `document.body` knows `writingMode`, `flexDirection` and `direction`**, which `useScroll()` of `motion` asks for, and `position`, also with `getPropertyValue()`. They are `"horizontal-tb"`, `"row"`, `"ltr"` and `"static"` where it is certain that no style sheet gives the element a value, and otherwise BV3007 with the reason. `<body>` has the `writingMode` and the `direction` of `<html>` too, and never the other way round. Any other name is BV3007.
- **A name that is no CSS property is `undefined` in `getComputedStyle()`**, as in a browser, and `""` from `getPropertyValue()`. `motion` looks for `originX`, `originY` and `originZ` there. We know this of the names in `NOT_CSS` in `test/fixtures/computed/cases.ts`. Any other name that we do not know is BV3007, because it could be a property.
- **A `<canvas>` behind a ref has a 2D context for rectangles, whole circles and ellipses, shapes with four corners and lines of text.** The renderer in this repository gets what is on it, but cannot draw it yet, so a `<canvas>` is still an error there. With a host that has no `setDrawing`, a canvas with a context is BV3006. There are no pixels here: the script keeps a list of shapes, and the renderer gets it when it has changed.
  - **Known:** `width` and `height` of the canvas, `globalCompositeOperation` with its first value `source-over`, `fillStyle` with `#…`, `rgb()`, `rgba()`, `black`, `white` or `transparent`, `fillRect()`, `clearRect()` of everything, `beginPath()`, one whole `arc()` or `ellipse()`, or `moveTo()` and `lineTo()` with four corners, `closePath()`, `fill()`, `translate()`, `scale()` and `setTransform()` without turning. `createPattern()` takes the picture of an `OffscreenCanvas`, because packages try that before they draw, but nothing can be filled with it. `getImageData(0, 0, 1, 1)` answers only after one rectangle of an opaque colour over everything, because projects read the numbers of a colour that way.
  - **Everything else is BV3006 with its name**, such as `canvas: measureText`, `canvas: getContext("webgl")` or `canvas: clearRect()` of a part. So is a colour in another form, also one that a browser would leave out.
  - **Text:** `fillText()` with a place, `font`, `textAlign` with `start`, `left`, `center`, `right` or `end`, and `textBaseline` with `alphabetic`, `top` or `middle`. A `font` has `italic`, a weight as a number or `bold`, a size in `px` and names, in this order or with the first two swapped, such as `italic 700 48px Inter, sans-serif`. What a browser makes of 92 texts for it is in `test/observed-canvas-fonts.json`: those that we take mean the same there, and all others are BV3006, also those that a browser would leave out. `strokeText()`, `measureText()`, `letterSpacing`, a largest width, and a transform that stretches or mirrors a text are BV3006 too.
  - A text on a canvas stays as it was drawn. If a `FontFace` for it is loaded later, a browser keeps the letters of the other font, and that is BV3006 until the canvas is cleared and drawn again. Draw after `document.fonts.ready`.
- **`document.fonts.load(font, text)`** gives the faces that a browser takes, and waits for them. It looks only at faces that the project added to `document.fonts`. A name that none of them has is BV3007, because a style sheet could have it, and so is a font text that a canvas would not take. It never gives an empty list for a name we do not know. `document.fonts.check()` is BV3007 too.
  - What is on it stays from frame to frame until everything is cleared or a size is written. More than 100,000 shapes are an error. The number is our own choice, and so is the largest canvas of 16,384 pixels for each side. That counts for the size it has in the picture, also if it was smaller before.
  - The programs in `test/fixtures/canvas/` run in Chrome too, and give the same pixels.
- **A script may put an empty `<div>` into `document.body`**, as code does that draws something on a click. Nothing of it reaches the renderer, so it is only allowed while it is certain that nobody could see it. Before each picture it is looked at again, and it is BV3007 with the reason if it has a text, a class, an attribute other than `id`, `role`, `aria-…` or `data-…`, or a style that could paint something, such as a background, a border, an outline, a shadow or a scrollbar. The same holds for every rule of a style sheet that may be for it, whichever rule wins, so the host has to give `bloodVideo.styles`. It needs `position: fixed` or `position: absolute` in its style. `document.getElementById()` finds it, `remove()` takes it away, and asking for its size is an error. The styles that are allowed are in `test/fixtures/body/styles.ts`, and Chrome shows none of them.
- **`getComputedStyle(ref.current)` asks the renderer for `backgroundColor` and `animationName`**, in `bloodVideo.computed`, because only the renderer knows which rule wins. No host in this repository has it yet, and then it is BV3007. It gets the changes since the last question, the element, the fonts and the name, `background-color` or `animation-name`, and answers with the text that a browser gives, such as `oklch(0.205 0 0)` or `none`, or throws an error with the reason. A question after a change costs as much as a layout. As with sizes, asking again without a change costs nothing, and more than 100 questions with a change before each are an error.
- **A `ResizeObserver` looks once in each frame of the video**, also in those that nobody asked for: after the timers and the last animation frame, and before the picture. If its function changes something, React works and it looks again, so the change is in the same frame.
  - **This differs from a browser**, which looks at each frame of its own. A size that comes and goes between two frames of the video is not told.
  - More than 10 rounds of calls in one frame are an error (BV3013). In a browser such a size would go on changing. The number is our own choice.
  - While `delayRender()` holds the frame, it looks too, so its function may call `continueRender()`.
  - `contentRect`, `contentBoxSize` and `borderBoxSize` are there. These are BV3007: `devicePixelContentBoxSize`, watching the page itself, and watching an element inside of an `<svg>`.
  - Each frame in which something is watched costs a layout, also if nobody asked for it.
- **An `IntersectionObserver` looks once in each frame too**, when the sizes are at rest. The same limits hold: an element that comes into view and leaves again between two frames of the video is not told, and more than 10 rounds of calls in one frame are BV3013.
  - The page is as large as the composition, and only the page can be the `root`. Another one is BV3007, and so are `scrollMargin` and `trackVisibility`. `threshold` and `rootMargin` work. As in Chrome, and other than in the specification, `isIntersecting` is `false` if less of the element is in view than the smallest threshold.
  - Several observers are told in the order in which they were made, as in the specification. In Chrome the order changes from run to run.
  - **What the elements around it cut off is not in view.** The host has to say which part is left, in `bloodVideo.visiblePart`. No host in this repository does that yet. If it cannot say it for an element, that is BV3036.
- The names were recorded in Chrome for Testing 161.0.8219.4 on Linux arm64, and are in `src/window-names.ts`. `test/fixtures/window/` has the recording and what we expected before it.
- **`DOMContentLoaded`, `load` and `pageshow` come once**, before the first component, for listeners from the top of a module: `DOMContentLoaded` on `window` and `document`, the others on `window`. `document.readyState` is `"loading"` before them, `"interactive"` from `DOMContentLoaded` on and `"complete"` from `load` on.
- `globalThis === window` is `false` here, and an element with an id is no variable of the page. In a browser both differ.

**Components of `motion` and `framer-motion` can do less here than above.** An element takes what a project writes into it, but it is not proved yet for these packages. So their hooks and `animate()` stay errors (BV3008), and so do `animate`, `whileInView` and `exit` (BV3016). A component also stays from frame to frame, so a `style` with values from `useCurrentFrame()` is a change, and an error too. Because there is a `window`, `motion` also starts its clock for components that stand still. So nearly all of them are errors for now.

### Google Fonts

`loadFont()` from `@remotion/google-fonts/Inter` and the other families takes font files that are in the project. **A render never loads them from the network.** The [font lock file](../../docs/contracts/font-lock.md) lists them with their SHA-256. For now you write it by hand.

```ts
import { loadFont } from "@remotion/google-fonts/Inter";
const { fontFamily } = loadFont("normal", { weights: ["400", "700"], subsets: ["latin"] });
```

- The style, `weights` and `subsets` must be given, and only the subset `latin` works. Without them Remotion 4 loads everything, which is an error here (BV3003). So are `document`, `getInfo()` and `loadVariableFont()`. `ignoreTooManyRequestsWarning` does nothing.
- **A font that is not in the project is an error** (BV4010) that says which one it is and where it belongs. All missing fonts are reported at once, also if the project catches errors.
- Every error of this module stays for all later frames of the same bundle, because a project can keep what `loadFont()` returned.
- Each file is one weight, declared with its `unicode-range`. Remotion 4.0.550 declares single weights too, as recorded for three families.
- `fontFamily`, `waitUntilDone()`, `fonts` and `unicodeRanges` are returned. `fonts` lists only the Latin fonts in the project, with their addresses in the bundle. Remotion lists every font of the family there. If the lock file has two files for one style and weight, or files with different ranges, these fields cannot say so, and `loadFont()` is an error (BV3003).
- The import name does not say how the family is written: `TitanOne` is "Titan One". So `fontFamily` of a family that is not in the lock file is an error as soon as the bundle contains a use of it (BV4010). `require()` and passing on the whole module count as a use.

### Fonts in components

Load fonts at the top of a module, as Remotion's documentation shows. A component may load one too, but that has a price:

- The next frame starts from a fresh tree, so every frame takes longer and sends the whole tree.
- **A frame is refused, with BV4003, if a component added a font in an earlier frame but not in this one, and this frame could use it.** Such a project may remember in a variable that the font is loaded, and then the frame would have had the font if it had been rendered alone. We cannot tell this from a component that is only there in some frames. The same holds for a font that could not be read in an earlier frame, also of another composition.
- We do not see stylesheets here. So a frame "could use" the font if a style or attribute names it, if any element has a class, or if the element around some text does not set a font in its own `style`. **With classes, a font that is loaded in a component that is only there in some frames is therefore refused, even if no other frame uses it.**
- **Such a render can pass or fail depending on which worker gets which frame.** After an earlier frame has added a font, text is never drawn without it in silence. The check does not look at other things that depend on a font: text that only a stylesheet adds, lengths such as `2ch`, and the place of a picture in a line of text.

## Interface for the engine

A bundle connects itself in one of two ways.

**A host with `bloodVideo.connect()`**, such as `pkg/js`, gets `{ compositions, evaluate, waitingFor }`. The bundle takes what the host offers before any module of the project runs, and removes the global, so a project cannot connect anything else or change the writer. Besides `ops` and `diagnostics`, `evaluate` returns three fields:

- `made` says whether there is a picture. It is `false` for the status `failed`. An error among the diagnostics does not say it, because a frame can be made and still be wrong, and an empty message does not either, because an unchanged frame has one. After a failure the caller keeps its tree as it was: the next message removes what is in it.
- `fonts` lists the font files that text may use. They are in the order in which the project added them to `document.fonts`, and one that was deleted and added again counts from the last time. This order is a promise, because with several files for one family the one added last wins. Such a host cannot load files while JavaScript waits, so the project is told that each font is ready before anyone has loaded it. **Whoever calls `evaluate` must load every file in `fonts` before drawing the first frame, and must stop with an error if one fails. A later frame can list more fonts, and the same holds for them before that frame is drawn. No frame may be drawn with another font without a report.**
- `stack` belongs to an error that the project threw.

`compositions` returns the list of compositions, each with its own `diagnostics`. If something is wrong with the project as a whole, such as two compositions with one id or a component that throws, the first entry is `{ diagnostics, stack }` instead of a composition. No composition has a `stack`.

If a diagnostic of a frame is an error, do not draw the frame. `ops` is then still a valid message, so the next one can follow it.

Such a host may also bring `bloodVideo.SceneWriter`, a class that writes the SceneOps message. If it is there when the bundle loads, it is used instead of the one in `src/wire.ts`. It must have the same methods and write the same bytes.

It may also bring `bloodVideo.loaded()`. The bundle calls it once, in the first request: after the timers and fonts from loading, before the first component. From then on, a changed built-in object is a mistake of the project.

It may also bring `bloodVideo.onFailedLoad(explain)`. The bundle calls it before any module of the project runs. If the project then throws while it loads, the host can call `explain(error)` and gets `{ diagnostics, explained }`: everything noted so far, each once, and whether the error is one of them. If it is, it is the last one, and names the npm package or the project as the one that caused it. The text of the error stays as it was. If `explained` is `false`, the project threw something else, and the host has to report that too. No frame can come from such a bundle.

<a id="input-props"></a>**`bloodVideo.inputProps` gives the props of the render before the bundle loads**, so that `getInputProps()` also works at the top of a module, as in Remotion.

- It is the JSON text of an object: what the user passed to the render, without any `defaultProps`. If the user passed nothing, it is `"{}"`. Anything else is a TypeError when the bundle loads.
- It must be there before the bundle runs. The bundle reads it once and removes it with the global.
- It holds as long as this bundle runs, because a module may keep what it has read. Every request must bring the same props, in the same order of names. With others, `start()` throws, and `compositions()` and `evaluate()` reject. The bundle could then go on with the right props, but a host may end the context after any such error, as `pkg/js` does. For other props, run the bundle in a new context.
- The bundle writes the text anew before it keeps or compares it. So `-0` becomes `0`, and a number that is too large for JavaScript, such as `1e999`, becomes `null`. The `props` of a frame request go to the component as they were sent.
- Without it, everything works as before, only that `getInputProps()` at the top of a module is BV3003.

**Any other host** uses the global `bloodVideo`:

1. Run the bundle in a context of its own, then the engine's promise jobs. While `fireLoadTimer()` returns true, run the jobs again. Fonts that the project asked for while loading come with the first request.
2. Call `start({ kind: "list", props })` or `start({ kind: "frame", composition, props, frame })`. `props` is the JSON text of an object, and anything else is a TypeError. Only a list may leave it out. Every field is read once.
3. Run the promise jobs until there are none, then call `poll()`.
4. If its `status` is `waiting`, load each file in `fonts`, call `settleFont(id, null)` or `settleFont(id, message)`, and go back to step 3. `on` names what the frame waits for. `poll()` may be called again only after at least one of the listed fonts has an answer. One at a time is fine. Calling it on a timer while a file is still being read is a mistake: with no new answer, the request fails with BV4002. A font keeps its `id`, so a later request for it can be answered without reading the file again.
5. Otherwise `status` is `compositions`, `frame` or `failed`, each with `diagnostics`. A frame has `bytes`, one [SceneOps](../../docs/contracts/scene-ops.md) message with the changes since the last frame that had bytes.

The same composition and props stay mounted from frame to frame, in any order. Other props start again. Messages go on from the last one in both cases, so the receiver keeps one tree for the life of the bundle. After BV9001 the bundle has to be loaded again.

## Speed

`node packages/api/test/measure.ts` measures the bundled title card and a scene of 500 elements that all move in every frame. It ran on an Intel Core i7-10700K with Node 26.15.1, in V8 without Node's globals, 9 runs each after one to warm up:

| | Title card, 150 frames | 500 moving elements, 300 frames |
| --- | --- | --- |
| First frame, median | 1.8 ms | 10.4 ms |
| Later frames, median | 0.34 ms | 3.0 ms |
| Later frames, 95th percentile | 0.54 ms | 3.5 ms |
| Later frames, slowest | 3.6 ms | 15 ms |
| First message | 1,781 bytes | 187,071 bytes |
| Later messages, median and largest | 5,468 and 5,547 bytes | 85,986 and 86,627 bytes |

The title card loads its fonts in a component, so each of its frames starts from a fresh tree and sends the whole tree.

This is JavaScript time only, with fonts answered at once. It says nothing about other engines or about drawing.

V8 hides costs that a plain interpreter has. `node packages/api/test/measure-quickjs.ts` measures 100 frames of the same two projects in the WebAssembly build of QuickJS, in order and shuffled, and prints a hash of all messages. A change that is only meant to save time must keep the hashes. On the same computer:

| | Title card | 500 moving elements |
| --- | --- | --- |
| First frame | 6.3 ms | 67 ms |
| Later frames in order, median and 95th percentile | 2.7 and 3.5 ms | 36 and 39 ms |
| Later frames shuffled, median and 95th percentile | 2.4 and 3.2 ms | 36 and 38 ms |

About 11 ms of each frame with 500 elements go into writing the bytes of its message.
