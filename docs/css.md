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
| The width of a digit | `ch`, the width of the 0 in the font file that would set it. In `font-size` it is that of the parent. Without a loaded font for it, it is BV2002. |
| Lengths of a container | `cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax`. See [Containers](#containers). |
| Sums | `calc()`, `min()`, `max()` and `clamp()` wherever a length or `%` is allowed, and with plain numbers for `z-index`, `opacity`, `line-height`, `flex-grow`, `flex-shrink`, `animation-iteration-count` and in `transform`. `calc()` alone also with angles and with times. |
| Angles | `deg`, `turn`, `rad`, `grad` and `0` |
| Colours | names, `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `transparent`, `currentcolor` |

`var()` works in every value, see [Custom properties](style-sheets.md#custom-properties). Not supported anywhere: `env()`, `attr()` and escapes. `!important` works in a style sheet. React drops it in an inline style. `hsl()` with a saturation or lightness above 100% is refused, because Chromium limits it in some forms and not in others. A few other `hsl()` colours differ from Chromium by 1 of 255 in a channel, where the exact value lies halfway between two.

Sums follow CSS Values and Units 4, section 10: `+` and `-` need a space on both sides, one factor of `*` and the right side of `/` must be a number, and sums can be inside each other, up to 32 levels. A result below 0 counts as 0 where no negative length is allowed. Where no `%` is allowed, as in `border` and `box-shadow`, a sum with one is wrong, also `max(0%, 12px)`. The last 1/64 px is as in Chromium, which rounds a `%` alone, a `%` with a length, and `line-height` each in its own way. `testdata/sums.txt` and `testdata/values.tsv` have the recordings.

These sums work in a browser, but are reported here: a division by 0 or by a length, `infinity`, `NaN`, `pi`, `e`, `none` in `clamp()`, other functions such as `round()`, a missing `)` at the end, and sums of other numbers, such as those in `rgb()` and `flex`. So are sums where `min()`, `max()` or `clamp()` with a `%` meets a second `%`, except for plain ones such as `max(10%, 20%)`, or is multiplied by 0. A sum that gets too large on the way is reported too. Large numbers that cancel each other out are not reported, and the small ones beside them can lose digits.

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

## Properties

| Property | Values |
|---|---|
| `display` | `none`, `block`, `inline`, `flex`. `inline-block` and `inline-flex` too, but not in a line of text: a flex item or an absolute box is a `block` or a `flex` box then. `list-item` is a block with a marker, see `list-style`. |
| `list-style`, `list-style-type`, `list-style-image` | `none`. With another type, or `url("…")` in quotes, the marker is reported with BV5001 at each list item. |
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
| `border-radius` and its corners | length, `%`, two radii with `/` |
| `overflow` | `visible`, `hidden` |
| `clip-path` | `none`, `inset()` also with `round`, `circle()`, `ellipse()`. See [Cutting with a shape](#cutting-with-a-shape). |
| `clip` | `auto`, `rect()` |
| `visibility` | `visible`, `hidden`. See [Hidden elements](#hidden-elements). |
| `z-index` | `auto`, integer |
| `flex-direction`, `flex-wrap`, `flex-grow`, `flex-shrink`, `flex-basis`, `flex`, `flex-flow` | all but content sizes such as `max-content` |
| `gap`, `row-gap`, `column-gap` | length, `%`, `normal` |
| `justify-content`, `align-content` | `normal`, `flex-start`, `flex-end`, `center`, `stretch`, `space-between`, `space-around`, `space-evenly` |
| `align-items`, `align-self` | `normal`, `stretch`, `flex-start`, `flex-end`, `center`, `baseline`, and `auto` for `align-self` |
| `justify-items`, `justify-self` | the same words, where they change nothing, as in a flex box |
| `place-content`, `place-items`, `place-self` | one or two of the words for `align-` and `justify-` |
| `background-color`, `background-image`, `background` | one colour, or one `linear-gradient()` without colour hints |
| `background-size` | `cover`, `contain`, or one or two of length, `%` and `auto` |
| `background-position`, `-x`, `-y` | one or two values. Chromium also takes three or four, such as `right 10px bottom 20px`. |
| `background-repeat` | all words. For what is drawn, see [Painting](#painting) |
| `background-clip`, `-webkit-background-clip` | `border-box`, `text` |
| `-webkit-text-fill-color` | one colour. The letters have it instead of `color`, and `currentcolor` still means `color`. |
| `box-shadow` | any number of outer shadows |
| `opacity` | number, `%` |
| `filter` | `none`, `blur()`, `brightness()`, `drop-shadow()`, `grayscale()`, `saturate()`, any number of them |
| `backdrop-filter` | `none`, `blur()`, `brightness()`, `grayscale()`, `saturate()`, any number of them. With `-webkit-` it has no effect, as in Chromium. |
| `mask`, `mask-image`, and both with `-webkit-` | `none`, one `linear-gradient()` as for `background-image`, or two of them that cut out a [ring](#rings). `mask` also takes boxes and an operator for each layer. |
| `mask-clip`, `mask-origin`, and both with `-webkit-` | `border-box`, `padding-box`, `content-box` |
| `mask-composite` | `add`, `exclude`, `subtract`, `intersect`. With `-webkit-` instead `source-over`, `xor`, `destination-out`. |
| `transform` | `none`, `translate`, `scale`, `rotate`, `skew` with their X, Y and `rotateZ` forms, `matrix` |
| `transform-origin` | one or two values |
| `offset-path` | `none`, `rect()` with lengths, `%` and `auto`, also with `round` and one length. See [On a path](#on-a-path). |
| `offset-distance` | length, `%` |
| `offset-rotate`, `offset-anchor`, `offset-position` | only `auto`, `auto` and `normal`, which they start with |
| `color` | colour |
| `font` | optional weight and `italic`, `font-size`, optional `/` with `line-height`, then `font-family`. Not `oblique`, `small-caps`, `condensed` and the like, and no font of the system such as `caption`. It sets `font-kerning` back to `auto`, and `font-variant-numeric` to `normal`. |
| `font-family` | list of names. `inherit`, `initial`, `unset`, `revert` and the like need quotes to be a name. |
| `font-size` | length, `%`, `smaller`, `larger` |
| `font-style` | `normal`, `italic` |
| `font-weight` | `normal`, `bold`, `bolder`, `lighter`, whole numbers from 1 to 1000 |
| `font-kerning` | `auto`, `normal`, `none` |
| `font-variant-numeric`, `font-variant` | `normal`, `tabular-nums`. See [Tabular numbers](fonts.md#tabular-numbers). |
| `line-height` | `normal`, number, length, `%` |
| `letter-spacing` | `normal`, length, `%` of the size of the letters. Children inherit the `%`, and an `em` as px. |
| `-webkit-text-stroke`, `-width`, `-color` | a length or `thin`, `medium` and `thick`, which are 1, 3 and 5 of 48 parts of the font size, and a colour. A line that would be seen is refused when it is painted. |
| `text-align` | `left`, `right`, `center`, `start`, `end` |
| `white-space` | `normal`, `nowrap` |
| `overflow-wrap`, `word-wrap` | `normal`, `break-word`. A word that would be broken is reported (BV5001). Not `anywhere`, which also changes the narrowest width of a box. |

## On a path

An element with `offset-path` stands on a line around its holder and is turned with it, by [Motion Path Level 1](https://drafts.fxtf.org/motion-1/). Only `rect()` is supported, as in `rect(0 auto auto 0 round 50px)`. The rectangle lies in the border box of the element that establishes the containing block. The path starts at the left end of its upper line and goes around to the right.

- **Without a radius** the place and the angle are those of Chromium, with an `offset-distance` in `%` or as a length, also below 0% and above 100%. At a corner the element has the direction of the line that ends there. That is our own recording, and differs from SVG 2, section 9.4. Two of 135 recorded elements had the other direction. Their percentage was not an exact number, and lay at the corner only after rounding.
- **With a radius** we draw exact quarter circles. The lengths that Chromium has for them are a little different, and we do not know why. So the distance has to be in `%`, and a length is BV5010. A radius below 25 px is BV5010 too, because the angle is off by more the smaller the corner is. What counts is the radius after it is made small enough for the box, in each frame. We chose 25 px after the first recordings, in which the angle was up to 1.15 degrees off at a radius of 21.9 px and 0.27 degrees from 50 px on.
- **The first style change.** Chromium shows a new element at the upper left corner of its holder, not turned, until its own style changes once. We always draw it on the path. So the first frame of a video can differ if the browser draws it before anything moves.
- Every use has the warning BV5013, because of the last two points.

`offset-distance` can change in keyframes and transitions, and `offset-path` cannot go from one path to another there (BV2006). In a line of text a path is BV5001.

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

`clip-path` cuts an element with everything in it, also its border, its shadows and absolute boxes. The shape lies in the border box. If it leaves nothing, such as `inset(50%)` in the `sr-only` class of Tailwind, or `polygon(0 0, 0 0, 0 0)`, the element is not painted. `inset()`, `circle()`, `ellipse()` and `polygon()` are drawn. [drawing.md](drawing.md#polygons-as-a-clip) says how close a polygon comes to Chromium.

An element with a shape cannot have a `backdrop-filter` of its own (BV5010). An element in it can, and sees only what is in the shape. If the shape is scaled, and it is a polygon or one of its edges lies between two pixels, that is a warning (BV5013), because Chromium draws such an edge in a way that we do not know. A shape on an element around the video, such as `body`, is BV5010.

`polygon()` with `round`, `path()`, `url()`, `rect()`, `xywh()`, a box such as `content-box`, and a middle that counts from an edge, as in `at right 5px top 0`, are BV2002. On an element in a line of text it is BV5001. Keyframes can go from one shape to another of the same kind. Two polygons need the same number of points and the same rule, `nonzero` or `evenodd`; otherwise the shape changes in the middle, as in a browser. Between `none` and a shape they are BV2006.

`clip`, the older property that `sr-only` of Tailwind 3 uses, works in the same way: a rectangle that leaves nothing hides the box, every other one is BV5010. As in a browser, it does nothing on an element that is not absolute.

### Hidden elements

An element with `visibility: hidden` keeps its place and its size, in lines of text and in flex boxes too, and paints nothing of its own. Children inherit it, and one with `visible` can be seen again. That is [CSS Display 4, section 6](https://www.w3.org/TR/css-display-4/#visibility). What we recorded in Chromium:

- `opacity`, `filter`, `clip-path`, `overflow` and `transform` of a hidden element still act on what can be seen in it.
- Its `backdrop-filter` and its mask do not act as usual. So they are BV5010, if something in the element can be seen.
- It does not cover the background under it.
- In keyframes, an element can be seen all the way between `hidden` and `visible`, in both directions.

Nothing is reported about how a hidden element would be painted. What is about its size still is, such as an image that is missing (BV5003). `collapse` and `force-hidden` are BV2002.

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

`paint` turns the page into a display list, in the order of CSS 2.2, appendix E. An element with a transform, a `filter`, a `backdrop-filter`, a mask or an opacity below 1 holds its layers together. If its own transform only scales it, `pure_scale` tells the drawing to put these layers together before a clip cuts them. A half turn is such a scale too, by -1. Lengths in `translate()` are added with 64 bits here and with 32 in Chromium, so `translate(0.1px) translate(0.2px) translate(-0.3px) scale(1.2)` is only a scale there and not here. At a clip between two pixels that was up to 60 of 255. Edges of boxes move to whole pixels, as in Chromium. A box of more than 4/64 px is at least one pixel wide and high.

`overflow: hidden` cuts off what is in a box, its own text too, but not its background, border and shadow. It cuts at whole pixels, but what does not reach into the box before its edges move is not drawn at all. So a box that starts at 0.6 px and is 0.2 px wide shows the second pixel of a photo in it, but no plain background that starts at the same place. A shadow, a gradient, an image and a border count with every pixel that they touch, and a single fill with the whole pixels that it fills. `Painter.is_seen` has the rule.

A background is left out if something opaque in the box covers it: an image, a colour or a gradient, at most four levels deep, that is not positioned, has no round corners and does not cut off its own content. It is painted if the box has a shadow. A gradient ends inside the border. In a box with round corners, a colour with a gradient or a border that is not opaque is painted with square corners into a clip with the shape of the box, and so is the background of an image. The edges of such a box are lighter if it lies between two pixels.

An element with a transform has coordinates of its own, from the whole pixel on which it starts. If the transform only moves it, the fraction of a pixel counts too. If it scales in one direction, the fraction counts in the other one, but after a turn or a skew in none. A baseline moves to a whole pixel there, before the transform. After a scale or a move it is rounded again, in the drawing. Near half a pixel the 32-bit steps of Chromium decide to which side, and `Painter.matrix` repeats them.

**Known miss.** Near half a pixel, a scaled line can still be 1 px off for a frame, see "Lines between two rows" in [drawing.md](drawing.md#known-differences).

Clips, corners and scales still differ from Chromium in single pixels at edges. What the drawing itself does in another way is in [drawing.md](drawing.md#known-differences). Each number is the largest that we saw, of 255, on Linux arm64:

| Known difference | How far off |
|---|---|
| The edges of turned and skewed boxes | 43 |
| A diagonal gradient with two colours at the same place, if the centres of pixels lie exactly on the border between them. The last digit then decides which colour such a pixel has. Whether there are such pixels depends on the size of the box and on the angle, not on the percentage alone. In 108 gradients from black to white it was 146 pixels in 14 of them. In boxes of 100x100 and 120x80 it was up to 66 pixels. | as far as the two colours |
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
| A gradient with a `background-size` that is not the whole box, with a `background-position` that moves it, or with `space` or `round`. In a box between two pixels a share such as `center` moves it too. Without a gradient none of them does anything. | Remove them, or put the gradient on an element of that size. |
| `-webkit-text-stroke` with a width above 0 and a colour that is not clear. A clear line changes nothing: `letters.tsv` has pictures in five sizes, also turned, translucent and with a shadow. But a background with `background-clip: text` shows under a clear line too, so there it is refused as well. | Remove it, or give it a clear colour. |
| A background with `background-clip: text` | Remove it, and give the text a `color`. |
| A gradient under a translucent border | Make the border opaque, or put the gradient on an element inside. |
| A gradient, a radius with a background, a shadow, an opacity, a `filter`, a `backdrop-filter`, a mask or a `z-index` on an inline element. The opacity also if only an absolute box is in the element, and the filters or a mask also if nothing of it can be seen. | Make the element a flex item. |
| `blur()` or `drop-shadow()` on an element that is turned, skewed or mirrored, or in one | Put the turn on an element inside of the one with the filter. |
| `backdrop-filter` on an element that is scaled more in one direction than in the other, or in one. Of 37 random drawings, 30 were up to 110 of 255 off. | Use the same scale in both directions, or put it on an element inside of the one with the filter. |
| `backdrop-filter` on an element that is turned, skewed or mirrored, or in one | Put the turn on an element inside of the one with the filter. |
| `backdrop-filter` in an element with `blur()` or `drop-shadow()` | Put the element beside the one with the filter. |
| `backdrop-filter` together with `filter` or a mask on the same element | Put one of them on an element around it or in it. |
| An `offset-path` whose radius is below 25 px in its box, or an `offset-distance` that is a length on a path with a radius, see [On a path](#on-a-path) | Use a larger radius, and a distance in `%`. |
| An element that is scaled so far that it reaches more than 300 million pixels, a scale of more than 10 million, and a skew of 90 degrees. Chromium draws nothing from some size on, and we do not know the exact limit. | Use smaller scales. |
| An absolute box that reaches out of a box with `overflow: hidden`, from inside an element with an opacity between the two | Give the box with `overflow: hidden` a `position: relative`. |

Drawn with the warning BV5013:

| What | How far it can be off |
|---|---|
| A blurred shadow whose element is stretched by more than 4 to 1, with all transforms around it | In 121 shadows with stretches of 4.2 to 50 to 1, single pixels were up to 78 of 255 off, on Linux arm64. That was at 50 to 1, where the shadow ended in another place. |
| A border with a side that a scale makes thinner than one pixel, with all transforms around it | In 100 boxes with a scale between 0.1 and 0.8, 68 had pixels more than 2 steps of 255 off, and single ones were up to 198 off. That is 40 boxes on Linux arm64 and 60 on Linux x86-64. None of them was turned as well. In the 60 boxes of `one-way-borders.html`, whose sides have one width and all stay at least one pixel wide, the difference is at most 2. The warning also covers borders whose sides have different widths: 17 boxes on the two `border-widths` pages have it although their pixels stay within the limits. A side that is less than a millionth of a pixel too thin has no warning, because that can come from rounding. |
| The round corners of a [ring](#rings) that two masks cut out | In 32 rings that are 1 to 3 px wide, on Linux x86-64: up to 37 of 255. In 96 others on Linux arm64 it was up to 40. Straight edges were at most 3 off. |
| A `filter` whose functions together make a difference between two colours more than 10 times stronger. `brightness(b)` counts `b` times, and `saturate(s)` `1.856 s - 0.856` times. Small differences between our picture and that of Chromium grow as well. The 10 is our own limit. | One of 400 random drawings has an SSIM of 0.9848, below our line of 0.985. Its filters count 24 times, and it is 7 of 255 off at most. |
| A scaled image that is the only thing in an element with `backdrop-filter`, or the only thing before it in the same group. A background behind the image is enough to end it. Chromium scales such an image in another way, and we did not find how. | A smooth image: up to 84 of 255 in single pixels, and up to 1.9 in the mean. An image of noise: up to 123, and up to 15 in the mean. The numbers are those of Linux x86-64, and arm64 has the same up to 1. In 106 small random cards that lie between two pixels, single pixels were up to 255 off, and the lowest SSIM was 0.781. |
| An element with `backdrop-filter`, if a box with `overflow: hidden` that lies between two pixels cuts off a part of it or of what is in it. We found the rules for most of these cases, but not for all. | In 340 random cards of 56 by 44 px on Linux x86-64, 18 have an SSIM below 0.99, with 0.966 as the lowest, and single pixels are up to 206 of 255 off. |
| An element with `backdrop-filter` that is scaled, with all transforms around it, if one of its edges lies between two pixels. **Most of them look right.** | In 540 random cards on Linux x86-64, 29 have an SSIM below 0.99, with 0.917 as the lowest, and single pixels are up to 255 of 255 off. Without a scale none of 548 such cards is below 0.994. |
| An upright clip whose edge rounding may move: `overflow: hidden`, or a background, border or image that is cut off. Each transform around it adds to what rounding can change, so it is mostly for several transforms inside each other, also if they change nothing. One possible reason is an edge half way between two quarters of a pixel. | A straight edge can be up to a quarter of a pixel elsewhere. That changes what it covers of a pixel by up to 64 of 255. Drawings over each other, or two edges in one pixel, can make the difference larger. The curve of a round corner is not looked at. With very many transforms, or with sizes that an `f32` cannot hold, we cannot tell how far. This is a bound, so many clips with the warning are right. Of 3,601 edges in made-up cases that lay exactly half way between two quarters, 265 were wrong. See [the last digit of a clip](drawing.md#known-differences). |
| An element on an [`offset-path`](#on-a-path) with a radius | From a radius of 25 px on, in 1,157 random elements: up to 0.34 px in the place and 0.76 degrees in the angle. In the last 400 of them, for which the limits of the test were written down before, it was 0.25 px and 0.22 degrees. These are the largest differences that we have seen, and not a proven bound. The pictures of ten such elements are within the limits below. |

The tests draw every page of `fixtures/layout` and compare it with the picture of Chromium: SSIM of at least 0.985 for the page and 0.95 for each line of text, and at most 2 of 255 in flat areas.

### Rings

Two masks over each other can cut out a ring, as in `mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)`: only what lies between the border box and the content box is left. This is how a border with a moving gradient is often made.

- **Each of the two needs one colour,** fully opaque or fully clear. `mask-composite` has to be `exclude`, `subtract` or `intersect`, or one of the old words in the table. Everything else is BV5010, for example `add` or a translucent colour.
- **The operator works only in the box of the upper mask** (`mask-clip`). Outside of it the lower mask stays as it is. For `subtract` and `intersect` that is not how we read [CSS Masking 1](https://www.w3.org/TR/css-masking-1/#the-mask-composite), section 7.8. We recorded it for every pair of boxes, opaque and clear, with all three operators: `ring-masks.html`.
- **No transform but whole pixels.** On an element that is turned, scaled or moved by a part of a pixel, a ring is BV5010. So it is on round corners whose sides have different widths, or a width that is not in whole pixels.
- **Round corners** have the warning BV5013, because single pixels there differ from Chromium. The numbers are in the table under [Painting](#painting).
- An element with nothing to paint gets no report.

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
- **The rules** are those of [CSS Animations Level 1](https://www.w3.org/TR/css-animations-1/) and [Web Animations](https://www.w3.org/TR/web-animations-1/): the delay, also a negative one, the count, the direction, the fill mode, `paused`, and easing functions, also in a keyframe. Exactly at its end an animation is over. Before the start and after the end `steps()` has not made the step that is exactly there ([CSS Easing 1](https://www.w3.org/TR/css-easing-1/#step-easing-algo), the "before flag"). In Chromium that is still so exactly at the start, if there is a delay and a `backwards` fill, and we do the same.
- **Values between two keyframes:** numbers, lengths and shares, colours in sRGB, shadows, and transforms whose functions are of the same kind one by one. Words change in the middle. A colour from `hsl()` is rounded before it is mixed, so a channel can be 1 of 255 off.
- **BV2006 names what is left out:** `font-size`, `display`, custom properties and `all` in a keyframe, different values of `background-image`, transforms that do not fit together, `animation-composition` other than `replace`, animations of the page around the video, and `@keyframes` of which one with the same name is in a condition that is not known. A property or a value that is not supported elsewhere is not in a keyframe either.
- An element whose `opacity` or `transform` is animated is painted as one group from its start to its end, also where the value does nothing.

`steps.jsonl` has 672 animations with `steps()`, each right before, at and after its start, and after its end. All 3,360 values match.

`moves.jsonl` has 1,380 animations and styles with what Chromium computes at 1 to 16 times each: timing, easing, keyframes and pairs of values for 35 properties, sums, and unset variables. 1,246 of them give the same 12,130 values, and 134 are reported, because their transforms do not fit together or their pictures change. Both files with keyframes are from Chromium on arm64, and the same scripts gave the same files on x86-64.

`transitions.jsonl` has 1,752 changes of a style with the transitions that Chromium starts: all pairs of values for each property, and 700 random ones. `animations.tsv` has 330 values of `animation`. All 86 that move something are reported, and 24 others too, such as an animation that is already over.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## The mouse

`:hover` never matches here. When Remotion renders on Linux x86-64, the browser has a mouse at 0,0, though nobody moves one. An element that covers the top left corner of the video is drawn with its `:hover` styles there. In 8 recorded runs a box in that corner had them in all 24 frames, and one in the centre never did. On macOS none has them, and `(hover: hover)` is false on Linux all the same. We do not copy this, and there is no report for it.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/32 px in a few of them, because Chromium rounds some shares the other way. All 84 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_visibility.mjs` records what is hidden in 400 random cases of an element and its child, with style sheets, `inherit` and the like, and animations, at 15 times each. Of the 6,000 values 5,175 match, and 825 are reported, because a keyframe has `revert`. It also records which changes start a transition.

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

`record_offsets.mjs` puts random elements on random paths and records three of their corners, which also say how they are turned. `offsets.tsv` has 600 of them, `offset-corners.tsv` has 144 that stand exactly on a corner or at the start. The limits of the test were written down before these files were recorded, on Linux x86-64.

`record_values.mjs` puts sums together, right and wrong ones, and records whether the browser takes them and what they give in 25 properties. `sums.txt` has layouts like those of `words.txt` with about half of the lengths as sums, and before them 640 lengths that end on a whole 1/64 px, where the last bit decides. Another 3,000 such layouts were compared once: two boxes in them were off by more than 1/64 px, one by 1/32 px, and the other showed a rule for `0%` that is in the code now.

`reduced.txt` holds small layouts that once differed. Each has to match now, or be refused.

Longer runs with other seeds look for more. The last ones had no layout in 100,000 that differed without a report. To make such a run, record more layouts over one of the files, for example 20,000 with seed 7, up to 4 levels deep:

```
node pkg/scene/testdata/record_boxes.mjs flex 7 20000 4 > pkg/scene/testdata/flex.txt
blood test -k "random flex"
git checkout pkg/scene/testdata/flex.txt
```

The test stops at the first layout that is off by more than 1/32 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
