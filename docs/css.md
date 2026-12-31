# Supported CSS

`pkg/scene` reads inline styles and the style sheets of a project. [style-sheets.md](style-sheets.md) says which rules apply, and has the codes from BV2008 on. Anything that is not on this page is reported, never left out in silence:

- **BV2001:** the property is not supported.
- **BV2002:** the property is, but not with this value. Values that a browser would ignore are reported too.
- **BV2003:** an element has a class, and the frame has a style sheet that is not read.
- **BV2004:** a warning, once for a whole video. It has classes, but nothing that could have a rule for them, so BV2003 is not reported.
- **BV2014:** a warning, once for a whole video. A package can make style sheets while it runs, and their rules are not seen. It names the first classes that no style sheet of the project has a rule for. It takes the place of BV2004.
- **BV2006, BV2007:** an animation of a style sheet that cannot be computed, or a transition that would run, see [Transitions and animations](#transitions-and-animations).

`Sheets.read` takes the style sheets and the size of the composition, for `@media`. There are two cases with style sheets that are not known:

- The script has something with which a package in it can make or change style sheets. Some packages leave their rules out without an error when they find no browser.
  - **Found:** the names of the [CSS Object Model](https://www.w3.org/TR/cssom-1/) that lead to a rule, such as `styleSheets`, `.sheet`, `insertRule`, `addRule`, `cssRules`, `replaceSync` and `adoptedStyleSheets`. HTML in a text: `<style`, `<link`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` and the like. A search such as `querySelector("style")`. And each `createElement` that is not of React, also with a tag from a variable, as in `createElement(tag)`, and code that hands the function on. Only `createElement("div")` and the like do not count, with another tag than `style` and `link` written out in the call. A name counts as React only if the bundler gave it to React and nothing else in the script has it or sets it.
  - **Does not count:** `replace`, `rules`, `CSSStyleSheet` and `cssText`. The first three do nothing to a page without one of the names above, and a `cssText` without them is that of an element.
  - **Not found:** names and tags that are put together from pieces, and a `<style>` of the page that is found without its name, as in `document.head.firstChild` or `querySelector(name)`. A text that has all of the bundler's code around React, in a script without React, would give its name to something else.
- The frame has a `<link>`. A `<style>` is read, see [style-sheets.md](style-sheets.md).

These have no effect, so they are allowed:

- Custom properties such as `--accent` that no `var()` uses.
- Values that every element has anyway, such as `filter: none` or `visibility: visible`. `WITHOUT_EFFECT` in `declaration.blood` lists them.
- Properties that never change a picture, such as `cursor`, `user-select` or `scroll-behavior`, or that need a `display` that is reported, such as `grid-column`. `UNSEEN` lists them.

- `vertical-align` on an element that is not in a line of text: a block, a flex item or an absolute one. Reset sheets set it on every picture, together with `display: block`. In a line it is reported.

`check_unseen.mjs` compares pictures with and without each of the last three.

Reading a value does not mean that it can be laid out or drawn. Layout and drawing report their own limits.

## Values

| Kind | Supported |
|---|---|
| Lengths | `px`, `em`, `rem`, `%` and `0`, up to 10,000,000 px. `rem` is 16 px, or the `font-size` that a style sheet gives `html`. |
| Lengths of the view | `vw`, `vh`, `vmin`, `vmax`, `vi`, `vb`, and the same with `s`, `l` or `d` before them. The view is the size of the composition. A scale does not change it. |
| Lengths of a container | `cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax`. See [Containers](#containers). |
| Sums | `calc()`, `min()`, `max()` and `clamp()` wherever a length or `%` is allowed, and with plain numbers for `z-index`, `opacity`, `line-height`, `flex-grow`, `flex-shrink`, `animation-iteration-count` and in `transform`. `calc()` alone also with angles and with times. |
| Angles | `deg`, `turn`, `rad`, `grad` and `0` |
| Colours | names, `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `color-mix()`, relative colours such as `oklch(from red l c h)`, `transparent`, `currentcolor`. See [Colours](#colours) |

`var()` works in every value, see [Custom properties](style-sheets.md#custom-properties). Not supported anywhere: `env()`, `attr()` and escapes. `!important` works in a style sheet. React drops it in an inline style. `hsl()` with a saturation or lightness above 100% is refused, because Chromium limits it in some forms and not in others. A few other `hsl()` colours differ from Chromium by 1 of 255 in a channel, where the exact value lies halfway between two.

Sums follow CSS Values and Units 4, section 10: `+` and `-` need a space on both sides, one factor of `*` and the right side of `/` must be a number, and sums can be inside each other, up to 32 levels. A result below 0 counts as 0 where no negative length is allowed. Where no `%` is allowed, as in `border` and `box-shadow`, a sum with one is wrong, also `max(0%, 12px)`. The last 1/64 px is as in Chromium, which rounds a `%` alone, a `%` with a length, and `line-height` each in its own way. `testdata/sums.txt` and `testdata/values.tsv` have the recordings.

These sums work in a browser, but are reported here: a division by 0 or by a length, a result that is infinite (except for a radius, as in `calc(infinity * 1px)`), `NaN`, `pi`, `e`, `none` in `clamp()`, other functions such as `round()`, a missing `)` at the end, and sums of other numbers, such as those in `flex`. So are sums where `min()`, `max()` or `clamp()` with a `%` meets a second `%`, except for plain ones such as `max(10%, 20%)`, or is multiplied by 0. A sum that gets too large on the way is reported too. Large numbers that cancel each other out are not reported, and the small ones beside them can lose digits.

**Words for another value.** Every property below takes these, alone, and so do the shorthands:

| Word | Meaning |
|---|---|
| `inherit` | The value of the parent. |
| `initial` | The value in the standard, for example `inline` for `display`, and `content-box` for `box-sizing`. |
| `unset` | `inherit` for the properties that children take over anyway (those of text and `color`), and `initial` for all others. |
| `revert` | What the browser has for the tag, see [Tags](#tags), for example `block` for `display` of a `<div>` and the margins of a `<p>`. Without such a value it is `unset`. It skips the page's `border-box`, so `box-sizing: revert` is `content-box`, except on a `<button>`. |
| `revert-layer`, `revert-rule` | The value without all style sheets, or the `style` attribute, whichever has the word. With `revert-rule` only without the same rule. |

One use of `inherit` is reported. A background, shadow or border that has the parent's text colour may be `currentcolor`, and would then change with the colour of the child. It is reported if the two text colours differ.

**Logical names.** Text goes from left to right and lines go down, so `inline-start` is always the left side and `block-start` the top. `direction: rtl`, `writing-mode` and the attribute `dir` with anything but `ltr` are reported. Where a logical and a physical name mean the same side, the later one counts.

**Small fonts.** If `font-size` is only a share, as in `0.2em` or `30%`, in the element and in all around it, Chromium draws letters that would be smaller than 6 px with 6 px. `em` still counts from the smaller size, but a number or a `%` for `line-height` counts from the 6 px. `testdata/small-lines.tsv` has the heights of such lines. Very small sizes count as 0 in Chromium too, and have no letters. Where that begins we have not measured: here it is up to a millionth of a pixel, a value of our own. A size in `px` or `rem`, or a `calc()` with a length, ends the rule. We assume that the page of a video gives no size of its own.

## Colours

New forms work wherever a colour is allowed. The formulas are those of [CSS Color 4](https://www.w3.org/TR/css-color-4/), in the text of 17 December 2026, and of [CSS Color 5](https://www.w3.org/TR/css-color-5/). Colours outside of sRGB are cut channel by channel, as Chromium does. A colour keeps its numbers until it is painted, so `currentcolor` inside of `color-mix()` is exact, also the fractions of `rgb(100.4 20.2 0)` and the hue of a grey in `hsl()`.

These are reported:

| What | Why |
|---|---|
| A colour outside of sRGB with an alpha, if a channel is more than 1 of 255 too bright. Example: `violet-500` of Tailwind at 95% | Chromium paints it brighter than the alpha allows. The display list cannot say this yet. Without the alpha, the colour works. |
| A grey from another space, mixed in or taken apart as `hsl` or `hwb` | The hue that Chromium finds there comes from rounding. The same holds for a saturation next to white or black. |
| A colour made in `lch`, `oklch`, `hsl`, `hwb` or `a98-rgb` from another space, if a small error can be seen in the result. Examples: a colour that is nearly grey mixed with a strong one, two hues that are almost opposite, `calc()` with `h` near 0 or 360, `color-mix(in a98-rgb, red, white)` | The numbers of Chromium are not exact, and in these spaces a small error can make a large difference. See below. |
| A grey of `a98-rgb` in `oklch` | From 0.7 on it has a hue in Chromium, which turns the mix. |
| A colour that is nearly a grey, as a part of a mix in `lch` or `oklch` or taken apart there: a chroma above 0.0015 and below 0.25 in `lch`, above 0.000004 and below 0.001 in `oklch` | Up to the lower limits [the sample code of CSS Color 4](https://www.w3.org/TR/css-color-4/#color-conversion-code) calls it a grey, which has no hue. The upper limits are our own. Between them we do not know what Chromium does. No colour with whole channels from 0 to 255 lies there. |
| `color-mix()` without `in` and a space, or with more or less than two colours, and `light-dark()`, `contrast-color()`, system colours | Not built. |
| `hsl()` and `hwb()` with a share above 100% | Chromium limits it in some forms and not in others. |
| `inherit` for a background, border or shadow with `currentcolor` inside of another colour, if the text colours differ | It would be another colour in the child. |

Where the standard leaves something open, or Chromium 161 does something else, we follow the recording. These cases are at the end of `testdata/colors.tsv`, recorded on Linux x86-64:

| What | Recorded | What it rules out |
|---|---|---|
| `rec2020` has the curve of ITU-R BT.2020-2, table 4 | eight greys. 0.02, 0.1 and 0.5 are painted as 14, 41 and 139 | the power of 2.4 in [The Predefined ITU-R BT.2020-2 Color Space](https://www.w3.org/TR/css-color-4/#predefined-rec2020): 0, 13 and 120 |
| `prophoto-rgb` is a power of 1.8 all the way | eight greys. 0.01, 0.015, 0.02 and 0.025 are painted as 1, 2, 3 and 4 | the straight piece near black in [The Predefined ProPhoto RGB Color Space](https://www.w3.org/TR/css-color-4/#predefined-prophoto-rgb): 2, 3, 4 and 5 |
| `rgb()` keeps its fractions inside of another colour and in `currentcolor` | `calc(r * 2.5)` of 100.4 is painted as 251, twice, and one mix | rounding to whole numbers first, which gives 250 |
| The lightness of a mix is cut to 100% before the division by alpha | two mixes that are half or nearly clear | cutting it at the end |
| A mix in `hsl` or `hwb` keeps its hue for the next mix, also if it is a grey or clear | three mixes of mixes, and a black with a hue as the text colour | going through sRGB, where the hue gets lost |
| An alpha that is missing on both sides stays missing if the percentages are less than 100% together | one mix of mixes | an alpha of 0 |

**Errors that can be seen.** For the spaces above we take the error that Chromium's own numbers can have, make the colour with both ends of it, and report it if one of the results differs from ours by more than 1 of 255. The size of the error is the largest one seen, not a proven bound. `record_hues.mjs` recorded what Chromium itself finds in `oklch`, `lch`, `srgb` and `a98-rgb` for 13,000 colours. All of it fits if X, Y and Z are off by up to 0.0001 of the largest of them, or 0.00025 for a colour from `a98-rgb`, with small amounts more for the curves. Checked afterwards with 9,800 other colours: all were within these limits. `hues.tsv` has 1,226 colours.

`record_colors.mjs` records the pixels that Chromium paints on white and on black, for random colours and for the cases in the table. `colors.tsv` has 1,500 random ones and 50 that were chosen. The rules were made with 13 other sets. After that, 80,000 new ones from Linux x86-64: 76,438 are within 1 of 255, none differs by more, and 3,562 are reported. Of these, 3,028 are too bright for their alpha, 364 are greys, and 170 are reported because of the errors. Ours would have been right for 158 of the 170 and wrong for 12.

## Gradients

`linear-gradient()`, `radial-gradient()`, `repeating-linear-gradient()` and `repeating-radial-gradient()`, with `in srgb` and `in oklab`. [CSS Images 4, section 3](https://www.w3.org/TR/css-images-4/#gradients) says what the directions, shapes, sizes and places mean, and [the display list](contracts/display-list.md#gradients) has how the colours are mixed and what was measured there.

**The space of the mix.** Without a named space, one colour in a new form is enough for the whole gradient to be mixed in Oklab, also one that `currentcolor` stands for. [Color Space for Interpolation](https://www.w3.org/TR/css-color-4/#interpolation-space) does not count `currentcolor` as a new form, but Chromium 161 gives the pixels of the colour that it stands for. `gradient-colors.tsv` has them for eight colours.

**What a browser takes.** `gradient-words.tsv` has 335 random gradients, with directions, sizes, places and spaces that are right and wrong, and whether Chromium 161 takes them. We take the same ones. One of its answers is not in the text of the standard: a size of a radial gradient cannot be a sum of a length and a `%`, as in `calc(10px + 5%) 20px`. A place can.

These are reported:

| What | Why |
|---|---|
| `conic-gradient()` and `repeating-conic-gradient()` | Not built. |
| Another space, such as `in oklch` or `in srgb-linear`, and the words for a hue, such as `longer hue` | Not built. |
| A place alone between two colours, as in `red, 25%, blue` | Chromium's colours there are not those of the formula in the standard. |
| More than 1,024 colours, a repeating circle or ellipse without a size, a way between the first and the last colour that is next to nothing beside its place, and a colour in Oklab that a screen cannot show and from which Chromium mixes in another way ("Refused stops" in [the display list](contracts/display-list.md#gradients)) | The display list cannot say them. |

**How exact.** `make_gradient_pages.mjs` makes pages with 60 random gradients each, in boxes that lie between pixels. The limit was set before 480 of them were recorded (seeds 81 and 82, Linux x86-64): no pixel is more than 2 steps of 255 off, except where its centre lies within 0.01 px of a hard change from one colour to another. All 480 are within it, and the largest difference is 1 step. On a hard change 4 of the 480 have pixels that are further off, all of them repeating gradients: a row of 30 and a diagonal of 34 pixels with seed 81, and two single pixels with seed 82. The last digit decides there, see [Painting](#painting). Three of the four pages with seed 81 are in `fixtures/layout`. The fourth, `gradient-repeats-81`, is not, because it has the first two of these four.

**In every kind of background.** `capture_gradient_forms.mjs` puts radial, repeating and Oklab gradients where they meet the rest of a background: with a size and a place, as layers, with sums, between two pixels, in a border, under a transform and in round corners. The limits stand in its first lines and were written down before the final set of 900 boxes was recorded (`SEED=8101`, Linux x86-64). All of them are met:

| Kind, 100 boxes each | Drawn | Most steps of 255 off | With the warning BV5013 | Lowest SSIM |
|---|---|---|---|---|
| a size and a place | 100 | 3 | | 0.996 |
| two or three layers | 100 | 4, in one box | 5, in one of 41 | 0.994 |
| a glow of one size | 100 | 3 | | 0.996 |
| rows of dots | 87 | 2 | | 0.999 |
| sums | 100 | 2 | | 0.997 |
| between two pixels | 100 | 3 | | 0.996 |
| in a border | 100 | 3 | 3, in 12 | 0.996 |
| under a transform | 96 | 3 | 4, in 10 | 0.994 |
| round corners | 100 | not limited, 75 boxes have single pixels that are 8 or more off | | 0.991 |

13 rows of dots are refused by the drawing, because a hard change of colour in a copy lies on the centre of a pixel, and 4 boxes under a transform are refused by name. 108 of the 900 are in the repository as a test.

## Properties

| Property | Values |
|---|---|
| `display` | `none`, `block`, `inline`, `flex`. `inline-block` and `inline-flex` too, but not in a line of text: a flex item or an absolute box is a `block` or a `flex` box then. `list-item` is a block with a marker, see `list-style`. |
| `list-style`, `list-style-type`, `list-style-image` | `none`. With another type, or `url(…)`, the marker is reported with BV5001 at each list item. |
| `appearance` | `none`, `auto`, `button`. It does nothing: only the browser's own look of a form control depends on it, and that is reported, see [Tags](#tags). |
| `position` | `static`, `relative`, `absolute` |
| `top`, `right`, `bottom`, `left`, `inset`, `margin` and its sides, and `inset-` and `margin-` with `block`, `inline`, `block-start` and so on | length, `%`, `auto` |
| `padding` and its sides, and `padding-block`, `padding-inline` and their `-start` and `-end` | length, `%` |
| `width`, `height`, `min-width`, `min-height`, and as `inline-size`, `block-size`, `min-inline-size`, `min-block-size` | length, `%`, `auto` |
| `max-width`, `max-height`, `max-inline-size`, `max-block-size` | length, `%`, `none` |
| `aspect-ratio` | `auto`, or one or two numbers with `/`. See [Ratios](#ratios). |
| `container-type`, `container-name`, `container` | `normal`, `inline-size` and `size`, any names. See [Containers](#containers). |
| `box-sizing` | `border-box`, which every element starts with, and `content-box` |
| `border`, its sides, and `-width`, `-style`, `-color` of each | styles `solid`, `none`, `hidden` |
| `border-radius` and its corners | length, `%`, two radii with `/`, and an infinite radius. We draw 10,000,000 px for an infinite one. That is our own number. It does not change the shape if the other corners are infinite too, or 0. Next to any other radius, also a finite one of that size, an infinite one is reported. |
| `overflow` | `visible`, `hidden` |
| `clip-path` | `none`, `inset()` also with `round` and finite radii, `circle()`, `ellipse()`. See [Cutting with a shape](#cutting-with-a-shape). |
| `clip` | `auto`, `rect()` |
| `z-index` | `auto`, integer |
| `flex-direction`, `flex-wrap`, `flex-grow`, `flex-shrink`, `flex-basis`, `flex`, `flex-flow` | all but content sizes such as `max-content` |
| `gap`, `row-gap`, `column-gap` | length, `%`, `normal` |
| `justify-content`, `align-content` | `normal`, `flex-start`, `flex-end`, `center`, `stretch`, `space-between`, `space-around`, `space-evenly` |
| `align-items`, `align-self` | `normal`, `stretch`, `flex-start`, `flex-end`, `center`, `baseline`, and `auto` for `align-self` |
| `justify-items`, `justify-self` | the same words, where they change nothing, as in a flex box |
| `place-content`, `place-items`, `place-self` | one or two of the words for `align-` and `justify-` |
| `background-color`, `background-image`, `background` | one colour, and a list of images: each a [gradient](#gradients), a picture as `url(…)`, or `none`. For what is drawn, see [Painting](#painting) |
| `background-size` | a list of `cover`, `contain`, or one or two of length, `%` and `auto` |
| `background-position`, `-x`, `-y` | a list of one or two values. Chromium also takes three or four, such as `right 10px bottom 20px`. |
| `background-repeat` | a list of all words. For what is drawn, see [Painting](#painting) |
| `background-clip`, `-webkit-background-clip` | `text`, and a list of `border-box` and `padding-box`. Of the lists only those for a border made of backgrounds are drawn, see [Painting](#painting) |
| `background-origin` | a list of `padding-box` and `border-box`, for the same |
| `-webkit-text-fill-color` | one colour. The letters have it instead of `color`, and `currentcolor` still means `color`. |
| `box-shadow` | any number of outer shadows |
| `opacity` | number, `%` |
| `transform` | `none`, `translate`, `scale`, `rotate`, `skew` with their X, Y and `rotateZ` forms, `matrix` |
| | `translateZ(0)` and `translate3d(x, y, 0)`, where the element is moved by whole pixels only, with all transforms around it. Elsewhere they are reported: Chromium paints such an element first and moves its pixels then, so that edges and letters look different. Another depth than 0 is reported too. |
| `translate`, `rotate`, `scale` | `none`, one or two values, and a third one that does nothing: a depth of 0 or a factor of 1. `rotate` only around the z axis. They count in this order, before `transform`. |
| `transform-origin` | one or two values |
| `color` | colour |
| `font` | optional weight and `italic`, `font-size`, optional `/` with `line-height`, then `font-family`. Not `oblique`, `small-caps`, `condensed` and the like, and no font of the system such as `caption`. It sets `font-kerning` back to `auto`, and `font-variant-numeric` to `normal`. |
| `font-family` | list of names. `inherit`, `initial`, `unset`, `revert` and the like need quotes to be a name. |
| `font-size` | length, `%`, `smaller`, `larger` |
| `font-style` | `normal`, `italic` |
| `font-weight` | `normal`, `bold`, `bolder`, `lighter`, whole numbers from 1 to 1000 |
| `font-kerning` | `auto`, `normal`, `none` |
| `font-variant-numeric`, `font-variant` | `normal`, `tabular-nums`. See [Tabular numbers](fonts.md#tabular-numbers). |
| `line-height` | `normal`, number, length, `%` |
| `letter-spacing` | `normal`, length (a `%` is reported) |
| `text-align` | `left`, `right`, `center`, `start`, `end` |
| `white-space` | `normal`, `nowrap` |

## Layout

`lay_out` gives every box a place, by the rules of CSS 2.2 chapters 8 to 10 and CSS Flexible Box Layout. Lengths are whole numbers of 1/64 px, as in Chromium. It reports:

- **BV5001:** a kind of layout that is not supported, as the table below and the part about text list.
- **BV5002:** flex boxes inside each other, so deep that measuring them takes too long, or far too much text. 100 levels are fine.
- **BV5003:** an image that is missing.

What is outermost in a composition is an item of a flex column as large as the frame, because that is what the page of a Remotion video has around it. So margins there do not collapse, `margin: auto` also centres from top to bottom, two boxes that are together higher than the frame shrink, and an image without a width gets the width of the frame. An `AbsoluteFill` is not affected.

These layouts are refused with BV5001, because Chromium's result depends on the order in which it measures things:

| Refused | What to do |
|---|---|
| A column with `flex-wrap` that takes its width from its contents, unless the items are no images, have all lengths in px, and do not share a baseline. A gap in % and an image with a height in % further down also count, and so does a `min-height` or `max-height` in % that changes how many columns there are. | Give the column a `width` in px, or remove `flex-wrap`. |
| Top or bottom margins in % of flex items, or of absolute boxes with both `top` and `bottom`, and such a padding of images, inside a column item whose width is not known early. It is known if the item has a width, or if it is stretched or has no image in it, and the same is true of the boxes around it. In a `flex-wrap` column or in a box of unknown width, only a width in px makes it known, without limits in %, and with `border-box` also without a left or right padding in %. | Give the margins or padding in px, or give the item a width in px. |
| A height in %, if the parent is a flex item that takes its height from its contents, or is in a column that does, both heights come out the same, and the margin of the last child reaches the lower edge | Remove the height, or the margin. |
| `align-self` on an absolute box with both `top` and `bottom` that is longer than the space between them | Remove `align-self`, `top` or `bottom`. |
| `align-content` on an element that is not a flex box | Add `display: flex`, or remove it. |
| `justify-items` on an element that is not a flex box, and `justify-self` on a box in one, or on an absolute box with both `left` and `right`, or with neither outside of a flex box. `place-items` and `place-self` set them too. `normal`, `stretch` and `auto` are fine. A few of these would change nothing, and are refused all the same. | Add `display: flex`, or use margins. |
| Boxes that reach further than 33,554,431 px, alone or in a row. Chromium cuts off every sum there. Sizes, margins, gaps, padding and borders count without their sign, so a few layouts that would fit are refused too. | Use smaller lengths. |

### Ratios

`aspect-ratio` follows [CSS Box Sizing 4, section 5](https://www.w3.org/TR/css-sizing-4/#aspect-ratio), and what Chromium does where that leaves a choice:

- **One side follows from the other.** The ratio is that of the box which `box-sizing` names. With `border-box`, padding and border are a part of it.
- **The limits go along.** A `max-height` also limits a width that is free, and a `min-height` widens it.
- **A box grows with its contents**, unless it has a `min-height` or hides what is too much. Heights in % in it still count from the height of the ratio. An item that is stretched in a row does not make the row higher, except by its own `min-height`.
- **An absolute box** with a ratio does not take its height from `top` and `bottom` together.
- **An image** with a ratio keeps its own width if it has none, and the height follows.
- **An item in a column** whose height comes from `flex-basis` or from growing, and not from its `height`: a share of a height in its contents does not make it wider.
- **A ratio with a 0** counts as `auto`.

BV5001 names `aspect-ratio` where we do not know the rule: contents that are higher than the ratio allows, if something in them, the `row-gap` or the height of the box is a share of a height, or if the box is a column with `flex-wrap`; an absolute box with `top` and `bottom` that also has `align-self: stretch`, or a width too small for its contents; and an image with `border-box` and a border or padding. `auto` beside a ratio, as in `auto 2 / 3`, is BV2002. `flex-wrap` on a column with a ratio, or with `container-type: size`, that is itself an item of a column is BV5001 too.

### Containers

With `container-type: inline-size` the contents of a box count as nothing for its own least and greatest width. So in a row, or in a box that is as wide as its contents, it can get narrow, and what is in it reaches out. With `size` the height does not come from the contents either. The margins of its children stay inside. `container-effects.tsv` has what does *not* change, as recorded: what lies on top of what, where absolute and `position: fixed` children refer to, and baselines.

`container-name` alone changes nothing. `@container` is BV2012. `scroll-state` is BV2002, a container on an image or around the video BV5001 or BV2013, and so is `size` on a button or together with `aspect-ratio`.

`cqw` and `cqi` count from the width of the nearest container around the element, `cqh` and `cqb` from the height of the nearest one with `size`, and from the view if there is none. `cqmin` and `cqmax` are the smaller and the larger of the two. The size is that of the content box, on whole 1/64 px. They are BV5001 where Chromium gives the container its width late and does not always lay out its contents again: in an item of a column with `flex-wrap`, or in one that has an `aspect-ratio`, no `width`, and is not stretched. So they are in a container with `size` that has a `min-height` but no `height`, if it is an item of a column or a row stretches it. An element is not a container for itself, but for its `::before` and `::after`. More than eight containers inside each other, each with a size that counts from the next one, are BV5001.

### Cutting with a shape

`clip-path` cuts an element with everything in it, also its border, its shadows and absolute boxes. The shape lies in the border box. The painter knows only one case so far: a shape that leaves nothing, such as `inset(50%)` in the `sr-only` class of Tailwind. Then the element is not painted. Every other shape is BV5010, also one that cuts nothing off.

`polygon()`, `path()`, `url()`, `rect()`, `xywh()`, a box such as `content-box`, and a middle that counts from an edge, as in `at right 5px top 0`, are BV2002. On an element in a line of text it is BV5001. Keyframes can go from one shape to another of the same kind. Between `none` and a shape they are BV2006.

`clip`, the older property that `sr-only` of Tailwind 3 uses, works in the same way: a rectangle that leaves nothing hides the box, every other one is BV5010. As in a browser, it does nothing on an element that is not absolute.

### What one may not expect

Two results differ from what one may expect, and follow Chromium:

- An absolute image between `top` and `bottom` keeps its shape with `align-self: normal`, and `stretch` stretches it. For all other boxes the two words are the same.
- `flex: 1 1 0px` does not always give equal widths. With `border-box`, an item with 40 px of padding and one without get 120 and 80 px of 200. By the specification each would get 100.

In random layouts all others are at most 1/32 px off, except for a few flex layouts that are 3/64 px off, because Chromium rounds a share of the free space another way. We have not found the rule. The recorded layouts have none of these.

## Text

Text goes into lines as in Chromium: breaks, kerning, line height, letter spacing and alignment, over any number of inline elements inside each other. The font must be loaded. The browser's own fonts are never used, because they differ between computers.

- **BV4004:** the first name in `font-family` is not a loaded font, or the text has no `font-family`. A browser takes such a font from the computer if it is there, so the same video could look different elsewhere. This also holds for names such as `serif` and `system-ui`. Names after it matter only for characters that it does not have. It is also reported if no loaded file is for the space, which gives lines their height.
- **BV4005:** the bold or the italic file is missing. Artificial bold and slanted text are not supported.
- **BV4006:** no font that is certain has a character, or the text needs a font feature that is not supported.

A family can have several files with a `unicode-range`, as Google Fonts makes them. The file is chosen for each character, in this order. [CSS Fonts 4](https://www.w3.org/TR/css-fonts-4/#font-style-matching), 4.5 and 5.2, says so, and Chromium 161 does the same in our recordings:

1. The files of the family with the right style, `normal` or `italic`, and of these the ones with the nearest weight. A character that the bold or the italic files do not have never comes from the others.
2. Of these, the file declared last whose range has the character. If it has no glyph for it, the one declared before it. This also holds for two files with the same range, or with none, so loading a font twice does no harm.
3. The same in the next family of `font-family`, if that is loaded. If it is not, or there is none, the character is refused.

Declared means the order of `document.fonts.add()`. If a project adds each font only when its file has arrived, as with `font.load().then(...)`, a browser's order can change from run to run, and ours is always the order in which the files were requested. This matters only if two such files have the same character.

The file with the space gives the element its height (CSS Fonts 4, 5.2, "first available font"). The rest is recorded in Chromium 161 on Linux x86-64 (`pkg/scene/testdata/ranges-own.txt`): kerning does not reach from one file into another, and with `line-height: normal` a line gets higher if a file in it needs more room. With other values it does not.

Chromium can also make a character from others of a file, such as a no-break space, "ā" from "a" and U+0304, or U+1F71 from U+03AC, for which it stands in Unicode. It does this in a file that comes before the right one, if the file has these others and its range does too. `pkg/scene/testdata/singles.txt` has all such characters that we can set. We cannot place marks yet, so such text is refused with BV4006. This concerns real projects: the latin files of Google Fonts are for U+0304 and U+0308. If the family has glyphs for them, a word with "ā", "ē", "ī", "ō" or "ū" is refused, as in Latvian or in Japanese names.

These are refused with BV5001:

| Refused | What to do |
|---|---|
| Images, blocks and flex boxes in a line of text | Put the text next to them into an element of its own, for example as flex items. |
| Margin, padding, border, or a position other than `static`, on an inline element | Make it a flex item, or remove the style. |
| An absolute box among text without `top` and `bottom`, or without `left` and `right`, because its place depends on the text | Set one of each. |
| An absolute box between two pieces of text or inside an inline element, if the text needs more than one line | Put the box before or after the text, and not into an inline element. |
| `letter-spacing` so far below 0 that a letter would end before it starts, or so large that a letter would be 32,768 px wide or more. Chromium has limits of its own there, and then breaks lines in other places. Values that headings use, such as -0.05em, are fine. | Use a value nearer to 0. |
| `white-space` on an inline element that differs from the text around it | Set it on the element around the whole text. |
| A character for which we have not measured where Chromium breaks lines, for example Hebrew, Chinese and emoji. Known are Latin, Greek and Cyrillic letters, and the usual punctuation, currency signs, arrows and symbols. | Remove the character. |

One difference from Chromium is known, and it comes without a report:

- **Lines wider than 1,024 px.** Their width can be off by 1/64 px if its exact value lies in the middle between two 32-bit numbers. We chose 69,502 pieces of large text, most of them close to a rounding step, and 3 were off.

On 29 December 2026 we had compared about 90,000 layouts with Chrome Headless Shell 161.0.8219.4, most of them random. We know of no other in which text lies elsewhere. Many of them have lines that fit their box to 1/64 px. That does not prove that there is none.

Chromium itself does not always give the same answer. It remembers how it set the first text in a font, and a later one can differ from the same text on a fresh page. We compare with a fresh page. For some kerned glyphs before a space, `Range.getClientRects()` gives other places than the picture has, or leaves the glyph out. We follow the picture and the boxes.

## Painting

`paint` turns the page into a display list, in the order of CSS 2.2, appendix E. An element with a transform or an opacity below 1 holds its layers together. If its own transform only scales it, `pure_scale` tells the drawing to put these layers together before a clip cuts them. A half turn is such a scale too, by -1. Lengths in `translate()` are added with 64 bits here and with 32 in Chromium, so `translate(0.1px) translate(0.2px) translate(-0.3px) scale(1.2)` is only a scale there and not here. At a clip between two pixels that was up to 60 of 255. Edges of boxes move to whole pixels, as in Chromium. A box of more than 4/64 px is at least one pixel wide and high.

`overflow: hidden` cuts off what is in a box, its own text too, but not its background, border and shadow. It cuts at whole pixels, but what does not reach into the box before its edges move is not drawn at all. So a box that starts at 0.6 px and is 0.2 px wide shows the second pixel of a photo in it, but no plain background that starts at the same place. A shadow, a gradient, an image and a border count with every pixel that they touch, and a single fill with the whole pixels that it fills. `Painter.is_seen` has the rule.

A background is left out if something opaque in the box covers it: an image, a colour, a gradient without a size, place or repeat of its own, or a picture as a background, at most four levels deep, that is not positioned, has no round corners and does not cut off its own content. It is painted if the box has a shadow. A gradient ends inside the border. In a box with round corners, a colour with a gradient or a border that is not opaque is painted with square corners into a clip with the shape of the box, and so is the background of an image. The edges of such a box are lighter if it lies between two pixels.

A gradient with a `background-size`, `-position` or `-repeat` of its own is drawn as one copy or as many. `pkg/scene/src/tiles.blood` has the rules for its place, and [Repeated gradients](contracts/display-list.md#repeated-gradients) has those for the copies. `capture_placed_gradients.mjs` records random boxes with a linear gradient: one copy, many, sizes above 100%, over a colour, in a border, under a transform and in round corners. The limits were set before 700 of them were compared (`SEED=7301`, Linux x86-64). In 25 the gradient is refused. Of the 675 others 2 have pixels that are more than 2 steps of 255 off. One is a round corner, by 5 steps. In the other a hard edge lies exactly in the middle of a column of pixels, and all of the column has the other colour, see the table below. The lowest SSIM is 0.995. Those have opaque and fully clear colours only. In 1,000 others (`SEE_THROUGH=1 SEED=7302`) 70% of the colours are translucent, also on a page without a ground and in an `opacity`. 888 are drawn, and 8 of them have pixels that are more than 2 steps off, all by 3. The lowest SSIM is 0.994. Up to 3 steps, cause unknown, were seen for translucent gradients over a translucent colour, repeated under a scale, in a group and in round corners. Most of the 112 that are refused have `oklch()` or `color-mix()`.

**A border made of two backgrounds.** CSS has no gradient for a border with round corners, so projects write `background: linear-gradient(#fff, #fff) padding-box, linear-gradient(…) border-box` with a transparent border: the upper background ends inside of the border, and only the lower one is seen there ([CSS Backgrounds 3, sections 3.7 and 3.8](https://www.w3.org/TR/css-backgrounds-3/#the-background-clip)). We draw exactly that: two gradients without a size or a place of their own, the upper one with one opaque colour, over a transparent border that has the same width of whole pixels on each side. A border of 1 px with round corners gets the warning BV5013, because some pixels of the thin line have other colours.

`capture_gradient_rings.mjs` records random boxes of this kind, with the limits in its first lines. They were written down before the final set of 400 (`SEED=8201`, Linux x86-64), and all of them are met. An area is a square of 2 by 2 pixels that are all 4 steps of 255 or more off:

| Kind, 100 boxes each | Drawn | With the warning | With an area | Boxes with single pixels from 4 steps on | Most steps |
|---|---|---|---|---|---|
| no round corners | 100 | 0 | 0 | 0 | 2 |
| round corners, opaque colours | 100 | 45 | 15, all with the warning | 92 | 61 |
| round corners, translucent colours | 100 | 35 | 2, all with the warning | 86 | 40 |
| between two pixels | 49 | 0 | 0 | 34 | 45 |

The other 51 between two pixels are refused, as they have round corners and a border of 1 px. The lowest SSIM is 0.997, and no area has 3 by 3 pixels. The single pixels lie at round corners, where other round boxes of ours differ too.

**Three backgrounds** make a border whose colours fade, as buttons with a rainbow have it: `background-clip: padding-box, border-box, border-box` with `background-origin: border-box`. The uppermost one has one opaque colour and ends at the clear border, the second one fades, and the lowest one has the colours. The lower two can have a `background-size` of `100%` or more and any `background-position`, so an animation can move them. All three have to be linear. We draw them

- without round corners
- with round corners and a border of 1 px, with the warning BV5013
- with round corners and a border of 2 px, if the second one goes from the top to the bottom, the lowest one is opaque and goes from the left to the right, and `background-size` is `200%`.

`capture_button_borders.mjs` records them, with the limits in its first lines. They were written down before the set of 400 was recorded (`SEED=8301`, Linux x86-64), and it was compared once. A corner is the square of its radius and one pixel more:

| Kind, 100 boxes each | Limits | Most steps outside of the corners | Pixels at corners from 4 steps on | Most steps there | Lowest SSIM |
|---|---|---|---|---|---|
| no round corners | met | 4, in one pixel | | | 0.998 |
| round, 1 px, all with the warning | met | 3 | 1,744, in 9 boxes with an area | 49 | 0.998 |
| round, 2 px, the form of such a button | met | 3 | 1,323 | 55 | 0.999 |
| round, 2 to 4 px, other directions, sizes and translucent colours | **missed** | 4, in one pixel of 2 boxes, and 1 was allowed | 1,385 | 52 | 0.999 |

So the last kind is refused.

These boxes start and end on whole pixels. A real button is as wide as its text and stands in the middle of something, so it does not. **Between two pixels** we draw such a border with `background-size: 200%`, and without the 1 px at round corners. The strip of light under a button is drawn there too: one gradient with `background-size: 200%`, no border and no round corners, that a transform like `translateX(-50%)` moves to the side. `capture_button_places.mjs` records both. In half of the boxes the place and the width are those of a text that Chromium laid out. The limits stand in its first lines, and were written down before the set of 300 was recorded (`SEED=8402`, Linux x86-64). It was compared once:

| Kind, 100 boxes each | Limits | Most steps outside of the corners | Pixels at corners from 4 steps on | Most steps there | Lowest SSIM |
|---|---|---|---|---|---|
| round, 2 px, the form of such a button | met | 3 | 1,515, in 96 boxes | 54 | 0.999 |
| no round corners, 1 to 3 px | met | 4, in one pixel | | | 0.998 |
| the strip, moved to the side | met | 2 | | | 0.999 |

Not in this set, and refused: boxes that become higher when their edges go to whole pixels, as one from 10.25 to 20.75 does. In trial sets on Linux arm64 their last row was up to 78 steps off.

Several gradients on one element are drawn one after the other, the last one first, over the colour. Chromium's gradients have a pattern of 8 by 8 pixels, up to 2 steps of 255, and where translucent ones lie over each other the differences add up. So three or more layers with a translucent one among them get a warning. `capture_gradient_layers.mjs` records random square boxes with two to four gradients, with the limits that were set before: without the warning at most 1 of 100 boxes above 3 steps and none above 4, with it at most 1 of 100 above 5 and none above 6, and an SSIM of at least 0.985. **The set of 700 boxes missed them** (`SEED=7401`, Linux x86-64). 9 are refused, and one of the 691 others is up to 10 steps off, with 32 pixels from 4 steps on. It is one of the kind `short`, and has the warning. The reason is not that there are several layers: one of them reaches 0.28 px into the box, and we leave it out, as the table of what is drawn with a warning says. All others keep to the limits. Without the warning one box of the kind `moved` has a single pixel of 4 steps. The lowest SSIM is 0.990. 140 of the boxes are in the tests.

An element with a transform has coordinates of its own, from the whole pixel on which it starts. If the transform only moves it, the fraction of a pixel counts too. If it scales in one direction, the fraction counts in the other one, but after a turn or a skew in none. A baseline moves to a whole pixel there, before the transform. After a scale or a move it is rounded again, in the drawing. Near half a pixel the 32-bit steps of Chromium decide to which side, and `Painter.matrix` repeats them.

**Known miss.** Near half a pixel, a scaled line can still be 1 px off for a frame, see "Lines between two rows" in [drawing.md](drawing.md#known-differences).

Clips, corners and scales still differ from Chromium in single pixels at edges. What the drawing itself does in another way is in [drawing.md](drawing.md#known-differences). Each number is the largest that we saw, of 255, on Linux arm64:

| Known difference | How far off |
|---|---|
| The edges of turned and skewed boxes | 43 |
| A diagonal gradient with two colours at the same place, if the centres of pixels lie exactly on the border between them. The last digit then decides which colour such a pixel has. Whether there are such pixels depends on the size of the box and on the angle, not on the percentage alone. In 108 gradients from black to white it was 146 pixels in 14 of them. In boxes of 100x100 and 120x80 it was up to 66 pixels. | as far as the two colours |
| One copy of a gradient straight to a side, with two colours at the same place, if that place lies exactly in the middle of a column or row of pixels: `linear-gradient(270deg, #713fd9 4px, #33de80 4px)` with a size of 18.5 px. All of the column can have the other colour, and nothing is reported. It was 1 of 100 random copies with a size of their own. | the other colour |
| Boxes with `overflow: hidden` inside each other, whose edges lie between two pixels | 45 |
| A round corner that `overflow: hidden` cuts through. A box that is 3 off without the cut was 32 off with it. | 38 |
| Round borders of 1 px, see "Rounded borders" in [drawing.md](drawing.md) | 100 |
| Round boxes with a colour under a translucent border or a gradient, at 14 px and a radius of 4 px | 47 |
| Round corners of images and of boxes with `overflow: hidden`, and all round corners under a scale. Where a border of the browser's own tiles goes through the corner it was 84. With the box moved by 30 px, off that border, the browser's pixel changed by 84 and was 1 off from ours. | 45 |
| A blurred shadow that is scaled, if one of its edges lies exactly between two pixels. The last digit then decides where Chromium ends it, so the same box can have another shadow at another place of the page, and its other edges can change too. **There is no warning for this.** We saw it in 1 of 71 shadows with a stretch of up to 4 to 1, in 42 pixels. | 153 |

What is laid out but cannot be painted exactly is refused with BV5010:

| Refused | What to do |
|---|---|
| Sides of a border with different colours, together with round corners, translucent colours, or a rotation, scale or skew of the element or of one around it | Use one colour. |
| Round corners on a border whose sides have different widths, or whose curves do not fit into the box | Use one width, and a smaller radius. |
| Content of a box with `overflow: hidden` that is thinner than half a pixel, if it has both a border and round corners, or if a box ends exactly at its edge under a scale or rotation | Round its size to whole pixels. |
| On an element that starts or ends between two pixels, a gradient of its own size or place in one of these cases: under a transform that does more than move it by whole pixels, except for the strip of light above, with `repeat-x` or `repeat-y`, or with `no-repeat` where it starts right behind the last pixel of the element. [The rules](drawing.md#gradients-with-a-size-of-their-own-between-two-pixels) | Give the element a place and a size in whole pixels. |
| `space` and `round`, a gradient that repeats in one direction only, one that is up to half a pixel larger or smaller than its box, and one below 1 px | Use `repeat` or `no-repeat`, and another size. |
| A gradient that repeats in an element that is turned, skewed or mirrored | Remove the turn, or let the gradient fill the element. |
| One copy with a size between whole pixels, in an element that a transform scales or turns | Use a size in whole pixels. |
| A gradient that repeats over a `background-color`, in a box with round corners and a border | Remove the colour or the border, or put the gradient on an element inside. |
| A picture as a background, `url(…)`, without `background-size: cover`, with `space` or `round`, with a `background-position` that leaves a part of the element free, such as `3px 0`, under a translucent border, in a turned, skewed or mirrored element, or in one whose width or height inside of the border is not a whole number of pixels. Chromium shows a line of the opposite edge of the picture there. | Use `cover` and a whole size, or an `<img>` with `object-fit`. |
| A picture as a background in an element with round corners, or in one that cuts it off with round corners or a `clip-path`. See [pictures.md](pictures.md#a-picture-as-a-background). | Remove the round corners, or give them to the picture itself, as a PNG that is transparent there. |
| `padding-box` and `border-box` for a background, except for the borders above. That one too in an element with a transform, unless it moves by whole pixels, and between two pixels with 1 px and round corners, or made of three with another size than `200%` or a height that rounding makes larger | Use `background: linear-gradient(#fff, #fff) padding-box, linear-gradient(…) border-box` with `border: 1px solid transparent`, or put one element inside of another. |
| A background with `background-clip: text` | Remove it, and give the text a `color`. |
| Several gradients on an element with round corners, and a picture together with another image in one background | Put one of them on an element inside. |
| A gradient under a translucent border | Make the border opaque, or put the gradient on an element inside. |
| A gradient or a picture as a background, a radius with a background, a shadow, an opacity or a `z-index` on an inline element. The opacity also if only an absolute box is in the element. | Make the element a flex item. |
| An element that is scaled so far that it reaches more than 300 million pixels, a scale of more than 10 million, and a skew of 90 degrees. Chromium draws nothing from some size on, and we do not know the exact limit. | Use smaller scales. |
| An absolute box that reaches out of a box with `overflow: hidden`, from inside an element with an opacity between the two | Give the box with `overflow: hidden` a `position: relative`. |

Drawn with the warning BV5013:

| What | How far it can be off |
|---|---|
| Three or more layers of a background, the colour counted, with a translucent gradient among them | In 272 of 691 random boxes on Linux x86-64, single pixels were mostly up to 4 steps of 255 off, and 5 in two boxes. One more box had 10 steps, for the reason in the next row. |
| One copy of a gradient of which so little reaches into the box that our rounding leaves no pixel: less than half a pixel at the left and top, up to half a pixel at the right and bottom. We draw nothing there. | Of 9 such copies in the recordings 7 look the same in Chromium. In the other two it shows a faint row. One of them has 43 pixels that are up to 42 steps of 255 off. What decides is not known. |
| A blurred shadow whose element is stretched by more than 4 to 1, with all transforms around it | In 121 shadows with stretches of 4.2 to 50 to 1, single pixels were up to 78 of 255 off, on Linux arm64. That was at 50 to 1, where the shadow ended in another place. |
| A border with a side that a scale makes thinner than one pixel, with all transforms around it | In 100 boxes with a scale between 0.1 and 0.8, 68 had pixels more than 2 steps of 255 off, and single ones were up to 198 off. That is 40 boxes on Linux arm64 and 60 on Linux x86-64. None of them was turned as well. In the 60 boxes of `one-way-borders.html`, whose sides have one width and all stay at least one pixel wide, the difference is at most 2. The warning also covers borders whose sides have different widths: 17 boxes on the two `border-widths` pages have it although their pixels stay within the limits. A side that is less than a millionth of a pixel too thin has no warning, because that can come from rounding. |
| An upright clip whose edge rounding may move: `overflow: hidden`, or a background, border or image that is cut off. Each transform around it adds to what rounding can change, so it is mostly for several transforms inside each other, also if they change nothing. One possible reason is an edge half way between two quarters of a pixel. | A straight edge can be up to a quarter of a pixel elsewhere. That changes what it covers of a pixel by up to 64 of 255. Drawings over each other, or two edges in one pixel, can make the difference larger. The curve of a round corner is not looked at. With very many transforms, or with sizes that an `f32` cannot hold, we cannot tell how far. This is a bound, so many clips with the warning are right. Of 3,601 edges in made-up cases that lay exactly half way between two quarters, 265 were wrong. See [the last digit of a clip](drawing.md#known-differences). |
| A gradient that changes its colour at once, exactly in the middle of a row or column of pixels, such as `linear-gradient(90deg, red 50%, blue 50%)` on a width of 101 px | That row or column can have the other of the two colours: [how often](drawing.md#hard-edges-on-the-centre-of-a-pixel) |

The tests draw every page of `fixtures/layout` and compare it with the picture of Chromium: SSIM of at least 0.985 for the page and 0.95 for each line of text, and at most 2 of 255 in flat areas.

## Tags

These have the styles that a browser gives them, from the [HTML standard, "Rendering"](https://html.spec.whatwg.org/multipage/rendering.html#non-replaced-elements). `own_styles` in `tags.blood` has the values.

| Tag | Starts with |
|---|---|
| `div`, `section`, `article`, `aside`, `header`, `footer`, `main`, `nav`, `search`, `hgroup`, `figcaption` | `display: block` |
| `h1` to `h6` | also bold, with a size of 2, 1.5, 1.17, 1, 0.83 and 0.67 em, and margins above and below |
| `p` | also margins of 1em above and below |
| `blockquote`, `figure` | also margins of 1em above and below, and 40 px at the sides |
| `strong`, `b` | `font-weight: bolder` |
| `em`, `i`, `cite`, `dfn`, `var` | `font-style: italic` |
| `address` | `display: block` and `font-style: italic` |
| `small`, `big` | the size divided by 1.2, or 1.2 times as large |
| `ul`, `ol`, `menu`, `dir` | `display: block`, 40 px of padding at the left, a marker for each item, and margins of 1em above and below. In another list, at any depth, they have no margins. |
| `li` | `display: list-item` |
| `dl`, `dt`, `dd` | `display: block`. `dl` has the margins of the other lists, `dd` one of 40 px at the left. |
| `a` with `href` | blue and underlined, see below |
| `u`, `ins`, `s`, `del`, `strike`, `abbr` with `title` | a line under or through the text, see below |
| `code`, `kbd`, `samp`, `tt`, `pre` | `font-family: monospace`, see below |
| `mark` | black on yellow |
| `button` | see below |
| `span`, `time`, `data`, `label`, `a` without `href`, `abbr` | nothing |
| `img`, `br` | see [Layout](#layout) and [Text](#text) |

- **The project's own styles win,** for example `margin: 0` or `fontWeight: 400`. The `em` of a margin counts from the element's own size, and the `em` of a size from that of its parent.
- **A bold font file is needed** for headings, `strong` and `b`. Without it there is BV4005.
- **An italic font file is needed** for `em`, `i` and the like. Without it there is BV4005. `font-style: normal` needs none.
- **Bullets and numbers** are not drawn. A list needs `list-style: none`, as the reset sheets of Tailwind and others have it. A list in a list starts with a marker again.
- **Lines under and through text** are not drawn. They are reported with BV2002, unless there is `text-decoration: none` or `inherit`.
- **`monospace`** is a font of the computer, so text in `code` or `pre` needs a `font-family` of its own. `pre` also needs another `white-space`.
- **`href`** may not be empty, or only spaces: such a link leads to the page itself. Chromium paints `href=""` as visited, in another colour. All other links are painted as not visited, also `#` and the page's own address. That was recorded in a browser started fresh, as for a render. One that has been to other pages before could paint links to them as visited.
- **An `h1` is as large in a `section`** as anywhere else. Chromium 161 does the same.
- **A `button`** has its text in the middle, in black Arial of 40/3 px, on a grey background, and `border-box`. Without a width it is only as wide as its contents, also with `display: block` or `flex`, unless it is stretched as a flex item. Contents that are lower than the button are in the middle of it, except with `display: flex`. All of this is as recorded.
  - The border that a browser gives it is reported with BV2002, so a button needs a `border` of its own, such as `none`. The reset sheets of Tailwind and others have one.
  - It starts as an `inline-block`, and that is reported in a line of text with BV5001. Give it `display: block` or `flex`, or put it in a flex box.
  - `type` is allowed. `disabled` is reported, because it changes the look.
- **`width` and `height` of an `img`** are sizes in px, or in `%` with that sign, by the [HTML standard](https://html.spec.whatwg.org/multipage/rendering.html#dimRendering), section 15.4.3. Every rule of the project and the `style` attribute win over them, also `height: auto` in a reset sheet. What does not start with a number does nothing. If only one is set, the picture keeps its own shape.
- **All other tags** are reported with BV3020 and their name. Tables and forms have a layout of their own, and `sub` and `sup` move text up and down.

## Transitions and animations

In a browser they run by a clock. An animation takes the time of the video instead, if `lay_out` gets one. A transition is an error, but only where one would really run: many components have a `transition` for a mouse that a video does not have.

- **A transition starts if a computed value changes from one frame to the next,** whatever has changed it: a class, the `style` attribute, a custom property, or a value of an element around it. It has to be a property of `transition-property`, with a duration that is more than 0 s together with the delay, and with something between the two values. This is [CSS Transitions Level 1](https://www.w3.org/TR/css-transitions-1/#starting), section 3. BV2007 names the properties.
- **None starts** on an element that is new in the frame, was not displayed in the frame before, or was put in another place of the page.
- With an `@starting-style` in the project, every element with a transition is reported, because it can start when the element appears. So is a transition of a custom property that has a type.

`lay_out` reports every transition that could start, unless its caller says with `compares_frames` that it looks at each frame and the one before. For that, `Laid.styled(tree)` keeps the computed styles of a frame, and `Styled.transitions_from(before)` gives the reports for the way from the frame before. A worker that starts at frame 40 has to lay out frame 39 first. `Laid.has_transitions()` is false if no change could start one, and then neither is needed for that frame.

### Animations by the time of the video

`lay_out(…, time, before)` takes the time of the frame in ms, `n * 1000 / fps`, and what `Laid.styled` gave for the frame before. Only frame 0 has none, and then nothing is left of another video. Frames that are not drawn still count: `style_only` finds their styles and nothing else. `Laid.uses_time()` says whether a frame needs any of this. Without a time, an animation is BV2006 if its `@keyframes` exist, and it has a duration or a fill mode.

- **An animation starts** in the first frame that has its element, or its name in `animation-name`. It keeps its start as long as both stay, also if the list or the duration changes. It starts anew after `display: none`, on the element or around it, and after the element was put in another place.
- **The rules** are those of [CSS Animations Level 1](https://www.w3.org/TR/css-animations-1/) and [Web Animations](https://www.w3.org/TR/web-animations-1/): the delay, also a negative one, the count, the direction, the fill mode, `paused`, and easing functions, also in a keyframe. Exactly at its end an animation is over.
- **Values between two keyframes:** numbers, lengths and shares, colours in sRGB, shadows, and transforms whose functions are of the same kind one by one. Words change in the middle. A colour from `hsl()` is rounded before it is mixed, so a channel can be 1 of 255 off.
- **BV2006 names what is left out:** `font-size`, `display`, custom properties and `all` in a keyframe, different values of `background-image`, transforms that do not fit together, `animation-composition` other than `replace`, animations of the page around the video, and `@keyframes` of which one with the same name is in a condition that is not known. A property or a value that is not supported elsewhere is not in a keyframe either.
- An element whose `opacity` or `transform` is animated is painted as one group from its start to its end, also where the value does nothing.

`moves.jsonl` has 1,325 animations and styles with what Chromium computes at 1 to 16 times each: timing, easing, keyframes and pairs of values for 33 properties, sums, and unset variables. 1,191 of them give the same 11,745 values, and 134 are reported, because their transforms do not fit together or their pictures change. Both files with keyframes are from Chromium on arm64, and the same scripts gave the same files on x86-64.

`transitions.jsonl` has 1,690 changes of a style with the transitions that Chromium starts: all pairs of values for each property, and 700 random ones. `animations.tsv` has 330 values of `animation`. All 86 that move something are reported, and 24 others too, such as an animation that is already over.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## The mouse

`:hover` never matches here. When Remotion renders on Linux x86-64, the browser has a mouse at 0,0, though nobody moves one. An element that covers the top left corner of the video is drawn with its `:hover` styles there. In 8 recorded runs a box in that corner had them in all 24 frames, and one in the centre never did. On macOS none has them, and `(hover: hover)` is false on Linux all the same. We do not copy this, and there is no report for it.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/32 px in a few of them, because Chromium rounds some shares the other way. All 69 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_breaks.mjs` records where the browser breaks lines in 9,732 short texts: every kind of character next to every other one, every character we know between letters, numbers and spaces, signs before brackets and low quotes, and random ones. In 4,436 of them the first characters fit on the line, because a hyphen at the start of a line keeps what follows it. `record_text.mjs` makes random texts in random boxes, and records the boxes and the characters, place and width of every line. `text.txt` has 400 of them. `edges.txt` has 150 with elements that start and end with spaces, in boxes that are as wide as a part of their text or a few 1/64 px more or less. `spacing.txt` has 296 with letter spacing on texts such as "1 000" with a narrow space, over line breaks and elements. `fits.txt` has layouts where 1/64 px decides whether a line fits. `lines.txt` has the shortest layouts we found that go wrong without one of our rules.

`page.txt` has 454 layouts of what can be outermost in a composition, inside elements with the styles that we recorded from the page of a video. It was recorded on Linux x86-64, and the same script gave the same file on arm64. Twelve more boxes in the tests come from that page itself.

`record_tags.mjs` records every computed value of about 110 tags that differs from that of a `<span>`, also in parents of 25 different weights, with styles of their own, with attributes such as `href`, and lists in each other. Each tag must have exactly these values or be refused. `tags.txt` has 360 layouts with the tags above: chosen ones, such as headings in two sections, margins that touch and flex items, and random ones. All of them match. `lists.txt` has 400 with lists without markers, links and italic and small text. Its italic font is another one, so that a wrong choice shows.

`buttons.txt` has 292 layouts like those of `words.txt`, but about half of the elements are buttons. `labels.txt` has 300 like those of `text.txt` with text in buttons.

`record_lists.mjs` records what `list-style` and its parts mean with every pair of 30 words and other pieces, and with random longer values. `record_links.mjs` records which of 48 values of `href` are painted as visited, on five page addresses. `record_kerning.mjs` records whether two letters are kerned where the font size changes between them: only if both sizes are the same 32-bit number. All three were recorded on Linux x86-64, and the same scripts gave the same files on arm64.

`words.txt` comes from the same script as `text.txt`. Its layouts also have every other word and spelling that the tables above list and that can move a box, such as `normal`, `em`, one to four values, or the parts of a border.

`record_hints.mjs` records the computed width of an `<img>` for 249 values of `width`, most of them random characters, and with styles against them. All agree. The tests use the same answers for `height`.

`ratios.txt` has 417 layouts like those of `flex.txt`, where almost half of the elements have an `aspect-ratio`. 58 of them are refused, 353 are exact, and 6 are 1/64 or 1/32 px off. In longer runs of the same script with other seeds, about 15,000 layouts, 1,791 were refused. One was wrong by 3/64 px: a width was 1/64 px off, and the ratio made more of it.

`containers.txt` has 450 more, where almost half of the elements have a `container-type`, and first a box of each type in 50 places. 85 are refused, 361 are exact, and 4 are 1/64 or 1/32 px off. In longer runs with other seeds, 7,600 layouts, 1,623 were refused and no other one was more than 1/32 px off.

`clips.tsv` has 360 shapes, with what a click on points 3 px apart hits, and 400 shapes between two keyframes. All are as in Chrome. A click counts for a whole pixel, so points less than 0.8 px from an edge are left out.

`record_keywords.mjs` records what `inherit`, `initial`, `unset` and `revert` change in an element, for 73 properties and six tags, and what short and logical names such as `place-items` and `margin-inline` do with random values. All of them match. `places.txt` has 210 layouts for the ways in which `justify-items` and `justify-self` could move a box. The 56 that we refuse include all in which one moves.

`record_values.mjs` puts sums together, right and wrong ones, and records whether the browser takes them and what they give in 25 properties. `sums.txt` has layouts like those of `words.txt` with about half of the lengths as sums, and before them 640 lengths that end on a whole 1/64 px, where the last bit decides. Another 3,000 such layouts were compared once: two boxes in them were off by more than 1/64 px, one by 1/32 px, and the other showed a rule for `0%` that is in the code now.

`check_transforms.mjs` compares pictures of random elements in Chromium: `translate`, `rotate` and `scale` with the same list in `transform`, `translateZ(0)` on whole pixels with no move, and infinite radii with large ones. No pixel may differ by more than 2 of 255.

`reduced.txt` holds small layouts that once differed. Each has to match now, or be refused.

Longer runs with other seeds look for more. The last ones had no layout in 100,000 that differed without a report. To make such a run, record more layouts over one of the files, for example 20,000 with seed 7, up to 4 levels deep:

```
node pkg/scene/testdata/record_boxes.mjs flex 7 20000 4 > pkg/scene/testdata/flex.txt
blood test -k "random flex"
git checkout pkg/scene/testdata/flex.txt
```

The test stops at the first layout that is off by more than 1/32 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
