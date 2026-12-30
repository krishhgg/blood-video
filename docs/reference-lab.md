# Reference lab

The test projects under `fixtures/`, and the reference data that the renderer is measured against.

## Fixtures

| Path | What it is |
| --- | --- |
| `fixtures/fonts/` | Poppins and PT Serif, Regular and Bold, with licences and `SHA256SUMS` |
| `fixtures/title-card/` | A documentary title card. Composition `TitleCard`, 1920x1080, 30 fps, 150 frames |
| `fixtures/harbour-notes/` | Wrapped text, an image, a shadow, opacity, movement and a late `Sequence`, in three sizes and rates. `Wide`, `Tall` and `Small` leave out what is listed as a [known difference](drawing.md#known-differences) of more than 2 of 255. `WideRich`, `TallRich` and `SmallRich` have round corners, a gradient, scales and turns too. 60 frames each |
| `fixtures/layout/*.html` | 69 small pages with inline styles, for layout, text and drawing |
| `fixtures/layout/reference/linux-x64/` | What the pinned browser measured and drew for each page, on Linux |
| `fixtures/title-card/crops.json` | Boxes around the text blocks and the picture, for the compare tool |
| `fixtures/title-card/reference/linux-x64/` | Hashes of the Remotion output on Linux, and the observed values |
| `fixtures/motion/` | Four boxes from the package `motion` that move by the frame. Composition `MotionBoxes`, 640x360, 30 fps, 60 frames |
| `fixtures/motion/reference/linux-x64/` | Hashes of frames 0, 1, 30 and 59 on Linux, and the observed values |
| `fixtures/api-values/` | A test project that calls the public functions and reports what they return |
| `fixtures/modes/` | Small projects that show in which mode, strict or loose, a bundler runs each file. See its [README](../fixtures/modes/README.md) |
| `fixtures/refusals/audio-and-blur/` | `Audio` and `filter: blur(4px)`, both present at frame 0 |
| `fixtures/refusals/late-audio/` | `Audio` that mounts at frame 30 and not before |

Each refusal project has an `expected.json` with the feature, its first frame, and the file and line that a pre-render check should report.

The river picture, the lantern (`fixtures/layout/lantern.png`, with a copy in `harbour-notes`) and the chime are original. `fixtures/scripts/make-media.mjs` computes them. The committed files are the reference, because compressed bytes can differ between Node versions.

You need Node 22.18 or newer. From the repository root:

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

## Layout references

Each page has one `#root` element with a fixed size. `fonts.css` only makes the page work when you open it in a browser. The capture fails if any text was not drawn with the font file that its style asks for. That includes bold faked from the Regular file. It also fails if an image cannot be decoded.

```sh
npm --prefix tools/reference ci
(cd tools/reference && npx playwright install --with-deps --only-shell chromium)
node tools/reference/verify-layout.mjs --against fixtures/layout/reference/linux-x64
```

`verify-layout.mjs` captures every page twice and fails unless the two runs have the same bytes. `--against` also checks the committed files against their `SHA256SUMS`, and compares the capture with them. `--with-deps` installs Linux system packages. Leave it out on macOS.

All capture and verify scripts put their files into a new folder in `out/`, and print its name at the end. `--out DIR` sets another one, which must be new or empty. No script deletes what is in it. While a script runs, a file `.in-use` marks its folder, so that two at the same time cannot share one. If you stop a script with Ctrl+C, that file can stay.

The tests in `capture-layout.test.mjs`, `fonts.test.mjs`, `settle.test.mjs` and `text-pages.test.mjs` start Chrome, and each says so in its first line.

To replace the references after you change a page, take the `layout-linux-x64` artifact from the Reference workflow. Do not commit a macOS capture. The browser draws text differently there, and some glyph positions differ by 1/64 px.

### Painting order

`order-layers.html`, `order-flex.html`, `order-clips.html` and `order-opacity.html` have boxes that lie on top of each other, so that a wrong order shows as a wrong colour. They cover `z-index`, flex items, absolute boxes in boxes with `overflow: hidden`, and boxes with a transform or an opacity, which hold their own layers together.

`fractions.html` has boxes and text that start between two pixels. The browser moves the edges of boxes to whole pixels, and treats a box that is only moved differently from one that is scaled or turned.

### Translucent images

`image-translucent.html` draws `lantern.png` upright on a dark box, scaled by 1.3, turned by 4 degrees, three times on top of itself, and shrunk to 0.7 and 0.3 of its size on coloured boxes. The picture has flat areas with an alpha of 0, 26, 128, 217 and 255, hard edges, and a glow that ends softly. Its clear pixels are green. A filter that does not multiply colours by alpha shows them as a green fringe.

### Thin boxes and their shadows

`thin-boxes.html` has backgrounds, gradients, borders and shadows on boxes from 0.05 to 0.7 px, at four places between two pixels, upright and lying. Below that are shadows of boxes without a size, and several shadows of one box in different colours. Our picture must have the same bytes, because SSIM does not notice a missing line of one pixel.

### Thin boxes that hide their overflow

`thin-clips.html` has 544 boxes from 0.1 to 0.45 px with `overflow: hidden`, at eight places between two pixels, upright and lying. In them are fills, gradients, borders, shadows, images, text and inline backgrounds, also with round corners, in a second clip, moved, scaled and translucent. The last row has boxes that end exactly at a clip between two pixels. A pixel may be 20 of 255 off, because the corners of round clips are up to 18 off.

### Edges of backgrounds

`decorations.html` has 18 kinds of boxes, one in each row: colours, gradients, borders and images in all mixes. Each is there with square and with round corners, with a clear shadow, moved by parts of a pixel, scaled and translucent. In the half with square corners a pixel may be 6 of 255 off. `covered.html` has 32 boxes with something in them that hides the background or does not, in 18 kinds. A pixel may be 4 of 255 off, and 40 in the column with round corners inside, because of their edge under a scale.

### Edges between a box and its shadow

`shadow-edges.html` has 50 boxes with a shadow, half of them with a blur: at whole pixels, moved by parts of a pixel, scaled and turned. Their backgrounds are opaque, translucent, almost opaque (an alpha of 0.998), clear and a gradient. Under an opaque colour the browser lets the shadow go on for 1 px. Without that, pixels at the edge are up to 147 of 255 off, but a comparison of whole pages does not notice. So a pixel may be 2 of 255 off, and 10 in the row of turned boxes.

### Shadows that are stretched

`stretched-shadows.html` has 48 boxes with a blurred shadow, scaled by different factors, half of them on whole pixels. In the upper half one factor is at most 4 times the other, and in the lower half it is more, so painting the page must give the warning BV5013. The browser ends a shadow with a hard edge if the element is only scaled. We do too, and differ by up to 16 of 255 in a few pixels, and by 29 without that edge.

### Text in a box that hides its overflow

`own-clips.html` has 13 boxes with `overflow: hidden` that hold text themselves, without an element around it: with coloured parts, borders, shadows and round corners, turned, scaled, translucent, between two pixels, and with a block or an absolute box next to the text. Below are three images with `overflow: hidden`. A pixel may be 60 of 255 off, because of the edges of letters. Text that is not cut off differs by far more.

### Scaled boxes that are cut off

`scaled-clips.html` has 200 boxes with a border and four transforms, under five kinds of `overflow: hidden`, on whole pixels and between them. No pixel may differ by more than 1 of 255. It was 62 when each layer of a scaled box was cut on its own.

`border-widths.html` and `border-widths-2.html` have 60 boxes each with a border of one colour, whose sides have several widths or are missing. They are scaled, moved by a part of a pixel, or turned. No pixel may differ by more than 2 steps, and by 15 in the two columns with turned ones.

`pure-scales.html` has 16 transforms in columns: seven that only scale and a half turn, then no transform, two that do nothing, two that also move, a quarter turn, a small turn and a skew. In the rows are a border over a background, a box in a box, the same with an opacity, and a shadow, all cut between two pixels. The browser puts the first eight together before it cuts them, and not the others. The last two columns are up to 43 of 255 off at their edges, all others at most 1.

`one-way-scales.html` and `one-way-scales-2.html` have 60 boxes each at places between two pixels, most of them scaled or mirrored in one direction only: alone, with `overflow: hidden`, with a box in them, and with one that has a transform of its own. No pixel may differ by more than 2 steps. Without its rule, a row or a column is missing or too much.

`one-way-borders.html` has 60 such boxes with a border, a few scaled in both directions. Every side is at least one pixel wide after the scale. The same limit applies.

`near-one-scales.html` has 60 boxes under scales next to 1 in one direction. Chromium takes a scale as 1 if it is 1 after rounding to 32 bits, so 1.00000001 counts as 1 and 1.000005 does not. **Between 0.999999 and 1.000005 Chromium has two answers.** The first time that it paints a box, only 1 in 32 bits counts as 1. In a second picture after the window has got another size, 0.9999995 to 1.000002 count too, and an edge between two pixels can move by one pixel. This was measured on arm64. On x86-64 the second picture also differs from the first, but the limits were not recorded. We always do what it does the first time. The page has only scales with one answer.

### Images in groups with an opacity

`image-opacity.html` has six images that are alone in such a group: moved by a fraction of a pixel, scaled, turned, with a size that is not a whole number, cropped, and under a round clip. In two more groups the image is next to a second drawing.

### Pictures in several sizes

The browser keeps the small copies that it makes of a picture. A small picture was seen to come out differently when another size of the same one had been drawn first. The browser draws on several threads, so on a page with many sizes the first one changed from run to run: `river.png` at 11x9 px differed by up to 7 of 255. A new paint does not help, because the copies stay. So the capture hides the page until everything is loaded, draws each picture once on its own in the order of the page, and only then paints the whole page.

### Backgrounds under images

The browser does not paint a background that an opaque image covers completely. Under rounded corners this shows: the edge pixels blend the image with the page, without the box's own colour. The third box in `image-fixed.html` tests it. The browser can only do this when the image has loaded before the paint, so the capture paints the page from scratch at the end.

### Other machines

**Linux x64 is the reference.** `--against` needs every byte to match, so on arm64 it reports the pictures below.

The 48 pages that were there first were captured on Linux arm64:

- **Layout JSON must match exactly on Linux x64 and arm64.** All 48 JSON files did.
- 45 of the 48 pictures were identical. Three differed:

| Picture | Where | Pixels | Largest difference | SSIM | Worst window |
| --- | --- | --- | --- | --- | --- |
| `transform-text.png` | text under `scale(2)` | 766 | 1 | 0.9999998 | 0.99996 |
| `image-scaled.png` | the rotated and scaled image | 11,797 | 9 | 0.9998 | 0.9952 |
| `image-translucent.png` | all translucent images | 16,770 | 15 | 0.9998 | 0.9919 |

In `image-translucent.png` the upright image and the three scaled ones differ by 1 step, the three layers by up to 3, and the turned one by up to 15.

The title card frames 31 to 148 also differ on arm64, because they show a rotated and scaled image. Frames 0 to 30, frame 149 and all observed values were identical. That render was made before the frames had grey text edges.

The image and blend captures are from Linux x86-64, where two Intel and six AMD runners (Xeon 6975P-C, EPYC 7763, 9V74 and 9V45, with and without AVX-512, all with AVX2 and FMA) gave the same bytes; Linux arm64 gives other pixels for turned, skewed and translucent images.

### What the JSON holds

All numbers are CSS pixels from the top left of `#root`. The browser reports layout in steps of 1/64 px.

- `path`: the child indexes from `#root`, counting elements only and including `<br>`.
- `box`: the border box before transforms. `padding` and `border` are top, right, bottom, left.
- `transform`, `transformOrigin`, `paintedBounds`: present when a transform changes the element. `paintedBounds` is the upright rectangle around the transformed box.
- `fragments`: one rectangle per line for an inline element.
- `text[].lines[]`: the pieces of one text node, one entry per line. `y` and `height` cover the font's ascent and descent, not the CSS line height. The browser does not expose the line box itself.
- `baseline`: computed as `y` plus the ascent that the browser reports for the font. It is not measured directly.
- `glyphs[]`: one entry per character, from the browser's text range rectangles. Left edges round down and right edges round up to 1/64 px, so neighbours can overlap by one step. Spaces that collapse, or that end a wrapped line, have no entry. `text` holds the characters of the source, so a line break in the source stays `\n`, although it is drawn as a space.

### Browser and text settings

`environment.json` has the browser version, our flags, the full command line, the OS and the Node version. The captured version is Chrome Headless Shell 161.0.8219.4 from Playwright 1.66.1, at scale factor 1.

No flag sets text contrast or gamma, so the browser's defaults apply. The capture records their effect. It draws the same words white on black and black on white, and lists the strength of matching pixels. On Linux, a pixel with strength 128 of 255 in white on black has 110 or 111 in black on white. So text is not blended by plain coverage, and dark text comes out lighter. `--disable-lcd-text` keeps edges grey, and the capture confirms that no pixel is coloured.

## Comparing pictures

```sh
node tools/reference/compare.mjs REFERENCE CANDIDATE \
  --box title=130,250,920,280 --min-ssim 0.99 --min-worst-window 0.9 --max-difference 40 --diff out/diff.png --json out/result.json
```

`REFERENCE` and `CANDIDATE` are two PNG files, or two folders of frames with the same names. The limits above only show the syntax. They are not our pass line.

- SSIM uses an 11x11 Gaussian window, sigma 1.5, on each channel. The result is the lowest channel. `worst window` is the lowest single window.
- The largest channel difference and the share of changed pixels cover the whole picture, including the 5 px edge where SSIM is weakest.
- **Give a box for every piece of text.** In the tests, an empty page with the right background colour scores above 0.9 on the whole frame and below 0.3 in the text box.
- **Or limit the worst window** with `--min-worst-window`. In review, a page with one word missing scored 0.994 on the whole frame and 0.004 in its worst window.
- A misspelled, empty or out-of-range limit is an error, in the command and in `compare()` in `lib/compare.mjs`.
- A missing or extra frame, another size, or a flat candidate always fails.
- Exit codes: 0 passed, 1 failed, 2 could not compare, 3 no limit given.

The SSIM values agree with scikit-image (`gaussian_weights=True, sigma=1.5, use_sample_covariance=False`) to 12 decimal places on four of the layout pages.

## Judging whole projects

`judge.mjs` compares our renders of whole projects with Remotion's frames and gives every project one verdict. **For now this is a tool for our own projects in `fixtures/`.** Projects in other places are not supported.

```sh
node tools/reference/judge.mjs LIST.json [--jobs N] [--json FILE] [--diff DIR]
```

The head of the file shows what `LIST.json` holds: both browser versions, and for each project its size, the folder of its reference, and our renders with 1, 4 and 8 workers. The reference comes from:

```sh
node tools/reference/capture-project.mjs --project harbour-notes --composition Small
```

It renders the composition three times with the pinned Remotion:

1. As it is.
2. With a reporter that logs the browser's rectangle of every character. These are the frames that it writes.
3. With all text transparent. Every pixel that differs from the second render is text, and has to be in the box of a line. The reporter checks here that every text really is transparent.

`text.json` holds the hash of each frame in the first two renders, its lines of text, how many pixels the text changes (`ink`), how many of them are in no box (`loose`), how many elements still show text in the third render (`uncleared`), and the places where text could show and does not (`plain`). The project needs a `Root` in `src/Root.tsx` that returns its compositions directly.

**References for a verdict come from Linux x64 only**, because browsers draw text differently on other systems. The judge reads the system from the `environment.json` of the reference. For another one, or without that file, the project is "not compared".

| Verdict | Meaning |
| --- | --- |
| passed | Every frame is inside all three lines, and the pixels are the same with 1, 4 and 8 workers |
| stopped | Our renderer refused the project with a named error and left no frames. This is an honest refusal, not a pass |
| failed | A frame is missing, has another size or is outside a line, the workers disagree, or the render crashed |
| not compared | Something that a verdict needs is missing or cannot be trusted, such as a reference frame, the places of the text or a flat area. It says nothing about our renderer |

- The lines: SSIM of at least 0.985 for the whole frame and 0.95 for each text box, and at most 2 of 255 of difference in flat areas. No option changes them. A flat pixel has one colour in the 5 by 5 pixels around it in the reference. What ours looks like there does not matter for that. SSIM hardly notices the outermost pixels of a picture. So a text box less than 5 px from the edge must hold its line a second time, with the outermost pixels repeated outwards.
- The places of the text are only read from the folder of the reference. In every frame the boxes must hold all visible characters and all pixels that the text changes, no box may be empty or much larger than its characters, and the hashes must be those of the frames. Otherwise the project is "not compared". The same goes if the two renders of the reference differ in a frame.
- **A character counts unless it is certainly invisible**, such as with an opacity of 0. A letter of which only a part is in the picture counts too. A line that the edge cuts, or that is almost clear, has no text box if its place has one single colour, with and without the text. That place is then in `plain`: there every pixel of ours must be within 2 of 255 of the reference, up to the edge of the picture. The same goes for the place at the edge beside text that stands outside of the picture, at most its own height away. Such a place is at least 2 px wide and high. If it has one single colour, all of it counts, also if it is shorter than 5 px. If it has several, only the parts count that have one colour for at least 5 px in a row, without the 2 px next to anything else. So a part can be less than 2 px long.
- **If any text stays visible in the third render, the project is "not compared"**, for example because its own style has `!important`. A line that changes no pixel there keeps its text box, such as text that only cuts out a gradient (`background-clip: text`). If such text also has a filter, a reflection or a line under it, the project is "not compared".
- Text turned so far that its box is much higher than a line, `::before` and `::after` with text, lists with numbers or dots, form fields, embedded pages (`<iframe>`), custom elements, an accent without a letter, any shadow root, text in the `defs`, clip or mask of an SVG, and text shadows that reach far out of their line make a project "not compared" too. **Text in a canvas or an image is not seen as text**, and only the other two lines hold for it.
- The three renders need folders and reports of their own, outside of the reference, also after links are followed. **A copy of the reference in place of our frames, or a forged `text.json`, cannot be noticed.** The judge finds mistakes, not forgery. So whoever starts it must make all of these folders new, and never take one from outside.
- The last line counts all four verdicts, over all projects in the list. Warnings of a project are printed beside it, also if it passed.
- What our drawing cannot match yet is under [known differences](drawing.md#known-differences). The judge makes no exception for it, so a project that uses it can fail.
- It does not check the video file or the sound, and says so in every result.
- Exit codes, the first that holds: 1 if a project failed, 2 if one was not compared or the call was wrong, 4 if one stopped, 0 if all passed. So a failed project always gives 1.

## Remotion references

`capture-remotion.mjs` runs the pinned Remotion 4.0.550 through its documented API. It writes the 150 title card frames as lossless PNG, an MP4 with the default H.264 settings, and the observed values.

```sh
npm --prefix fixtures ci
npm --prefix tools/reference ci
(cd tools/reference && npx playwright install-deps chromium)   # Linux system packages
node tools/reference/verify-remotion.mjs --against fixtures/title-card/reference/linux-x64
```

This captures everything twice, fails unless both runs have the same bytes, and compares the hashes with the committed list. Use `--part frames`, `--part video` or `--part values` for one part. The frames are then in `run-1/frames/` of the folder that the script prints. Git holds only the hashes and the values, because the frames are large. The Remotion reference workflow uploads the output as artifacts when a check fails, or when you start it by hand.

To judge a render of ours, use [the judge](#judging-whole-projects). `compare.mjs` pairs frames by the names of their files, and ours have other names (`000000.png`) than these (`frame-000.png`).

**This is not quite a default Remotion render.** We start its browser with `--disable-lcd-text`, through the documented `chromiumOptions.flags`. By default, Remotion on Linux draws some text with LCD edges: red, green and blue cover different shares of an edge pixel, so the edge is coloured. That suits one kind of screen and not a video, and it depends on the layer, so the headline was grey while the summary was not. Our renderer draws grey edges, and could never match coloured ones. We compared all 150 frames with and without the flag on Linux x64. The coloured edges are gone. Rounding also moved, by 1 step of 255 in the opening title and by at most 2 in the picture while it fades in. Nothing else outside the text changed. `environment.json` lists it under `changedFromRemotionDefaults`, and the capture fails if text in the frames has coloured edges.

**The two reference browsers differ.** Remotion 4.0.550 downloads its own Chrome Headless Shell, version 158.0.8127.2. The layout references use 161.0.8219.4 from Playwright 1.66.1. Each `environment.json` has its version and flags. Compare the title card with the Remotion frames only.

Remotion sets `--video-threads` anew for each launch, and the value can change between two runs on one machine. `environment.json` names that flag without its value, so that two runs can have the same bytes. Every other flag is recorded as it was.

### Observed values

`fixtures/title-card/reference/linux-x64/values/` has `page.json` and one file each for `Easing`, `interpolate`, `spring` (with `measureSpring`) and `Sequence`. In those four, a case has the call, its options, the inputs and the outputs at full precision. JSON has no `NaN`, infinities or negative zero, so these are strings. A call that threw has `{ "error": message }`.

In `sequence.json` each case has 60 entries, one per composition frame. `null` means that the child was not mounted.

`page.json` shows how the page of a render differs from an empty HTML page in the same browser. For 15 kinds of elements it compares all 480 computed properties and lists those that differ:

- `box-sizing` is `border-box` for every element. In an empty page only `button` and `table` have that. So a box with `width: 200px`, a padding and a border is 200 px wide, and not wider.
- The language of the page is `en`.
- The body has no margin. An HTML page has 8 px.

Nothing else differs, apart from sizes that follow from `box-sizing`. Our layout needs the same defaults. To record it again:

```sh
node tools/reference/verify-remotion.mjs --part values --against fixtures/title-card/reference/linux-x64
```

The other values are the same on macOS x64 and Linux x64. The browser computes them, so another JavaScript engine can still differ in the last digit of functions such as `Math.sin` and `Math.exp`.

### Boxes of motion

`fixtures/motion/` has four boxes from `motion` 15.0.3, each with another way to move by the frame: `x` and the like in `style` (two boxes), `animate` with `initial={false}`, and `initial` alone. Capture them with:

```sh
node tools/reference/verify-motion.mjs --against fixtures/motion/reference/linux-x64
```

It has the same browser and settings as the title card. Git holds the hashes of frames 0, 1, 30 and 59, and `values/motion.json` has the style that motion wrote for each box, with the computed transform. The pictures are then in `run-1/frames/` of the folder that the script prints.

**The capture fails if the picture depends on the order of the frames.** It renders all 60 frames in order, then again in one page that goes through them in a shuffled order, and each of the four alone. All must have the same bytes. On macOS x64 the four pictures and the values were the same as on Linux x64.

The last two boxes have the frame as their `key`, so each frame has a new box. Without the keys the capture fails on frame 30, because motion goes to a new `animate` value by real time and reads `initial` only once.

## Time that follows the video

Some projects ask for the time or for random numbers, or use CSS animations and timers. Remotion draws those by the real clock, so two of its renders differ and neither can be a reference. `capture-clock.mjs` draws such a project in plain Chrome, with a clock that follows the frames as in our renderer:

```sh
npm ci
npm --prefix tools/reference ci
node tools/reference/capture-clock.mjs --entry src/index.ts --composition Name --public public --frames 0,20,45
```

**What the pictures show, and what not.** The page uses our own `packages/api` in place of Remotion, and our own rules for time. So a picture can show that our renderer draws the page and keeps its state as Chrome and React DOM do. It says nothing about `interpolate()`, `spring()` or `Sequence`, which have [recordings](#observed-values) of their own, and nothing about whether the rules for time are the right ones. The script says so each time. The pictures are not for `judge.mjs`, which needs the places of the text.

It works on Linux only. The first picture that counts is one from Linux x64, as [everywhere here](#other-machines).

The rules:

- Frame n is at n × 1000 / fps milliseconds. `Date` starts at 1 January 2026, 00:00 UTC, and the time zone is UTC. All frames from 0 on are made in order in one page, also those that are not kept.
- Between two frames, timers run at their own times and there are `max(1, round(60 / fps))` animation frames. Timers come before an animation frame of the same time. A timer that is nested more than 5 deep waits at least 4 ms, as the HTML standard says.
- A component sees the time of its frame. A timer sees its own time, and so do its promise jobs.
- While `delayRender()` holds a frame, the time of the video stands still and timers run early, up to 30 seconds ahead. Those that started meanwhile are moved back at the end.
- `Math.random()` and `crypto` give the same series in every page.
- Loading fonts and pictures takes no time of the video.
- When React adds elements, their styles are computed once as soon as that commit is over, with everything React does at once: `useLayoutEffect()` and the states it sets. A `useEffect()` normally runs after that, so a fade that it starts always plays, and `useLayoutEffect()` starts none. This is our choice: in a browser it is a race. React's documentation says that the browser [generally paints before an Effect runs](https://react.dev/reference/react/useEffect#caveats). In Chrome 161 on Linux arm64, by its own clock, a fade from `useEffect()` played in 69 of 80 pages after `root.render()` and in 46 of 80 after `flushSync()`, and never one from `useLayoutEffect()`.
- **CSS animations, transitions and observers are Chrome's own.** The browser draws only when the script asks, at the time that it gives (`HeadlessExperimental.beginFrame` in the DevTools protocol). An animation starts at the first frame that shows it. Only `<animate>` and its like in an SVG did not move that way, so the script sets the time of each such drawing, counted from the frame that first has it. Moving picture files, such as a GIF, have not been checked. The browser counts time in steps of 0.005 ms, so each frame is put on the nearest step. The picture is one step later than the start of an animation in the same frame, so that an animation is over in the frame of its end. One case is left: a transition that turns around halfway gets a shorter duration, which need not be a whole number of steps. If it ends exactly at a frame, it can end one frame late.

Every picture is taken until two in a row are the same. Each one is 0.001 ms later than the one before, because the browser does not paint the same time twice. So without an animation the first two must be the same. While one runs, up to 16 of 255 are allowed between them, and there are five tries. An edge that has just begun to move can therefore already show one pixel more, if it moves fast. The capture stops if the browser does not answer for a minute, at an error in the page, a file that is missing, or a feature that `packages/api` does not support. A page has no `Worker`, as in our renderer, because it would run by the real clock. The script does not follow a `<video>` that plays, `requestIdleCallback()`, `Temporal.Now`, `AudioContext` and `scheduler`. If a project uses one, the script says so, because another run can then give other pictures. `asked.json` lists everything that the project asked for.

React and our API load before the project gets the clock, so they use up no random number and no timer of it.

**For a page that `capture-layout.mjs` can draw, its picture stays the reference.** A test compares both ways on the layout pages. `covered.html` is left out of it, because there they differ, by up to 23 of 255 on Linux arm64. That page shows one picture in many sizes, and what the browser makes of the small ones depends on the order in which it draws them. `capture-layout.mjs` draws each one on its own first, so its result does not depend on chance. `capture-clock.mjs` cannot do that in the middle of a video. If a frame shows a picture in several sizes, the script names the picture, and its pixels are not certain. A picture is always decoded before its box is painted, for the reason under [Backgrounds under images](#backgrounds-under-images).

`lib/page-clock.mjs` is a second implementation of the rules, beside the one of the renderer. It was not written blind: its author had read the other one. So the evidence is what Chrome does with the page, and not that the two agree.

## Baseline

```sh
node tools/reference/baseline.mjs --runs 5 --out out/baseline.json
```

Each run is a new process that bundles, opens one browser, renders, encodes and exits. The browser has Remotion's own flags, without our `--disable-lcd-text`. The script reports the median and range of the total time and of the time to the first frame, and the peak memory of the whole process tree. By default it tries concurrency 1, 2, 4 and so on up to the core count, and Remotion's documented default: half of the CPU threads, at most 8. `--concurrency 1,2` sets the values.

- The order rotates between rounds. One warm-up run is not counted.
- Before each run it records CPU use over one second, the load average and free memory. Do not trust a run that started on a busy machine.
- If the range of another concurrency overlaps with the best one, the script says that there is no clear winner.
- On Linux it samples memory every 100 ms and reports PSS, which divides shared pages between processes. On macOS it samples every 250 ms and reports RSS, which counts shared pages once per process and so reads too high. A peak shorter than the interval can be missed.
- The first frame time comes from the progress callback, so it can be a little late.
- `--frames` shortens the render to test the script. The result is then marked `"complete": false`.

There is no baseline in this repository yet. It needs a quiet machine.

## Clean room

Remotion runs here as an installed program. Record its output, its version and the command. Do not open its package files, and do not paste its stack traces into this repository. See [CONTRIBUTING.md](../CONTRIBUTING.md).
