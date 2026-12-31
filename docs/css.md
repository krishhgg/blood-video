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
- Properties that never change a picture, such as `cursor`, `user-select` or `scroll-behavior`. `UNSEEN` lists them.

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
| `display` | `none`, `block`, `inline`, `flex`, `inline-block`, `inline-flex`, `grid`, `inline-grid`, and `list-item`, which is a block with a marker, see `list-style` |
| `list-style`, `list-style-type`, `list-style-image` | `none`. With another type, or `url("…")` in quotes, the marker is reported with BV5001 at each list item. |
| `appearance` | `none`, `auto`, `button`. It does nothing: only the browser's own look of a form control depends on it, and that is reported, see [Tags](#tags). |
| `position` | `static`, `relative`, `absolute` |
| `top`, `right`, `bottom`, `left`, `inset`, `margin` and its sides, and `inset-` and `margin-` with `block`, `inline`, `block-start` and so on | length, `%`, `auto` |
| `padding` and its sides, and `padding-block`, `padding-inline` and their `-start` and `-end` | length, `%` |
| `width`, `height`, and as `inline-size`, `block-size` | length, `%`, `auto`, `min-content`, `max-content`, `fit-content` |
| `min-width`, `min-height`, `min-inline-size`, `min-block-size` | length, `%`, `auto` |
| `max-width`, `max-height`, `max-inline-size`, `max-block-size` | length, `%`, `none` |
| `aspect-ratio` | `auto`, or one or two numbers with `/`. See [Ratios](#ratios). |
| `container-type`, `container-name`, `container` | `normal`, `inline-size` and `size`, any names. See [Containers](#containers). |
| `box-sizing` | `border-box`, which every element starts with, and `content-box` |
| `border`, its sides, and `-width`, `-style`, `-color` of each | styles `solid`, `none`, `hidden` |
| `border-radius` and its corners | length, `%`, two radii with `/` |
| `overflow` | `visible`, `hidden` |
| `clip-path` | `none`, `inset()` also with `round`, `circle()`, `ellipse()`. See [Cutting with a shape](#cutting-with-a-shape). |
| `clip` | `auto`, `rect()` |
| `z-index` | `auto`, integer |
| `flex-direction`, `flex-wrap`, `flex-grow`, `flex-shrink`, `flex-basis`, `flex`, `flex-flow` | all but content sizes such as `max-content` |
| `gap`, `row-gap`, `column-gap` | length, `%`, `normal` |
| `justify-content`, `align-content` | `normal`, `flex-start`, `flex-end`, `center`, `stretch`, `space-between`, `space-around`, `space-evenly` |
| `align-items`, `align-self` | `normal`, `stretch`, `flex-start`, `flex-end`, `center`, `baseline`, and `auto` for `align-self` |
| `grid-template-columns`, `grid-template-rows` | `none`, and a list of length, `%`, `fr`, `auto`, `min-content`, `max-content`, `minmax()` and `repeat()` with a number. Up to 1,000 tracks. |
| `grid-auto-columns`, `grid-auto-rows` | the same without `none` and `repeat()` |
| `grid-column`, `grid-row`, their `-start` and `-end`, `grid-area` | `auto`, whole numbers up to 1,000, also below 0, and `span` with a number |
| `grid-auto-flow` | `row` |
| `justify-items`, `justify-self` | the words of `align-items` without `baseline`, and `auto` for `justify-self`. They count in a grid. Elsewhere they are read where they change nothing, as in a flex box. |
| `place-content`, `place-items`, `place-self` | one or two of the values above |
| `background-color`, `background-image`, `background` | one colour, or one `linear-gradient()` without colour hints |
| `background-size` | `cover`, `contain`, or one or two of length, `%` and `auto` |
| `background-position`, `-x`, `-y` | one or two values. Chromium also takes three or four, such as `right 10px bottom 20px`. |
| `background-repeat` | all words. For what is drawn, see [Painting](#painting) |
| `background-clip`, `-webkit-background-clip` | `border-box`, `text` |
| `-webkit-text-fill-color` | one colour. The letters have it instead of `color`, and `currentcolor` still means `color`. |
| `box-shadow` | any number of outer shadows |
| `opacity` | number, `%` |
| `isolation` | `auto`, `isolate` |
| `will-change` | `auto`, and names of properties but `filter`, `backdrop-filter` and `position` |
| `filter` | `none`, `blur()`, `brightness()`, `drop-shadow()`, `grayscale()`, `saturate()`, any number of them |
| `backdrop-filter` | `none`, `blur()`, `brightness()`, `grayscale()`, `saturate()`, any number of them. With `-webkit-` it has no effect, as in Chromium. |
| `mask`, `mask-image`, and both with `-webkit-` | `none`, or one `linear-gradient()` as for `background-image` |
| `transform` | `none`, `translate`, `scale`, `rotate`, `skew` with their X, Y and `rotateZ` forms, `matrix` |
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
| `text-transform` | `none`, `uppercase`, `lowercase`, `capitalize` |
| `white-space` | `normal`, `nowrap`, `pre`, `pre-wrap`, `pre-line` |
| `vertical-align` | `baseline`, `middle`, `super`, `sub`, `text-top`, `text-bottom`, `top`, `bottom`, length, `%`. Only for images and inline blocks in a line of text. On a `<br>` it changes nothing. |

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
| `align-content` on an element that is not a flex box or a grid | Add `display: flex`, or remove it. |
| `justify-items` on an element that is neither a flex box nor a grid, and `justify-self` on a box in one, on an absolute box right in a grid, or on an absolute box with both `left` and `right`, or with neither outside of a flex box. `place-items` and `place-self` set them too. `normal`, `stretch` and `auto` are fine. A few of these would change nothing, and are refused all the same. | Add `display: flex`, or use margins. |
| `start` and `end` in a flex box with `row-reverse`, `column-reverse` or `wrap-reverse` | Use `flex-start` or `flex-end`. |
| Items of a grid on a common baseline | Use `start`, `center` or `end`. |
| An absolute box right in a grid that has neither `left` nor `right`, or neither `top` nor `bottom`, or that has `grid-column`, `grid-row` or `grid-area` | Set `left` and `top`, and remove the grid lines. |
| An image or an `<svg>` whose width follows from a height that it gets from a grid, by a height in % or `stretch`, if its column is as wide as its contents (a column in `fr` is not, if the width of the grid is known and the item has `overflow: hidden`, a `min-width`, or lies in several such columns), and one of these holds: it lies further in than the item, also in a flex box or a grid whose row is not as high as the contents; the grid itself is as wide as its contents, or a flex row makes it narrower; or the rows depend on the height of the grid, which has none | Give it a width in px, or use columns such as `repeat(3, minmax(0, 1fr))`. |
| An image or an `<svg>` with a height in % as the item of a grid without a `height` of its own, and one of these: `align-self: stretch` or a row with a limit in px, if the grid gets its height from around it; a `min-width` or `max-width` in %, if the grid has a `min-height` or a `max-height`; or a `min-height`, if the grid has a `max-height` | Give the grid a `height`, or the picture one in px. |
| A text beside an image or an `<svg>` whose width follows from the height of its row, if that width changes how many lines the text needs, in a grid without a height | Give the picture a width in px. |
| An image or an `<svg>` in a grid whose height follows from that of the grid, by a height in % or `stretch`, also one with a width in px, if its column is as wide as its contents, and the rows need more than the `max-height` of the grid | Give the grid a `height`, or use columns such as `repeat(3, minmax(0, 1fr))`. |
| Rows or columns without a name in a grid that also names some, if there are at least two more of them before or behind the named ones than sizes in `grid-auto-rows` or `grid-auto-columns`, and the space is enough for the limits of some tracks only | Name all of them, or give the grid more space. |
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

A grid with `inline-size` counts for its own width as one without items: its named columns with a length and the gaps between them stay. Once it has a width, its columns ask the items as always. An item with a `container-type` gives its column only its padding, border and margins, or its own `width`. `size` on a grid is BV5001: in 128 of 1,500 recorded grids the rows were computed in another way.

`container-name` alone changes nothing. `@container` is BV2012. `scroll-state` is BV2002, a container on an image or around the video BV5001 or BV2013, and so is `size` on a button or together with `aspect-ratio`.

Nothing is recorded for an `aspect-ratio` on a grid or on one of its items, and for an `aspect-ratio` or a `container-type` on an `inline-block` or `inline-flex` in a line of text, or together with `fit-content`, `min-content` or `max-content` as a size. These are BV5001. An image in a line of text can have an `aspect-ratio`.

`cqw` and `cqi` count from the width of the nearest container around the element, `cqh` and `cqb` from the height of the nearest one with `size`, and from the view if there is none. `cqmin` and `cqmax` are the smaller and the larger of the two. The size is that of the content box, on whole 1/64 px. They are BV5001 where Chromium gives the container its width late and does not always lay out its contents again: in an item of a column with `flex-wrap`, or in one that has an `aspect-ratio`, no `width`, and is not stretched. So they are in a container with `size` that has a `min-height` but no `height`, if it is an item of a column or a row or a grid stretches it, and in a grid also with a height in % beside the `min-height`: in 11 of 15 such grids Chromium counted from 0. An element is not a container for itself, but for its `::before` and `::after`. More than eight containers inside each other, each with a size that counts from the next one, are BV5001.

### Cutting with a shape

`clip-path` cuts an element with everything in it, also its border, its shadows and absolute boxes. The shape lies in the border box. The painter knows only one case so far: a shape that leaves nothing, such as `inset(50%)` in the `sr-only` class of Tailwind. Then the element is not painted. Every other shape is BV5010, also one that cuts nothing off.

`polygon()`, `path()`, `url()`, `rect()`, `xywh()`, a box such as `content-box`, and a middle that counts from an edge, as in `at right 5px top 0`, are BV2002. On an element in a line of text it is BV5001. Keyframes can go from one shape to another of the same kind. Between `none` and a shape they are BV2006.

`clip`, the older property that `sr-only` of Tailwind 3 uses, works in the same way: a rectangle that leaves nothing hides the box, every other one is BV5010. As in a browser, it does nothing on an element that is not absolute.

### What one may not expect

Two results differ from what one may expect, and follow Chromium:

- An absolute image between `top` and `bottom` keeps its shape with `align-self: normal`, and `stretch` stretches it. For all other boxes the two words are the same.
- `flex: 1 1 0px` does not always give equal widths. With `border-box`, an item with 40 px of padding and one without get 120 and 80 px of 200. By the specification each would get 100.

Items of a flex box that share too much or too little space get whole units. The specification leaves the rounding open. In Chromium the last item takes its part first, rounded to 1/64 px with halves away from zero, then the one before it takes its part of what is left, and so on. The factors are numbers of 32 bits. This was found from recordings only: with it, all of 3,000 random rows and columns are exact, 900 shares on half a unit among them.

In random layouts all others are at most 1/64 px off. We have not found the reason for these. In 6,013 layouts up to 4 levels deep it was 133, and 863 were refused.

### Grids

`display: grid` follows [CSS Grid Layout Level 1](https://www.w3.org/TR/css-grid-1/), sections 7 to 12. Items without a line go into the next free place, row by row. More rows than named ones get their size from `grid-auto-rows`.

- **Shares are 32-bit numbers.** The size of one `fr` is rounded to one, and each track loses what is less than 1/64 px. So three tracks of `1fr` need not fill a grid of 100 px. We found this from recordings.
- **Rows can be computed twice.** Without a height, the rows give the grid its height. If they have a size in `fr` or `%`, or the gap between them is in `%`, also with a single row, they are then computed again with that height.
- **Columns can be computed twice.** Once the rows are known, an image or an `<svg>` that is itself an item can get another width from its height. Then the columns are computed once more, and after them the rows. The grid keeps the height that it had. From section 12.1, steps 3 and 4.
- **An `<svg>` is an item like an image**, also without a size of its own: with only a `viewBox` it is as wide as its area, and asks nothing of an `auto` column.
- **Known to differ:** an image with a width in %, in a flex box in a column as wide as its contents, such as `<div style="display: flex"><img style="width: 50%"></div>` in the columns `auto 1fr`. In 3 of 6,000 grids made for this, the column is half as wide in Chromium, and we know no rule for it. Such grids get the warning BV5013 if the row is as high as the image, and otherwise an error. The warning named all three, and three that were right.
- **Reported with BV2002:** names of lines and areas, `subgrid`, `masonry`, `fit-content()`, `auto-fill` and `auto-fit`, and `safe` and `unsafe`. `grid-auto-flow` other than `row` is reported too, and with BV2001 the shorthands `grid` and `grid-template`, and `grid-template-areas`.

## Text

Text goes into lines as in Chromium: breaks, kerning, line height, letter spacing and alignment, over any number of inline elements inside each other. The font must be loaded. The browser's own fonts are never used, because they differ between computers.

An image can be in a line too. It stands on the baseline with its lower margin edge, unless it has a `vertical-align`. A line may break before and after it, whatever is next to it. Only the narrowest width of a box counts quotes, opening brackets and fixed spaces together with the image after them. As in a browser, a line with nothing but an image is at least as high as a line of text, so it needs a loaded font too. An image with `display: block` does not. If an image in a line stands at the `top` or `bottom`, a border above or below an inline element in that line can make the line higher.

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

A block in an inline element, such as a `<div>` in a `<span>`, stands between the text before and after it, which goes into lines of its own. The inline element is then laid out like a block: `opacity` and `position: relative` hold for the text and the block. Its background and shadow are not drawn, because there is no line with it.

An element with `display: inline-block` or `inline-flex` goes into a line like an image, and lays out what is in it as a block or flex box does. Without a `width` it is as wide as its content, up to the width of the line. It stands on the baseline of its last line, or with `inline-flex` of its first one. With `overflow: hidden`, an `inline-block` stands on its lower margin edge. Unlike a plain inline element it can have a `transform`, so words that move one after the other need it. An absolute box in an inline element with `position: relative` refers to the padding box of that element, for example a line under a word.

An inline element can have a margin, a padding, a border, and `position: relative`. At the top and bottom they do not change the height of the line. Kerning stops at a side that has one of them, even if they add up to 0. An element over several lines has its left side on the first and its right side on the last. After a space at the end of a line, the right side needs no room.

With `white-space: pre` and `pre-wrap` all spaces stay, and a line feed ends the line. `pre-line` keeps only the line feeds. Text with `pre` breaks nowhere else. With `pre-wrap`, spaces that end a line hang over the edge of the box if they have no room there: they do not move centred text, but a background of an inline element goes on under them. An element that has only spaces in it makes a line, except in a flex box.

An absolute box among text never changes the lines. Without `left` and `right`, or without `top` and `bottom`, it goes where it would be without `position`:

- What was `inline`, `inline-block` or `inline-flex` goes to the place that the text has reached, at the top of its line.
- What was a block starts at the left edge, whatever `text-align` says. It is below the line if something comes before it on that line, and otherwise at its top.
- Of several such boxes between a block and the text after it, only the last one belongs to the line. The others are placed as if the line were empty. If all of this is in an inline element, every box belongs to the line.
- After spaces at the end of a text that `pre-wrap` keeps and that have no room, the box goes to an empty line below.

CSS 2.2, sections 10.3.7 and 10.6.4, leaves some of this to the browser. We found it from recordings, see `places-in-text.txt` below.

`text-transform` changes the letters before the glyphs and the line breaks are chosen, by the rules of the Unicode standard: `ß` becomes `SS`, and a capital sigma at the end of a word becomes `ς`. `capitalize` changes the first letter of each word, or leaves its first digit as it is: "don't 2nd e-mail v.two" becomes "Don't 2nd E-Mail V.Two". What is a word comes from recordings of Chromium. A word goes on in the next element, and also in an absolute box right after a letter.

These are refused with BV5001:

| Refused | What to do |
|---|---|
| A block in an inline element, if the first or last text of that element shares a line with something outside of it, or if the element has a margin, padding or border, text with a background, text in another font, size, line height or alignment than around it, or text with `white-space: pre-wrap` | Set `display: block` on the inline element, or put the text into an element of its own. |
| An empty block with a margin next to it in an inline element | Remove the empty block, or set `display: block` on the inline element. |
| An absolute box in an inline element with `position: relative` that has a block in it, if it also has text in it or beside it, or a margin at its start or end, or if it is empty | Set `display: block` on that element. |
| An image or inline block in text that wraps whose left and right margins are so far below 0 that it is narrower than nothing | Use larger margins, or `position: relative` to move it. |
| `vertical-align` on an inline element | Set `display: inline-block` too, or remove it. |
| `vertical-align` in % where `line-height` is `normal`, and `middle` with a font that does not state the height of a small x | Set `line-height`, or use a length. |
| Margin, padding or border on the left or right of an inline element, if a space, a `<br>` or an empty element comes next inside of it, or if the element is empty and next to a space or alone in a line | Move the space or `<br>` out of the element, or make it a flex item. |
| Margin, padding or border on the right of an inline element that ends with an absolute box, if the text before the box fits on the line but that side does not | Move the absolute box to the start of the element, or make more room. |
| Margin, padding or border of an inline element directly beside an absolute box, if the text is only as wide as its longest word, or if there is nothing else in the element | Give the text more room, or put the absolute box between two letters. |
| A negative margin of an empty inline element, or on the right of one that ends with a space or an image | Use a margin of 0 or more, or move the space out. |
| An absolute box in an inline element with `position: relative`, if that element is on several lines or starts with an element that has only a space in it. It is fine if the box has a `width` and `height` in `px` and none of `top`, `right`, `bottom` and `left`. | Set `display: inline-block` or `white-space: nowrap` on it. |
| `align-self` on an absolute box among text without `top` and `bottom` | Set `top` or `bottom`, or remove it. |
| An absolute box between a word and the space after it, if the line has no room for that space. At the end of the text and before a `<br>` it is fine. | Put the box before the word, or after the space. |
| `letter-spacing` so far below 0 that a letter would end before it starts, or so large that a letter would be 32,768 px wide or more. Chromium has limits of its own there, and then breaks lines in other places. Values that headings use, such as -0.05em, are fine. | Use a value nearer to 0. |
| `text-transform` in Turkish, Azerbaijani, Greek, Lithuanian and Dutch, which have rules of their own. `lang` says what language a text is in. | Write the text with the letters that it should have. |
| `text-transform` with letters other than those of European languages in Latin, Greek and Cyrillic script, such as phonetic signs, old Greek accents and `ℓ` | Write the text with the letters that it should have. |
| `white-space` on an inline element that differs from the text around it | Set it on the element around the whole text. |
| A tab or a carriage return in text with `white-space: pre` or `pre-wrap` | Write spaces instead. |
| With `white-space: pre-wrap`, spaces at the end of a line that go on in another element, if the last letter has kerning with a space and they have no room. Chromium leaves that kerning out in some of these lines. Of 2,400 layouts made for this, 910 are refused: 247 would be wrong, and 663 would be right. | Put the spaces into one element, remove them, or set `font-kerning: none`. |
| With `white-space: pre-wrap`, an absolute box between spaces that have no room on the line, or between them and a line feed or the end of an element | Put the box before the word, or remove the spaces. |
| A character for which we have not measured where Chromium breaks lines, for example Hebrew, Chinese and emoji. Known are Latin, Greek and Cyrillic letters, and the usual punctuation, currency signs, arrows and symbols. | Remove the character. |

One difference from Chromium is known that comes without a report:

- **Lines wider than 1,024 px.** Their width can be off by 1/64 px if its exact value lies in the middle between two 32-bit numbers. We chose 69,502 pieces of large text, most of them close to a rounding step, and 3 were off.

On 29 December 2026 we had compared about 90,000 layouts with Chrome Headless Shell 161.0.8219.4, most of them random. We know of no other in which text lies elsewhere. Many of them have lines that fit their box to 1/64 px. That does not prove that there is none.

Chromium itself does not always give the same answer. It remembers how it set the first text in a font, and a later one can differ from the same text on a fresh page. We compare with a fresh page. For some kerned glyphs before a space, `Range.getClientRects()` gives other places than the picture has, or leaves the glyph out. We follow the picture and the boxes.

## Painting

`paint` turns the page into a display list, in the order of CSS 2.2, appendix E. An element with a transform, a `filter`, a `backdrop-filter`, a mask or an opacity below 1 holds its layers together. That is so for an inline element with an opacity too: all of its lines are one group, painted after the text around it. If its own transform only scales it, `pure_scale` tells the drawing to put these layers together before a clip cuts them. A half turn is such a scale too, by -1. Lengths in `translate()` are added with 64 bits here and with 32 in Chromium, so `translate(0.1px) translate(0.2px) translate(-0.3px) scale(1.2)` is only a scale there and not here. At a clip between two pixels that was up to 60 of 255. Edges of boxes move to whole pixels, as in Chromium. A box of more than 4/64 px is at least one pixel wide and high.

`overflow: hidden` cuts off what is in a box, its own text too, but not its background, border and shadow. It cuts at whole pixels, but what does not reach into the box before its edges move is not drawn at all. So a box that starts at 0.6 px and is 0.2 px wide shows the second pixel of a photo in it, but no plain background that starts at the same place. A shadow, a gradient, an image and a border count with every pixel that they touch, and a single fill with the whole pixels that it fills. `Painter.is_seen` has the rule.

A background is left out if something opaque in the box covers it: an image, a colour or a gradient, at most four levels deep, that is not positioned, has no round corners and does not cut off its own content. An image in a line of text counts only if no inline element is around it. It is painted if the box has a shadow. A gradient ends inside the border. In a box with round corners, a colour with a gradient or a border that is not opaque is painted with square corners into a clip with the shape of the box, and so is the background of an image. The edges of such a box are lighter if it lies between two pixels.

An element with a transform has coordinates of its own, from the whole pixel on which it starts. If the transform only moves it, the fraction of a pixel counts too. If it scales in one direction, the fraction counts in the other one, but after a turn or a skew in none. A baseline moves to a whole pixel there, before the transform. A line with an image can start and have its baseline between two pixels. Then only its top is rounded before the transform, and the baseline keeps its distance from there. In an inline element that has a box of its own, for example because of its background or opacity, the baseline itself is rounded instead. After a scale or a move it is rounded again, in the drawing. Near half a pixel the 32-bit steps of Chromium decide to which side, and `Painter.matrix` repeats them.

**Known miss.** Near half a pixel, a scaled line can still be 1 px off for a frame, see "Lines between two rows" in [drawing.md](drawing.md#known-differences).

An inline element over several lines is painted like one long box that is cut into pieces, one for each line (`box-decoration-break: slice`, the only value). A gradient goes on from line to line, and only the first and last piece have the round corners, borders and shadows of the ends. If there is a shadow, a gradient or a round corner, the pieces are cut at whole pixels. `z-index` works with `position: relative`, and `overflow`, `transform` and sizes have no effect, as in CSS.

Clips, corners and scales still differ from Chromium in single pixels at edges. What the drawing itself does in another way is in [drawing.md](drawing.md#known-differences). Each number is the largest that we saw, of 255, on Linux arm64:

| Known difference | How far off |
|---|---|
| The edges of turned and skewed boxes | 43 |
| A diagonal gradient with two colours at the same place, if the centres of pixels lie exactly on the border between them. The last digit then decides which colour such a pixel has. Whether there are such pixels depends on the size of the box and on the angle, not on the percentage alone. In 108 gradients from black to white it was 146 pixels in 14 of them. In boxes of 100x100 and 120x80 it was up to 66 pixels. | as far as the two colours |
| Boxes with `overflow: hidden` inside each other, whose edges lie between two pixels | 45 |
| A round corner that `overflow: hidden` cuts through. A box that is 3 off without the cut was 32 off with it. | 38 |
| Round borders of 1 px, see "Rounded borders" in [drawing.md](drawing.md) | 100 |
| Round boxes with a colour under a translucent border or a gradient, at 14 px and a radius of 4 px | 47 |
| Round corners of an inline element over several lines with a gradient and a border | 109 |
| Round corners of images and of boxes with `overflow: hidden`, and all round corners under a scale. Where a border of the browser's own tiles goes through the corner it was 84. With the box moved by 30 px, off that border, the browser's pixel changed by 84 and was 1 off from ours. | 45 |
| A blurred shadow that is scaled, if one of its edges lies exactly between two pixels. The last digit then decides where Chromium ends it, so the same box can have another shadow at another place of the page, and its other edges can change too. **There is no warning for this.** We saw it in 1 of 71 shadows with a stretch of up to 4 to 1, in 42 pixels. | 153 |

What is laid out but cannot be painted exactly is refused with BV5010:

| Refused | What to do |
|---|---|
| Sides of a border with different colours, together with round corners, translucent colours, or a rotation, scale or skew of the element or of one around it | Use one colour. |
| Round corners on a border whose sides have different widths, or whose curves do not fit into the box | Use one width, and a smaller radius. |
| Content of a box with `overflow: hidden` that is thinner than half a pixel, if it has both a border and round corners, or if a box ends exactly at its edge under a scale or rotation | Round its size to whole pixels. |
| A gradient with a `background-size` that is not the whole box, with a `background-position` that moves it, or with `space` or `round`. In a box between two pixels a share such as `center` moves it too. Without a gradient none of them does anything. | Remove them, or put the gradient on an element of that size. |
| A background with `background-clip: text` | Remove it, and give the text a `color`. |
| A gradient under a translucent border | Make the border opaque, or put the gradient on an element inside. |
| A `filter`, a `backdrop-filter` or a mask on an inline element, also if nothing of it can be seen. | Make the element a flex item. |
| `blur()` or `drop-shadow()` on an element that is turned, skewed or mirrored, or in one | Put the turn on an element inside of the one with the filter. |
| `backdrop-filter` on an element that is scaled more in one direction than in the other, or in one. Of 37 random drawings, 30 were up to 110 of 255 off. | Use the same scale in both directions, or put it on an element inside of the one with the filter. |
| `backdrop-filter` on an element that is turned, skewed or mirrored, or in one | Put the turn on an element inside of the one with the filter. |
| `backdrop-filter` in an element with `blur()` or `drop-shadow()` | Put the element beside the one with the filter. |
| `backdrop-filter` together with `filter` or a mask on the same element | Put one of them on an element around it or in it. |
| An element that is scaled so far that it reaches more than 300 million pixels, a scale of more than 10 million, and a skew of 90 degrees. Chromium draws nothing from some size on, and we do not know the exact limit. | Use smaller scales. |
| An absolute box that reaches out of a box with `overflow: hidden`, from inside an element with an opacity between the two | Give the box with `overflow: hidden` a `position: relative`. |

Drawn with the warning BV5013:

| What | How far it can be off |
|---|---|
| An inline element over several lines with a shadow, or with a gradient and a border, with an edge between two pixels. Chromium shows a part of the shadow or gradient at the edges of its pieces. | 255, in one row or column of pixels |
| An inline element over several lines with a shadow that is moved both sideways and down, or that has a spread and is moved, if one of these lengths is not a whole number of pixels after all transforms. The corner between the box and the shadow is off. | 103, in a few pixels |
| An inline element over several lines with a shadow, a gradient or round corners that is turned or skewed. Its pieces are cut with smooth edges here. | not measured |
| An image with a width in % that a flex box or a grid stretches, in an item of a grid whose column is `auto` beside one in `fr`. [See below](#grids) | The column was half as wide in Chromium in 3 of 6,000 grids made for this. |
| A blurred shadow whose element is stretched by more than 4 to 1, with all transforms around it | In 121 shadows with stretches of 4.2 to 50 to 1, single pixels were up to 78 of 255 off, on Linux arm64. That was at 50 to 1, where the shadow ended in another place. |
| A border with a side that a scale makes thinner than one pixel, with all transforms around it | In 100 boxes with a scale between 0.1 and 0.8, 68 had pixels more than 2 steps of 255 off, and single ones were up to 198 off. That is 40 boxes on Linux arm64 and 60 on Linux x86-64. None of them was turned as well. In the 60 boxes of `one-way-borders.html`, whose sides have one width and all stay at least one pixel wide, the difference is at most 2. The warning also covers borders whose sides have different widths: 17 boxes on the two `border-widths` pages have it although their pixels stay within the limits. A side that is less than a millionth of a pixel too thin has no warning, because that can come from rounding. |
| Text or an image that is turned or skewed, in an element with an animation of `transform` or `opacity`. The transforms around it count too. | Letters and edges are softer or harder than in a browser. The SSIM of a line of text was down to 0.90. See [elements with an animation](#elements-with-an-animation). |
| A line of text that is scaled in height, in an element with an animation of `transform` or `opacity`, if its baseline lies exactly between two rows of pixels | The line can be one row higher or lower. See [elements with an animation](#elements-with-an-animation). |
| An element with a `will-change` that changes how it is drawn, [see below](#will-change), if it is turned, scaled or moved by a part of a pixel, also by an element around it. With `transform` and those like it, also one that starts or ends between two pixels, or has a box in it that does. | An edge can be up to a pixel elsewhere, so up to 255. For a text that is only moved by a part of a pixel it was 24, in up to 8 pixels. |
| A `filter` whose functions together make a difference between two colours more than 10 times stronger. `brightness(b)` counts `b` times, and `saturate(s)` `1.856 s - 0.856` times. Small differences between our picture and that of Chromium grow as well. The 10 is our own limit. | One of 400 random drawings has an SSIM of 0.9848, below our line of 0.985. Its filters count 24 times, and it is 7 of 255 off at most. |
| A scaled image that is the only thing in an element with `backdrop-filter`, or the only thing before it in the same group. A background behind the image is enough to end it. Chromium scales such an image in another way, and we did not find how. | A smooth image: up to 84 of 255 in single pixels, and up to 1.9 in the mean. An image of noise: up to 123, and up to 15 in the mean. The numbers are those of Linux x86-64, and arm64 has the same up to 1. In 106 small random cards that lie between two pixels, single pixels were up to 255 off, and the lowest SSIM was 0.781. |
| An element with `backdrop-filter`, if a box with `overflow: hidden` that lies between two pixels cuts off a part of it or of what is in it. We found the rules for most of these cases, but not for all. | In 340 random cards of 56 by 44 px on Linux x86-64, 18 have an SSIM below 0.99, with 0.966 as the lowest, and single pixels are up to 206 of 255 off. |
| An element with `backdrop-filter` that is scaled, with all transforms around it, if one of its edges lies between two pixels. **Most of them look right.** | In 540 random cards on Linux x86-64, 29 have an SSIM below 0.99, with 0.917 as the lowest, and single pixels are up to 255 of 255 off. Without a scale none of 548 such cards is below 0.994. |
| An upright clip whose edge rounding may move: `overflow: hidden`, the box of an `<svg>`, or a background, border or image that is cut off. Each transform around it adds to what rounding can change, so it is mostly for several transforms inside each other, also if they change nothing. One possible reason is an edge half way between two quarters of a pixel. | A straight edge can be up to a quarter of a pixel elsewhere. That changes what it covers of a pixel by up to 64 of 255. Drawings over each other, or two edges in one pixel, can make the difference larger. The curve of a round corner is not looked at. With very many transforms, or with sizes that an `f32` cannot hold, we cannot tell how far. This is a bound, so many clips with the warning are right. Of 3,601 edges in made-up cases that lay exactly half way between two quarters, 265 were wrong. See [the last digit of a clip](drawing.md#known-differences). |
| A line with a gradient around a `<rect>` in an `<svg>`, if an edge of the line lies between two pixels | The pixels along the edges. With lines in one colour they were 28 of 255 steps off at the median, and up to 224 if the drawing is stretched. Lines in one colour are drawn in another way and have no warning. See [lines around a rectangle](drawing.md#lines-around-a-rectangle). |
| An upright `<pattern>` that is not as large on the page as its small picture, if a column or a row of pixels lies exactly on one of that picture | A browser can take the pixels beside it, all along the line. Of 160 random patterns 9 had such a line. In 8 it was right, and in one 125 of its 240 pixels were up to 74 of 255 steps off. See [patterns](drawing.md#patterns). |
| A `<pattern>` with a side that is a whole number of pixels under a scale or a turn, but only after rounding, as 30 px at a scale of 0.9, or 30 px turned by 6 degrees. Not if it is upright at a scale of 1, 1.5 or 2, which has no rounding | A browser can repeat a picture that is one pixel larger. Of 80 recorded patterns 40 were of this kind. In 3 of them that was so, and up to a fifth of their pixels were up to 44 of 255 steps off. |
| A line with dashes in an `<svg>`, if a dash begins or ends somewhere along a curve or an arc | Most of these dashes are fine, some are not, and the warning does not mean that this one is wrong. A dash can sit a little further along the line than in a browser. See [the numbers](#dashes-on-curves). There is no warning if all of the curve is one dash, so also not for the last frame of a line that draws itself, and none for straight lines. |

The tests draw every page of `fixtures/layout` and compare it with the picture of Chromium: SSIM of at least 0.985 for the page and 0.95 for each line of text, and at most 2 of 255 in flat areas.

### `will-change`

It has an effect before anything changes. `pkg/scene/testdata/will-change.tsv` has what each property of Chromium 161.0.8219.4 does there on Linux x86-64, and the tests compare all of them:

- With `transform`, `translate`, `rotate`, `scale`, `perspective`, `transform-style`, `contain` or `offset` and its parts, a box is a stacking context, absolute boxes inside refer to it, and it is an `offsetParent`.
- With `clip-path`, `mask`, `isolation`, `mix-blend-mode`, `view-transition-name` and some with `-webkit-`, a box is a stacking context.
- With `opacity`, a box or an inline element is one.
- `filter`, `backdrop-filter` and `position` also change inline elements, and are refused with BV2002.
- All others do nothing.

The two properties are read, and then drawn like any other element. That is right for `isolation`: it changed no picture. With `will-change`, Chromium draws some elements in another way. `will-change-layers.tsv` has the 23 names out of 777 that change a picture, and `will-change-pictures.tsv` how much they do, with 600 boxes:

- **`opacity`, `mix-blend-mode`, `offset` and its parts, `translate`, `top`, `right`, `bottom`, `left` and `inset`:** on an element that is not turned or scaled and moved by whole pixels at most, 1 step of 255, and up to 13 in 3 pixels at round corners. That was measured with `opacity`. The others give the same picture as `opacity`, or as without `will-change`.
- **`transform`, `rotate`, `scale`, `perspective` and `transform-style`:** the same, as long as the element and all that is in it start and end on whole pixels.
- **Everything else is drawn with a warning,** see above.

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
- **`monospace`** is a font of the computer, so text in `code` or `pre` needs a `font-family` of its own.
- **`href`** may not be empty, or only spaces: such a link leads to the page itself. Chromium paints `href=""` as visited, in another colour. All other links are painted as not visited, also `#` and the page's own address. That was recorded in a browser started fresh, as for a render. One that has been to other pages before could paint links to them as visited.
- **An `h1` is as large in a `section`** as anywhere else. Chromium 161 does the same.
- **A `button`** has its text in the middle, in black Arial of 40/3 px, on a grey background, and `border-box`. Without a width it is only as wide as its contents, also with `display: block` or `flex`, unless it is stretched as a flex item. Contents that are lower than the button are in the middle of it, except with `display: flex`. All of this is as recorded.
  - The border that a browser gives it is reported with BV2002, so a button needs a `border` of its own, such as `none`. The reset sheets of Tailwind and others have one.
  - It starts as an `inline-block`, so it can stand in a line of text. It stands there on the baseline of its last text, also with `overflow: hidden`, and without anything that has a baseline on the lower edge of its content.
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

### Elements with an animation

While an animation of a style sheet changes `transform` or `opacity`, Chromium draws the element for itself and then puts that picture on the page. It stops at the end of the animation, also with `forwards`. We draw the element as if it stood still in that place. The table is read from recordings on Linux arm64, in which each element stands twice: once moved by an animation, once with the same transform standing still.

| In the element | Largest difference |
|---|---|
| Moved by whole pixels | Flat areas 2 steps of 255. A picture in it had single pixels up to 72 steps off. |
| Moved by part of a pixel, or scaled | Single pixels at edges up to 157 steps off. On those pages, lines of text had an SSIM of at least 0.9959 and the pages at least 0.9984. In small elements, the lowest line of text had 0.962. |
| Turned or skewed, with text or an image | **Warned.** 5 of 6 pages had a line of text under 0.95, the lowest 0.904. |
| Turned or skewed, without text or an image | Single pixels at edges up to 178 steps off |
| 4 or more translucent elements on each other | Flat areas up to 8 steps off on arm64, and 3 on x86-64 |

The pages for these lines had 1, 3 or 12 cards with text, a box inside and sometimes a picture. A skew was not recorded. It has the warning because we expect the same of it as of a turn. In small elements of 160 by 90 px with little contrast, edges count for more: a picture of nothing but such elements, between whole pixels and with a box inside, had an SSIM down to 0.93, and has no warning.

**A line between two rows.** In a scaled element with a running animation, a line of text whose baseline lies exactly between two rows of pixels can be one row higher or lower in Chromium. 62 of 384 such lines were, on Linux x86-64, and none of 1,920 others. That is **warned** about. The warning counts a line as exactly between two rows if it is less than 0.0001 px away, on pages up to 1024 px high. For higher pages it is 0.0002 px and more, which is computed and not recorded.

Each warning comes once, with the first frame, the number of frames and the element. **An inline element** is not moved by `transform`, and needs no warning. An element that is moved with `useCurrentFrame()` has no animation, so none of this happens to it.

`moves.jsonl` has 1,325 animations and styles with what Chromium computes at 1 to 16 times each: timing, easing, keyframes and pairs of values for 33 properties, sums, and unset variables. 1,191 of them give the same 11,745 values, and 134 are reported, because their transforms do not fit together or their pictures change. Both files with keyframes are from Chromium on arm64, and the same scripts gave the same files on x86-64.

`transitions.jsonl` has 1,690 changes of a style with the transitions that Chromium starts: all pairs of values for each property, and 700 random ones. `animations.tsv` has 330 values of `animation`. All 86 that move something are reported, and 24 others too, such as an animation that is already over.

## Sizes that a script asks for

`sizes_of` in `pkg/scene/src/sizes.blood` lays out a tree and answers what a script would read from its elements. All rules come from what Chromium 161.0.8219.4 gives on Linux x86-64 (`pkg/scene/testdata/sizes.txt`):

- `getBoundingClientRect()` is the border box after all transforms. For an inline element it is around all of its lines, and each line is transformed by itself.
- `offsetWidth` and `offsetHeight` are the exact size without transforms, rounded to whole pixels. The painted box can be one pixel wider or narrower, because painting rounds its two edges instead.
- `offsetLeft` and `offsetTop` count from inside the border of the `offsetParent`: the nearest element around it with a `position` or a `transform`. If that is an inline element, they count from the left of its first line and the top of all its lines, with its border.
- `clientLeft`, `clientTop`, `clientWidth` and `clientHeight` are for the box inside the border, and 0 for inline elements. So are the `contentRect` and the `borderBoxSize` of a `ResizeObserver`, which are not rounded.
- An element with `display: none`, or inside of one, has zeros.

`Sizes.visible` answers which part of an element the boxes around it leave over, as in the `intersectionRect` of an `IntersectionObserver` (`pkg/scene/testdata/visible.txt`). The edge of the page does not cut, because `rootMargin` can move it. Each box with `overflow: hidden` cuts with the inside of its border, without its round corners. Chromium differs from the specification in two points, and we follow Chromium:

- The specification cuts before each transform. Chromium puts the element and each clip on the page first, takes the upright rectangle around each, and cuts these. So more can be left than what one sees.
- Two clips that do not even touch leave the point at 0,0 of the page. An element that covers this point counts as touching it.

A transformed box starts at a whole pixel here, as it does when it is painted. If an element or a clip only just touches a clip after a transform, the 32-bit numbers of Chromium decide, and there is no answer.

There is no answer, but a reason, for every element in an `<svg>`, also for HTML in a `<foreignObject>`: that is not recorded. The `<svg>` itself has one. There is none either for a `<br>`, for an inline element with a block in it, and for what counts from such an element. If the layout reports an error, no element has an answer.
## Inline SVG

An `<svg>` is laid out like an `<img>`: as a flex item, as a block and as an absolute box. In a line of text it is reported, as images are. Rules and defaults come from [SVG 2](https://www.w3.org/TR/SVG2/).

| | Supported |
|---|---|
| Size of the `<svg>` | `width` and `height`, as numbers or in `px`, also from `style`, which wins. `viewBox`, placed in the middle (`xMidYMid meet`). If its width or height is 0, only the box of the `<svg>` is painted. A size can also be a percentage. If one is missing, it follows as in [the size of an `<svg>`](#the-size-of-an-svg). |
| Shapes that are drawn | `<path>`, `<rect>`, `<circle>`, `<ellipse>`, `<line>`, `<polyline>`, `<polygon>`, filled and with a `stroke`, each in one colour or with a gradient. `fill-rule`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray` and `stroke-dashoffset` count. |
| Read, but reported as soon as something of it would show (BV5010) | A `stroke` that is 1 px wide or thinner on the page, if a transform makes it wider in one direction than in the other. See [thin lines](drawing.md#thin-lines). A `<pattern>` as the `fill` of anything but a `<rect>` with square corners. |
| `<pattern>` | `fill="url(#id)"` on a `<rect>`, with `patternUnits="userSpaceOnUse"` and a size on the `<pattern>`. See [patterns](drawing.md#patterns). |
| `<linearGradient>`, `<radialGradient>` | As `fill` or `stroke` of every shape: `gradientUnits`, `gradientTransform`, `spreadMethod`, `x1` to `y2`, `cx`, `cy`, `r`, `fx`, `fy` and `fr`, as numbers or percentages. `<stop>` with `offset`, `stop-color` and `stop-opacity`. |
| `filter="url(#id)"` | On a shape, with a `<filter>` that has one `<feGaussianBlur>` with one `stdDeviation`, and `color-interpolation-filters="sRGB"`. `x`, `y`, `width`, `height` and `filterUnits` count. |
| `clip-path="url(#id)"` | On a shape or a `<g>`, with a `<clipPath>` in the same `<svg>` that has one `<rect>`, also with round corners, one `<circle>` or one `<ellipse>`. `clipPathUnits` counts, but `objectBoundingBox` only on a shape. |
| `<image>` | `href` or `xlink:href` with a file of the project, `x`, `y`, `width`, `height` and `preserveAspectRatio`, also with `slice`. A side that is not written follows from the file. `opacity`, `clip-path` and `transform` count. |
| `<text>`, `<tspan>` | With `x`, `y`, `dx` and `dy`, one length each, also in `em`. `font-family`, `font-size`, `font-style`, `font-weight`, `letter-spacing`, `text-anchor`, `dominant-baseline`, `fill` and `fill-opacity`, as attribute or in `style`. On the `<text>` also `opacity`, `transform` and `clip-path`. What the page says about its text, such as the font, `font-kerning` or `text-transform`, counts too. |
| `transform` as attribute | On `<g>` and all shapes: `translate`, `scale`, `rotate` (also around a point), `skewX`, `skewY` and `matrix`, with numbers without units, and several in a row. A shape that a transform makes flat is not drawn. Written wrong it is reported (BV3021), and a browser would leave it out. |
| Percentages on a `<rect>` | `x`, `y`, `width` and `height`, without `rx` and `ry`. They are parts of the `<svg>`, or of what its `viewBox` shows. On other shapes they are reported (BV3021). |
| Around shapes | `<g>`, and an `<svg>` with `overflow: visible` and at most `x` and `y`, which moves what is in it. Without `overflow: visible` it is reported (BV3020), since it would be cut off. With a `width`, `height` or `viewBox` it is reported too (BV3021). What is in `<defs>`, `<pattern>`, `<linearGradient>`, `<radialGradient>`, `<filter>`, `<clipPath>`, `<title>`, `<desc>` and `<metadata>` draws nothing by itself. |
| HTML | In a `<foreignObject>`, upright and scaled by the same number in both directions. See [HTML in an `<svg>`](svg.md#html-in-an-svg-foreignobject) for what is reported (BV3020). |
| As attribute or in `style`, on all of them | `fill`, `stroke`, `fill-opacity`, `stroke-opacity`, `stroke-width`, `color`, `opacity`, `display`, `fill-rule`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray`, `stroke-dashoffset` |

### The size of an `<svg>`

From SVG 2, section 8.12, and CSS 2.2, sections 10.3.2 and 10.6.2. What they leave open is recorded from Chromium on Linux x86-64, see `testdata/svg-sizes.txt`.

| What is given | What a side is that no style sets |
|---|---|
| `width` and `height` as lengths | That length. If the style sets one side and says `auto` for the other, the other follows by the ratio of the two attributes, also if `viewBox` has another one. |
| One of them, and a `viewBox` | The other one follows by the ratio of `viewBox`. |
| Only a `viewBox` | The width is that of the space around it, also as the start of a flex item, and the height follows. In a box that is as wide as its contents it asks for no width. |
| No `viewBox` | 300 px wide or 150 px high, without a ratio. |

If both sides are `auto`, and the `<svg>` has a ratio, each step is cut to 1/64 px: the width gives the height, and that height gives the width once more. So `<svg height="40" viewBox="0 0 13 70" style="height: auto">` is 474 by 2,557 units of 1/64 px, and not 475 by 2,560. We found this from recordings, `testdata/svg-grids.txt` among them.

`pointer-events` has no effect on the picture, on any element in an `<svg>`, as attribute or in `style`.

- An attribute loses against `style`. `fill` and the like are taken over from every element around the shape, those of HTML included, and `currentcolor` is taken over as the word.
- Animations (`<animate>`, `<animateTransform>`, `<animateMotion>`, `<set>`) are not played. They are reported with BV3020 inside of shapes and groups, also with `display: none`. In `<defs>` that is so for a `<style>` and for animations that name another element with `href`. Compositions get their movement from the frame number.
- **Style sheets.** Rules, custom properties and `<style>` count for the elements in an `<svg>` as for boxes. They win over an attribute such as `fill`, which has no specificity. A rule that would move, size, cut or filter a shape is reported (BV2001): those are drawn only from attributes. So are `r`, `cx`, `d` and the like in a rule, also with `initial`. An animation or a transition on a shape is reported too (BV2006, BV2007). HTML in a `<foreignObject>` gets its rules as any other HTML.
- Other elements are reported with BV3020, other attributes and lengths in other units with BV3021, other properties with BV2001. `transform` in `style` is one of them, except on the `<svg>` itself, and so is `transform-origin`.
- A `fill` or `stroke` with `url(#id)` takes the first element with this id. If there is none, or if it is neither a `<pattern>` nor a gradient, the colour behind the reference counts, as in `url(#id) red`. Without one the shape stays empty, as in a browser, and that gives a warning (BV3021). In Chromium the same happens with a `<pattern>` that has no size, no elements or `display: none`, and with a gradient that has `display: none`. A gradient without a `<stop>` draws nothing, also with a colour behind it. The 35 recorded cases are in `pkg/scene/testdata/pattern-links.txt`, from Linux x86-64.
- A `<pattern>` without `patternUnits="userSpaceOnUse"`, or with a `patternTransform`, a `viewBox`, a `href` or percentages, is reported when a shape uses it (BV3021). So is a pattern in a pattern, one in another `<svg>`, and one as a `stroke` (BV5010).
- **Gradients.** Without `gradientUnits` the numbers are parts of the box of the shape. That box is tight around its curves and leaves out the line. A shape without a width or a height has none, so there the colour behind the reference counts. With `userSpaceOnUse`, percentages are parts of the `<svg>` or of its `viewBox`. A `href` is reported (BV3021). A gradient can be in another `<svg>`, but not with such percentages or with `currentcolor` (BV5010). What the specification leaves open is recorded on Linux x86-64, in `pkg/scene/testdata/gradient-boxes.txt`. [Gradients of paths](drawing.md#gradients-of-paths) has the numbers for the drawing.
- A line with a gradient around a `<rect>` that lies between two pixels gives a warning (BV5013). A browser draws the edge of such a line in another way than we do. See [lines around a rectangle](drawing.md#lines-around-a-rectangle).
- **Blurs.** Without `color-interpolation-filters="sRGB"` a browser blurs in linearRGB. That gives other colours, also for a shape in one colour, so it is reported (BV5010). So is a `<filter>` with anything else in it, one on a turned shape, one in a `<pattern>`, and a function such as `blur(2px)` on a shape. A `filter` on a `<g>` and two different numbers in `stdDeviation` are reported with BV3021. A browser cuts the blur at the region of the `<filter>`, moved out to whole pixels, and does not cut the shape before. A `<filter>` that is empty hides the shape, and a reference to nothing leaves it as it is. The 120 blurs that show where the cut is are in `pkg/scene/testdata/shape-blurs.txt`, from Linux x86-64.
- **Clips.** Only the outline of the box in the `<clipPath>` counts, not its paint. Its edges between two pixels are those of a clip in CSS, see [clips](drawing.md#clips). Two shapes in a `<clipPath>`, a path, a clip that is turned or mirrored, one in a `<pattern>`, and functions such as `inset()` are reported (BV5010), and so is a `<text>` in it (BV3020) and a `clip-path` on the `<clipPath>` or in it (BV3021). A `<clipPath>` without a shape hides the element. A reference to nothing, to another element or to a `<clipPath>` with `display: none` cuts nothing. These rules are recorded in `pkg/scene/testdata/shape-clips.txt`, from Linux x86-64.
- **Pictures.** With `slice` a browser crops the file first and then draws that part once, so its edges are those of the place. An `<image>` without an address, or with a width or height of 0, draws nothing. A file that is not in the project is reported (BV5003), and so are an `<image>` in a `<pattern>` (BV5010), and percentages and a `filter` on it (BV3021). The rules are recorded in `pkg/scene/testdata/svg-images.txt`, from Linux x86-64.
- **Text.** It needs a loaded font, like all text (BV4004). White space becomes one space, and there is none at the start and the end. Each part with an `x` or a `y` has its own `text-anchor`, and kerning stops there. If the drawing is scaled, kerning also stops at every border of a `<tspan>`, as in Chromium. Letters are set at the size that the `viewBox` and the transforms in the `<svg>` give them, and their baseline lies on a whole pixel of the page. Transforms of CSS around the `<svg>` do not change the size at which they are set. Reported are a `stroke`, a gradient or a pattern on text, `opacity` on a `<tspan>`, a transform that stretches or skews text, and text in a `<pattern>` (BV5010), several numbers in one attribute, percentages, `rotate` and `textLength` (BV3021), and `<textPath>` (BV3020). The size after scaling is cut to 1/100 px, like every size. If it lies exactly on such a step, it can be 1/100 px off: in 1 of 366 random texts, whose first letter is 1/8 px away. The place of every letter in 400 random texts, of which 34 are reported, is in `pkg/scene/testdata/svg-texts.tsv`, from Linux x86-64, and single rules are in `svg-text-rules.txt` beside it.
- After a mistake in `d` or `points`, only what comes before it is drawn, as in a browser. That gives a warning (BV3022).
- The `<svg>` itself can have a padding, a border, a background, round corners and a shadow, like a `<div>`. The drawing is cut off inside of border and padding, also at round corners. `overflow: visible` on it is reported (BV5010). See [the box of an `<svg>`](drawing.md#the-box-of-an-svg).

### Dashes on curves

A browser takes a curve for a little shorter than it is, and we take its exact length. So the ends of our dashes can be at another place. Each row has random dashed curves and circles on Linux x86-64, compared with Chromium. The limit is an SSIM of 0.95.

| Dashes (seed) | Below the limit | Lowest SSIM |
|---|---|---|
| One dash from the start of the curve (6101) | 2 of 600 | 0.9005 |
| One dash that begins along the curve (6101) | 9 of 600 | 0.7468 |
| One dash along the curve, at least 8 px long (6103) | 7 of 1,000 | 0.9298 |
| Curves of 200 to 800 px, mostly with long dashes: 1 of 180 is shorter than 20 px (6102) | 0 of 180 | 0.9630 |
| Curves of 200 to 800 px, 147 of 300 dashes shorter than 20 px (6104) | 4 of 300 | 0.9066 |

So the size of the curve alone does not make it safe: the four in the last row are three circles and a quadratic curve with dashes of 10 to 17 px. We tried a border at a length of 8 px, and it did not hold. That is why the warning has no such border.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## The mouse

`:hover` never matches here. When Remotion renders on Linux x86-64, the browser has a mouse at 0,0, though nobody moves one. An element that covers the top left corner of the video is drawn with its `:hover` styles there. In 8 recorded runs a box in that corner had them in all 24 frames, and one in the centre never did. On macOS none has them, and `(hover: hover)` is false on Linux all the same. We do not copy this, and there is no report for it.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/64 px in a few of them, because Chromium rounds some places the other way. `flex-rounding.txt` has 300 rows and columns whose items share space, and all must be exact. All 100 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_grid_photos.mjs` records a page of photos and 300 random grids of items with images as large as the item: 179 are exact, 1 is 1/64 px off, and 121 are refused. In runs with 9,000 others none was wrong. All were recorded on Linux x86-64.

`record_grid.mjs` makes random grids. Five kinds are for all of a grid: sizes and shares, contents, items over several tracks, items with all kinds of styles, also with images, flex boxes and grids in them, and the same in tracks from `auto` to a fixed limit. `grid.txt` has 623 of them: 597 are exact in every box, 3 are at most 5/64 px off, and 23 are refused. In a run with 26,000, when we still refused more images, it was 24,843 exact, 241 off by 1/64 px, 11 by up to 5/64 px, and 905 refused, all with an image. `grid-moved.txt` has 60 more, with `position: relative` and shares in `left` and `top` on the items, and all are exact. In a run with 2,000 of that kind it was 1,697 exact, 2 off by up to 5/64 px, and 301 refused, all with an image. `grid-pressed.txt` has 85 with gaps in %, limits for the height and images that get their height from the grid: 75 are exact, and 10 are refused, 9 of which Chromium lays out in another way than we would. `grid-contained.txt` has 261 with a `container-type` on grids and items, some with lengths such as `cqw` and `cqh`: 216 are exact, and 45 are refused. In longer runs with 14,000, also from that time, it was 10,345 exact, 11 off by up to 5/64 px, and 3,644 refused. `grid-shared.txt` has 68 with tracks that the grid does not name, and too little space for all: 56 are exact, and the 12 that Chromium lays out in another way are refused. `capture_svg_grids.mjs` makes grids with an `<svg>` as an item. Of 3,000 as projects write them, 2,898 are drawn, all exact, and 102 are refused: 101 of these lie in a flex row and are as wide as their contents, or narrower than their `width`. Of 6,000 random ones, 5,746 are drawn: 5,713 exact, 31 off by 1/64 px and 2 by up to 4/64 px, and 254 are refused. The first 300 of each are in `svg-grids.txt`.  `record_grid_css.mjs` records what Chromium takes as a value of the grid properties. It has 961 values: every one that we read means the same to Chromium, and 99 that Chromium takes are refused. All of these were recorded on Linux x86-64.

`record_breaks.mjs` records where the browser breaks lines in 9,732 short texts: every kind of character next to every other one, every character we know between letters, numbers and spaces, signs before brackets and low quotes, and random ones. In 4,436 of them the first characters fit on the line, because a hyphen at the start of a line keeps what follows it. `record_text.mjs` makes random texts in random boxes, and records the boxes and the characters, place and width of every line. `text.txt` has 400 of them. `edges.txt` has 150 with elements that start and end with spaces, in boxes that are as wide as a part of their text or a few 1/64 px more or less. `spacing.txt` has 296 with letter spacing on texts such as "1 000" with a narrow space, over line breaks and elements. `fits.txt` has layouts where 1/64 px decides whether a line fits. `inside.txt` has absolute boxes among text that wraps. `inline.txt` has 620 with images in the lines: every `vertical-align` we read, also on a `<br>`, where it changes nothing, and breaks around images, in boxes from the narrowest to the widest width that changes something. `boxes-in-text.txt` has 296 with margins, paddings, borders and `position: relative` on inline elements. `inline-blocks.txt` has 300 with `inline-block` and `inline-flex` in the lines, inside each other and in flex boxes; three of them have something else that we report. `boxes-in-words.txt` has 100 with absolute boxes in inline elements with `position: relative`. `places-in-text.txt` has 600 with absolute boxes whose place depends on the text, from `make_places.mjs`. 63 of them have something that we report, and one is off by up to 1/32 px. `spaces.txt` has 1,031 with spaces and line feeds that `white-space` keeps; 62 of them have something that we report, and 54 are off by up to 1/32 px. `content-sizes.txt` has 478 with a `width` or `height` such as `fit-content`, in blocks, flex boxes, lines of text and absolute boxes; five of them have something else that we report. `cases.tsv` has 1,978 texts and 6,162 small pages with `text-transform`. `lines.txt` has the shortest layouts we found that go wrong without one of our rules.

`page.txt` has 454 layouts of what can be outermost in a composition, inside elements with the styles that we recorded from the page of a video. It was recorded on Linux x86-64, and the same script gave the same file on arm64. Twelve more boxes in the tests come from that page itself.

`record_tags.mjs` records every computed value of about 110 tags that differs from that of a `<span>`, also in parents of 25 different weights, with styles of their own, with attributes such as `href`, and lists in each other. Each tag must have exactly these values or be refused. `tags.txt` has 360 layouts with the tags above: chosen ones, such as headings in two sections, margins that touch and flex items, and random ones. All of them match. `lists.txt` has 400 with lists without markers, links and italic and small text. Its italic font is another one, so that a wrong choice shows.

`buttons.txt` has 292 layouts like those of `words.txt`, but about half of the elements are buttons. `labels.txt` has 300 like those of `text.txt` with text in buttons.

`record_lists.mjs` records what `list-style` and its parts mean with every pair of 30 words and other pieces, and with random longer values. `record_links.mjs` records which of 48 values of `href` are painted as visited, on five page addresses. `record_kerning.mjs` records whether two letters are kerned where the font size changes between them: only if both sizes are the same 32-bit number. All three were recorded on Linux x86-64, and the same scripts gave the same files on arm64.

`words.txt` comes from the same script as `text.txt`. Its layouts also have every other word and spelling that the tables above list and that can move a box, such as `normal`, `em`, one to four values, or the parts of a border.

`record_hints.mjs` records the computed width of an `<img>` for 249 values of `width`, most of them random characters, and with styles against them. All agree. The tests use the same answers for `height`.

`ratios.txt` has 417 layouts like those of `flex.txt`, where almost half of the elements have an `aspect-ratio`. 58 of them are refused, 353 are exact, and 6 are 1/64 or 1/32 px off. In longer runs of the same script with other seeds, about 15,000 layouts, 1,791 were refused. One was wrong by 3/64 px: a width was 1/64 px off, and the ratio made more of it.

`containers.txt` has 450 more, where almost half of the elements have a `container-type`, and first a box of each type in 50 places. 85 are refused, 361 are exact, and 4 are 1/64 or 1/32 px off. In longer runs with other seeds, 7,600 layouts, 1,623 were refused and no other one was more than 1/32 px off.

`clips.tsv` has 360 shapes, with what a click on points 3 px apart hits, and 400 shapes between two keyframes. All are as in Chrome. A click counts for a whole pixel, so points less than 0.8 px from an edge are left out.

`record_keywords.mjs` records what `inherit`, `initial`, `unset` and `revert` change in an element, for 73 properties and six tags, and what short and logical names such as `place-items` and `margin-inline` do with random values. All of them match. `places.txt` has 210 layouts for the ways in which `justify-items` and `justify-self` could move a box. The 94 that we refuse include all in which one moves, and those with `baseline`, which is not read.

`record_values.mjs` puts sums together, right and wrong ones, and records whether the browser takes them and what they give in 25 properties. `sums.txt` has layouts like those of `words.txt` with about half of the lengths as sums, and before them 640 lengths that end on a whole 1/64 px, where the last bit decides. Another 3,000 such layouts were compared once: two boxes in them were off by more than 1/64 px, one by 1/32 px, and the other showed a rule for `0%` that is in the code now.
`sizes.txt` has 150 layouts by `record_sizes.mjs`, with what a script reads from each of their elements. 12 of them have something that we report, and 51 of the other elements have no answer. The remaining 1,697 have the same whole numbers, and the others differ by at most a millionth of the largest number in the rectangle, because Chromium rounds transforms to 32 bits on the way.

`visible.txt` has 151 more, where many boxes clip and some clips lie apart. 11 of them have something that we report, and 36 of the other elements have no answer. The remaining 1,471 match, and 392 of these have nothing left. In 3,000 others with another seed, 32,290 elements matched and none differed.

`reduced.txt` holds small layouts that once differed. Each has to match now, or be refused.

Longer runs with other seeds look for more. The last ones had no layout in 100,000 that differed without a report. To make such a run, record more layouts over one of the files, for example 20,000 with seed 7, up to 4 levels deep:

```
node pkg/scene/testdata/record_boxes.mjs flex 7 20000 4 > pkg/scene/testdata/flex.txt
blood test -k "random flex"
git checkout pkg/scene/testdata/flex.txt
```

The test stops at the first layout that is off by more than 1/64 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
