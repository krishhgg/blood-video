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

- `vertical-align` on an element that is not in a line of text: a block, a flex item or an absolute one. Reset sheets set it on every picture, together with `display: block`. In a line it moves images and inline blocks.

`check_unseen.mjs` compares pictures with and without each of the last three.

Reading a value does not mean that it can be laid out or drawn. Layout and drawing report their own limits.

## Values

| Kind | Supported |
|---|---|
| Lengths | `px`, `em`, `rem`, `%` and `0`, up to 10,000,000 px. `rem` is 16 px, or the `font-size` that a style sheet gives `html`. |
| Lengths of the view | `vw`, `vh`, `vmin`, `vmax`, `vi`, `vb`, and the same with `s`, `l` or `d` before them. The view is the size of the composition. A scale does not change it. |
| Sums | `calc()`, `min()`, `max()` and `clamp()` wherever a length or `%` is allowed, and `calc()` with plain numbers for `line-height` |
| Angles | `deg`, `turn`, `rad`, `grad` and `0` |
| Colours | names, `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `color-mix()`, relative colours such as `oklch(from red l c h)`, `transparent`, `currentcolor`. See [Colours](#colours) |

`var()` works in every value, see [Custom properties](style-sheets.md#custom-properties). Not supported anywhere: `env()`, `attr()` and escapes. `!important` works in a style sheet. React drops it in an inline style. For `hsl()` with a saturation or lightness above 100% see [Colours](#colours). A few other `hsl()` colours differ from Chromium by 1 of 255 in a channel, where the exact value lies halfway between two.

Sums follow CSS Values and Units 4, section 10: `+` and `-` need a space on both sides, one factor of `*` and the right side of `/` must be a number, and sums can be inside each other, up to 32 levels. A result below 0 counts as 0 where no negative length is allowed. Where no `%` is allowed, as in `border` and `box-shadow`, a sum with one is wrong, also `max(0%, 12px)`. The last 1/64 px is as in Chromium, which rounds a `%` alone, a `%` with a length, and `line-height` each in its own way. `testdata/sums.txt` and `testdata/values.tsv` have the recordings.

These sums work in a browser, but are reported here: a division by 0 or by a length, a result that is infinite (except for a radius, as in `calc(infinity * 1px)`), `NaN`, `pi`, `e`, `none` in `clamp()`, other functions such as `round()`, a missing `)` at the end, and `calc()` for other numbers, such as `opacity` and `flex-grow`. So are sums where `min()`, `max()` or `clamp()` with a `%` meets a second `%`, except for plain ones such as `max(10%, 20%)`, or is multiplied by 0. A sum that gets too large on the way is reported too. Large numbers that cancel each other out are not reported, and the small ones beside them can lose digits.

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

New forms work wherever a colour is allowed, except in a gradient. The formulas are those of [CSS Color 4](https://www.w3.org/TR/css-color-4/), in the text of 17 December 2026, and of [CSS Color 5](https://www.w3.org/TR/css-color-5/). Colours outside of sRGB are cut channel by channel, as Chromium does. A colour keeps its numbers until it is painted, so `currentcolor` inside of `color-mix()` is exact, also the fractions of `rgb(100.4 20.2 0)` and the hue of a grey in `hsl()`.

These are reported:

| What | Why |
|---|---|
| A gradient with a colour in a new form: `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `color-mix()`, a relative colour, or one with `none` | A browser mixes the whole gradient in Oklab then, and we only mix in sRGB. This includes `currentcolor` if the text has such a colour. [Color Space for Interpolation](https://www.w3.org/TR/css-color-4/#interpolation-space) does not count `currentcolor` as a new form, but Chromium 161 gives the pixels of the colour that it stands for. `gradient-colors.tsv` has them for eight colours. |
| A colour outside of sRGB with an alpha, if a channel is more than 1 of 255 too bright. Example: `violet-500` of Tailwind at 95% | Chromium paints it brighter than the alpha allows. The display list cannot say this yet. Without the alpha, the colour works. |
| A grey from another space, mixed in or taken apart as `hsl` or `hwb` | The hue that Chromium finds there comes from rounding. The same holds for a saturation next to white or black. |
| A colour made in `lch`, `oklch`, `hsl`, `hwb` or `a98-rgb` from another space, if a small error can be seen in the result. Examples: a colour that is nearly grey mixed with a strong one, two hues that are almost opposite, `calc()` with `h` near 0 or 360, `color-mix(in a98-rgb, red, white)` | The numbers of Chromium are not exact, and in these spaces a small error can make a large difference. See below. |
| A grey of `a98-rgb` in `oklch` | From 0.7 on it has a hue in Chromium, which turns the mix. |
| A colour that is nearly a grey, as a part of a mix in `lch` or `oklch` or taken apart there: a chroma above 0.0015 and below 0.25 in `lch`, above 0.000004 and below 0.001 in `oklch` | Up to the lower limits [the sample code of CSS Color 4](https://www.w3.org/TR/css-color-4/#color-conversion-code) calls it a grey, which has no hue. The upper limits are our own. Between them we do not know what Chromium does. No colour with whole channels from 0 to 255 lies there. |
| `color-mix()` without `in` and a space, or with more or less than two colours, and `light-dark()`, `contrast-color()`, system colours | Not built. |
| `hwb()` with a share above 100% | We have not recorded where Chromium limits it. |
| `inherit` for a background, border or shadow with `currentcolor` inside of another colour, if the text colours differ | It would be another colour in the child. |

Where the standard leaves something open, or Chromium 161 does something else, we follow the recording. These cases are at the end of `testdata/colors.tsv`, recorded on Linux x86-64:

| What | Recorded | What it rules out |
|---|---|---|
| `rec2020` has the curve of ITU-R BT.2020-2, table 4 | eight greys. 0.02, 0.1 and 0.5 are painted as 14, 41 and 139 | the power of 2.4 in [The Predefined ITU-R BT.2020-2 Color Space](https://www.w3.org/TR/css-color-4/#predefined-rec2020): 0, 13 and 120 |
| `prophoto-rgb` is a power of 1.8 all the way | eight greys. 0.01, 0.015, 0.02 and 0.025 are painted as 1, 2, 3 and 4 | the straight piece near black in [The Predefined ProPhoto RGB Color Space](https://www.w3.org/TR/css-color-4/#predefined-prophoto-rgb): 2, 3, 4 and 5 |
| `rgb()` keeps its fractions inside of another colour and in `currentcolor` | `calc(r * 2.5)` of 100.4 is painted as 251, twice, and one mix | rounding to whole numbers first, which gives 250 |
| The lightness of a mix is cut to 100% before the division by alpha | two mixes that are half or nearly clear | cutting it at the end |
| A mix in `hsl` or `hwb` keeps its hue for the next mix, also if it is a grey or clear | three mixes of mixes, and a black with a hue as the text colour | going through sRGB, where the hue gets lost |
| A share above 100% in `hsl()` counts as it is, and only the channels are cut. With commas it is limited to 100% first, but not if one of the two shares has `min()`, `max()` or `clamp()` | 1,013 colours in `hsl.tsv` | one rule for all forms |
| Without commas it is limited too if a script sets the colour as the whole value of one property, as React does with an inline style, and it is written plainly: `hsl` in small letters, two percentages, no `+`, exponent, sum or comment, and an alpha without `%` and without white space after it. Not in a style sheet, a shorthand, a gradient or behind `var()` | the same colours, each in both ways, and 39 properties in `hsl-properties.tsv` | the same colour for `hsl(90 150% 40%)` in a style sheet and in an inline style |
| An alpha that is missing on both sides stays missing if the percentages are less than 100% together | one mix of mixes | an alpha of 0 |

**Errors that can be seen.** For the spaces above we take the error that Chromium's own numbers can have, make the colour with both ends of it, and report it if one of the results differs from ours by more than 1 of 255. The size of the error is the largest one seen, not a proven bound. `record_hues.mjs` recorded what Chromium itself finds in `oklch`, `lch`, `srgb` and `a98-rgb` for 13,000 colours. All of it fits if X, Y and Z are off by up to 0.0001 of the largest of them, or 0.00025 for a colour from `a98-rgb`, with small amounts more for the curves. Checked afterwards with 9,800 other colours: all were within these limits. `hues.tsv` has 1,226 colours.

`record_colors.mjs` records the pixels that Chromium paints on white and on black, for random colours and for the cases in the table. `colors.tsv` has 1,500 random ones and 50 that were chosen. The rules were made with 13 other sets. After that, 80,000 new ones from Linux x86-64: 76,438 are within 1 of 255, none differs by more, and 3,562 are reported. Of these, 3,028 are too bright for their alpha, 364 are greys, and 170 are reported because of the errors. Ours would have been right for 158 of the 170 and wrong for 12.

## Properties

| Property | Values |
|---|---|
| `display` | `none`, `block`, `inline`, `flex`, `inline-block`, `inline-flex`, and `list-item`, which is a block with a marker, see `list-style` |
| `list-style`, `list-style-type`, `list-style-image` | `none`. With another type, or `url("…")` in quotes, the marker is reported with BV5001 at each list item. |
| `appearance` | `none`, `auto`, `button`. It does nothing: only the browser's own look of a form control depends on it, and that is reported, see [Tags](#tags). |
| `position` | `static`, `relative`, `absolute` |
| `top`, `right`, `bottom`, `left`, `inset`, `margin` and its sides, and `inset-` and `margin-` with `block`, `inline`, `block-start` and so on | length, `%`, `auto` |
| `padding` and its sides, and `padding-block`, `padding-inline` and their `-start` and `-end` | length, `%` |
| `width`, `height`, and as `inline-size`, `block-size` | length, `%`, `auto`, `min-content`, `max-content`, `fit-content` |
| `min-width`, `min-height`, and as `min-inline-size`, `min-block-size` | length, `%`, `auto` |
| `max-width`, `max-height`, `max-inline-size`, `max-block-size` | length, `%`, `none` |
| `box-sizing` | `border-box`, which every element starts with, and `content-box` |
| `border`, its sides, and `-width`, `-style`, `-color` of each | styles `solid`, `none`, `hidden` |
| `border-radius` and its corners | length, `%`, two radii with `/`, and an infinite radius. We draw 10,000,000 px for an infinite one. That is our own number. It does not change the shape if the other corners are infinite too, or 0. Next to any other radius, also a finite one of that size, an infinite one is reported. |
| `overflow` | `visible`, `hidden`. An image without `overflow` cuts off what `object-fit` moves out of its content box, and with `visible` it shows it, also at round corners. |
| `z-index` | `auto`, integer |
| `flex-direction`, `flex-wrap`, `flex-grow`, `flex-shrink`, `flex-basis`, `flex`, `flex-flow` | all but content sizes such as `max-content` |
| `gap`, `row-gap`, `column-gap` | length, `%`, `normal` |
| `justify-content`, `align-content` | `normal`, `flex-start`, `flex-end`, `center`, `stretch`, `space-between`, `space-around`, `space-evenly` |
| `align-items`, `align-self` | `normal`, `stretch`, `flex-start`, `flex-end`, `center`, `baseline`, and `auto` for `align-self` |
| `justify-items`, `justify-self` | the same words, where they change nothing, as in a flex box |
| `place-content`, `place-items`, `place-self` | one or two of the words for `align-` and `justify-` |
| `background-color`, `background-image`, `background` | one colour, or one `linear-gradient()` without colour hints |
| `box-shadow` | any number of outer shadows |
| `opacity` | number, `%` |
| `transform` | `none`, `translate`, `scale`, `rotate`, `skew` with their X, Y and `rotateZ` forms, `matrix` |
| | `translateZ(0)` and `translate3d(x, y, 0)`, where the element is moved by whole pixels only, with all transforms around it. Elsewhere they are reported: Chromium paints such an element first and moves its pixels then, so that edges and letters look different. Another depth than 0 is reported too. |
| `translate`, `rotate`, `scale` | `none`, one or two values, and a third one that does nothing: a depth of 0 or a factor of 1. `rotate` only around the z axis. They count in this order, before `transform`. |
| `transform-origin` | one or two values, and a third one that is 0, such as `50% 50% 0`. Another depth is reported. |
| `object-fit` | `fill`, `contain`, `cover`, `none`, `scale-down` |
| `object-position` | one or two values. Chromium also takes four, such as `right 10px bottom 20px`. |
| `color` | colour |
| `font` | optional weight and `italic`, `font-size`, optional `/` with `line-height`, then `font-family`. Not `oblique`, `small-caps`, `condensed` and the like, and no font of the system such as `caption`. It sets `font-kerning` back to `auto`. |
| `font-family` | list of names. `inherit`, `initial`, `unset`, `revert` and the like need quotes to be a name. |
| `font-size` | length, `%`, `smaller`, `larger` |
| `font-style` | `normal`, `italic` |
| `font-weight` | `normal`, `bold`, `bolder`, `lighter`, whole numbers from 1 to 1000 |
| `font-kerning` | `auto`, `normal`, `none` |
| `line-height` | `normal`, number, length, `%` |
| `letter-spacing` | `normal`, length (a `%` is reported) |
| `text-align` | `left`, `right`, `center`, `start`, `end` |
| `text-transform` | `none`, `uppercase`, `lowercase`, `capitalize` |
| `white-space` | `normal`, `nowrap`, `pre`, `pre-wrap`, `pre-line` |
| `vertical-align` | `baseline`, `middle`, `super`, `sub`, `text-top`, `text-bottom`, `top`, `bottom`, length, `%`. Only for images, `inline-block` and `inline-flex` in a line of text. On a `<br>` it changes nothing. |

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
| A height in %, if the parent is a flex item that takes its height from its contents, both heights come out the same, and the margin of the last child reaches the lower edge | Remove the height, or the margin. |
| `align-self` on an absolute box with both `top` and `bottom` that is longer than the space between them | Remove `align-self`, `top` or `bottom`. |
| `align-content` on an element that is not a flex box | Add `display: flex`, or remove it. |
| `justify-items` on an element that is not a flex box, and `justify-self` on a box in one, or on an absolute box with both `left` and `right`, or with neither outside of a flex box. `place-items` and `place-self` set them too. `normal`, `stretch` and `auto` are fine. A few of these would change nothing, and are refused all the same. | Add `display: flex`, or use margins. |
| Boxes that reach further than 33,554,431 px, alone or in a row. Chromium cuts off every sum there. Sizes, margins, gaps, padding and borders count without their sign, so a few layouts that would fit are refused too. | Use smaller lengths. |

Two results differ from what one may expect, and follow Chromium:

- An absolute image between `top` and `bottom` keeps its shape with `align-self: normal`, and `stretch` stretches it. For all other boxes the two words are the same.
- `flex: 1 1 0px` does not always give equal widths. With `border-box`, an item with 40 px of padding and one without get 120 and 80 px of 200. By the specification each would get 100.

Items of a flex box that share too much or too little space get whole units. The specification leaves the rounding open. In Chromium the last item takes its part first, rounded to 1/64 px with halves away from zero, then the one before it takes its part of what is left, and so on. The factors are numbers of 32 bits. This was found from recordings only: with it, all of 3,000 random rows and columns are exact, 900 shares on half a unit among them.

In random layouts all others are at most 1/64 px off. We have not found the reason for these. In 6,013 layouts up to 4 levels deep it was 133, and 863 were refused.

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

`text-transform` changes the letters before the glyphs and the line breaks are chosen, by the rules of the Unicode standard: `ß` becomes `SS`, and a capital sigma at the end of a word becomes `ς`. `capitalize` changes the first letter of each word, or leaves its first digit as it is: "don't 2nd e-mail v.two" becomes "Don't 2nd E-Mail V.Two". What is a word comes from recordings of Chromium. A word goes on in the next element, and also in an absolute box right after a letter.

These are refused with BV5001:

| Refused | What to do |
|---|---|
| A block in an inline element, if the first or last text of that element shares a line with something outside of it, or if the element has a margin, padding or border, text with a background, text in another font, size, line height or alignment than around it, or text with `white-space: pre-wrap` | Set `display: block` on the inline element, or put the text into an element of its own. |
| An empty block with a margin next to it in an inline element | Remove the empty block, or set `display: block` on the inline element. |
| An absolute box in an inline element with `position: relative` that has a block in it, if it also has text in it or beside it, or a margin at its start or end, or if it is empty | Set `display: block` on that element. |
| An image or inline block in text that wraps whose left and right margins are so far below 0 that it is narrower than nothing | Use larger margins, or `position: relative` to move it. |
| An absolute box without `top` and `bottom`, or without `left` and `right`, that shares a line with text on the other side of the start or end of an inline element with a block in it. It is drawn if the text comes after the box and is at the left, or if the box is a block and the text comes before it. | Set `top` or `bottom`, and `left` or `right`. |
| `vertical-align` on an inline element, unless there is only a block in it. Then only a value other than `baseline`, `top` and `bottom` is an error, and only if the element starts or ends on a line with something outside of it. | Set `display: inline-block` too, or remove it. If there is a block in it, set `display: block` instead. |
| `vertical-align` in % where `line-height` is `normal`, and `middle` with a font that does not state the height of a small x | Set `line-height`, or use a length. |
| Margin, padding or border on the left or right of an inline element, if a space, a `<br>` or an empty element comes next inside of it, or if the element is empty and next to a space or alone in a line | Move the space or `<br>` out of the element, or make it a flex item. |
| Margin, padding or border on the right of an inline element that ends with an absolute box, if the text before the box fits on the line but that side does not | Move the absolute box to the start of the element, or make more room. |
| Margin, padding or border of an inline element directly beside an absolute box, if the text is only as wide as its longest word, or if there is nothing else in the element | Give the text more room, or put the absolute box between two letters. |
| A negative margin of an empty inline element, or on the right of one that ends with a space or an image | Use a margin of 0 or more, or move the space out. |
| An absolute box in an inline element with `position: relative`, if that element is on several lines or starts with an element that has only a space in it | Set `display: inline-block` or `white-space: nowrap` on it. |
| An absolute box among text without `top` and `bottom`, or without `left` and `right`, because its place depends on the text | Set one of each. |
| An absolute box between a word and the space after it, if the line has no room for that space. At the end of the text and before a `<br>` it is fine. | Put the box before the word, or after the space. |
| `letter-spacing` so far below 0 that a letter would end before it starts, or so large that a letter would be 32,768 px wide or more. Chromium has limits of its own there, and then breaks lines in other places. Values that headings use, such as -0.05em, are fine. | Use a value nearer to 0. |
| `text-transform` in Turkish, Azerbaijani, Greek, Lithuanian and Dutch, which have rules of their own. `lang` says what language a text is in, also as `tr_TR`. | Write the text with the letters that it should have. |
| `text-transform` with letters other than those of European languages in Latin, Greek and Cyrillic script, such as Armenian, Georgian, phonetic signs, old Greek accents and `ℓ`. `uppercase` leaves characters without a case as they are, so Chinese and Hebrew text is supported there. `capitalize` does not know where their words start and refuses most scripts without a case, some signs such as `֊`, and a skin tone that is not after an emoji | Write the text with the letters that it should have. |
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

`paint` turns the page into a display list, in the order of CSS 2.2, appendix E. An element with a transform or an opacity below 1 holds its layers together. That is so for an inline element with an opacity too: all of its lines are one group, painted after the text around it. If its own transform only scales it, `pure_scale` tells the drawing to put these layers together before a clip cuts them. A half turn is such a scale too, by -1. Lengths in `translate()` are added with 64 bits here and with 32 in Chromium, so `translate(0.1px) translate(0.2px) translate(-0.3px) scale(1.2)` is only a scale there and not here. At a clip between two pixels that was up to 60 of 255. Edges of boxes move to whole pixels, as in Chromium. A box of more than 4/64 px is at least one pixel wide and high.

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
| Round corners of an inline element over several lines with a gradient and a border. In 173 new elements on whole pixels it was up to 101. The largest difference of each was 55 in the middle, and more than 72 in 20. With square corners it was at most 1 in 180. | 109 |
| Round corners of an inline element on one line with a gradient and a border. In 240 elements the largest difference of each was 55 in the middle, and more than 72 in 41. | 116 |
| Round corners of images and of boxes with `overflow: hidden`, and all round corners under a scale. Where a border of the browser's own tiles goes through the corner it was 84. With the box moved by 30 px, off that border, the browser's pixel changed by 84 and was 1 off from ours. | 45 |
| A blurred shadow that is scaled, if one of its edges lies exactly between two pixels. The last digit then decides where Chromium ends it, so the same box can have another shadow at another place of the page, and its other edges can change too. **There is no warning for this.** We saw it in 1 of 71 shadows with a stretch of up to 4 to 1, in 42 pixels. | 153 |

What is laid out but cannot be painted exactly is refused with BV5010:

| Refused | What to do |
|---|---|
| Sides of a border with different colours, together with round corners, translucent colours, or a rotation, scale or skew of the element or of one around it | Use one colour. |
| Round corners on a border whose sides have different widths, or whose curves do not fit into the box | Use one width, and a smaller radius. |
| Content of a box with `overflow: hidden` that is thinner than half a pixel, if it has both a border and round corners, or if a box ends exactly at its edge under a scale or rotation | Round its size to whole pixels. |
| A gradient under a translucent border | Make the border opaque, or put the gradient on an element inside. |
| An element that is scaled so far that it reaches more than 300 million pixels, a scale of more than 10 million, and a skew of 90 degrees. Chromium draws nothing from some size on, and we do not know the exact limit. | Use smaller scales. |
| A character that is a picture in colour, if it is mirrored to the side, stretched or skewed. 7 of 32 recorded rows were too far off, see [fonts.md](fonts.md#colour-pictures-of-glyphs). | Use an image instead of the character. |
| An absolute box that reaches out of a box with `overflow: hidden`, from inside an element with an opacity between the two | Give the box with `overflow: hidden` a `position: relative`. |

Drawn with the warning BV5013. Several rows are about an element that an animation moves. That is also so during the delay of the animation and while `forwards` holds it, because Chromium draws the element for itself then too. The same rows count if an animation changes only its `opacity` and its own transform turns it or puts it between two pixels, except those about edges on the same line and about scales. On Linux arm64 a line of 1 px with `translateY(0.5px)` in an element at `translate(3.3px, 2.6px)` had an SSIM of 0.929 in the worst 32 by 32 pixels during the delay, and 0.933 while the opacity changed. A border had 0.975 there. Of 9 scenes with text at 3, 17 and 30 degrees and an animated `opacity`, 7 were below 0.97 against Chromium, the lowest at 0.851.

| What | How far it can be off |
|---|---|
| An inline element that is a block tag, such as a `<div>` with `display: inline`, or has a `dir`, if there is something beside it in the text or a line feed. Chromium sets its text apart: it does not kern across its start and end. The HTML standard gives these elements `unicode-bidi: isolate` (15.3.3). | In 800 random layouts 428 had the warning. 66 of them differed, 35 by less than 2 px. In the others the difference adds up, or a line breaks at another place or has another height. All 372 without the warning were exact. |
| An inline element over several lines with a shadow, or with a gradient and a border, with an edge between two pixels. Chromium shows a part of the shadow or gradient at the edges of its pieces. | 255, in one row or column of pixels |
| An inline element over several lines with a shadow that is moved both sideways and down, or that has a spread and is moved, if one of these lengths is not a whole number of pixels after all transforms. The corner between the box and the shadow is off. | 103, in a few pixels |
| An inline element over several lines with a shadow, a gradient or round corners that is turned or skewed. Its pieces are cut with smooth edges here. | not measured |
| A blurred shadow whose element is stretched by more than 4 to 1, with all transforms around it | In 121 shadows with stretches of 4.2 to 50 to 1, single pixels were up to 78 of 255 off, on Linux arm64. That was at 50 to 1, where the shadow ended in another place. |
| A border with a side that a scale makes thinner than one pixel, with all transforms around it | In 100 boxes with a scale between 0.1 and 0.8, 68 had pixels more than 2 steps of 255 off, and single ones were up to 198 off. That is 40 boxes on Linux arm64 and 60 on Linux x86-64. None of them was turned as well. In the 60 boxes of `one-way-borders.html`, whose sides have one width and all stay at least one pixel wide, the difference is at most 2. The warning also covers borders whose sides have different widths: 17 boxes on the two `border-widths` pages have it although their pixels stay within the limits. A side that is less than a millionth of a pixel too thin has no warning, because that can come from rounding. |
| An upright clip whose edge rounding may move: `overflow: hidden`, or a background, border or image that is cut off. Each transform around it adds to what rounding can change, so it is mostly for several transforms inside each other, also if they change nothing. One possible reason is an edge half way between two quarters of a pixel. | A straight edge can be up to a quarter of a pixel elsewhere. That changes what it covers of a pixel by up to 64 of 255. Drawings over each other, or two edges in one pixel, can make the difference larger. The curve of a round corner is not looked at. With very many transforms, or with sizes that an `f32` cannot hold, we cannot tell how far. This is a bound, so many clips with the warning are right. Of 3,601 edges in made-up cases that lay exactly half way between two quarters, 265 were wrong. See [the last digit of a clip](drawing.md#known-differences). |
| An element that an animation moves with `transform` or `translate` by a part of a pixel, if its content reaches out of the picture on the left or right. Chromium then draws the edges of the element on whole pixels. Measured in a picture 160 px wide: soft edges with a child of 160 px, and sharp ones with 161 px, also if the child paints nothing. Not if only the element itself is wider than the picture, if it has `overflow: hidden`, or if it stands still at the same place. We do not know the rule, so the warning can also come where nothing differs. | One row or column of pixels at each edge, up to 141 of 255 in 8 scenes on Linux arm64 |
| An element that an animation moves by a part of a pixel, if two painted edges in it lie on the same line and overlap there, also of the same colour: a child at the edge of its parent, a border around a background, two children that touch, or a shadow without blur straight below its box. In Chromium the picture is as if the element was painted on whole pixels and its finished pixels were moved after that. We draw each part in its place. | One row or column of pixels, up to 64 of 255 on Linux arm64. At round corners single pixels were up to 105 off, also without a second colour; that alone gives no warning. Square boxes that touch no edge differ by 1. |
| An element that an animation turns, but not by a multiple of 90 degrees, if it has a round border or a disc in it (`border-radius` of half its size), or if two painted edges lie on the same line, such as a border on a background. Chromium draws the edges in another way than for the same rotation in `style`. A ring that is scaled as well differs at 90 degrees too. | On Linux arm64, 15 of 276 turned rings of one colour were below an SSIM of 0.97 against Chromium in the worst 32 by 32 pixels, the lowest at 0.963. For a square border on a background we only compared Chromium with itself, animated and with the same rotation in `style`: 0.905. |
| An element that an animation moves by a part of a pixel or turns, if it has a blurred shadow in it, a shadow under a box without an opaque background, or one whose lengths are not whole pixels. A shadow without blur on an opaque box counts only as edges, see above. | Chromium compared with itself on Linux arm64, moved by an animation and at the same place in `style`: an SSIM from 0.803 in the worst 32 by 32 pixels |
| An element that an animation moves by a part of a pixel or turns, if something painted in it has a transform of its own that is more than a move by whole pixels, such as a line with `top: 50%; transform: translateY(-50%)` whose height is odd. A transform of a box between the two counts as well. One around the moved element does not, and neither does a place between two pixels without a transform (`top: 20.5px`). Text with one counts only in a turned element, see below. | In 116 pages on Linux arm64 that had no other warning, 35 were below an SSIM of 0.97 in the worst 32 by 32 pixels, the lowest at 0.895. All 35 have such a transform. Chromium compared with itself, moved by an animation and at the same place in `style`, differs as much. For a move by a tenth of a pixel it was 0.988, and it has the warning too |
| An element that an animation moves by a part of a pixel, scales or turns, if it has a gradient in it, or as its background, in which a colour changes at once. A soft gradient has no warning. | Chromium compared with itself on Linux arm64: an SSIM from 0.915 to 0.944 in the worst 32 by 32 pixels for scales between 1 and 1.5 and for moves by parts of a pixel. A soft gradient had at least 0.988 |
| Text in an element that an animation moves or turns while it stands at an angle that is not a multiple of 90 degrees, also if the text has no transform of its own. Without a turn there is no warning, and for the other angles see the next row. | Of 48 scenes at angles from 3 to 60 degrees on Linux arm64, 44 were below an SSIM of 0.97 against Chromium in the worst 32 by 32 pixels, the lowest at 0.832. Text without a transform of its own had 0.956 at 3 degrees. Of 32 scenes without an angle 30 were above the line, the ones on whole pixels at 0.9997 or more. The other two, text on a coloured card and on a round one between two pixels, had 0.969 and 0.967 |
| Text in an element that an animation moves or turns while it stands at 90, 180 or 270 degrees, if the element stands between two pixels, or if the text has a transform of its own that is more than a move by whole pixels. On whole pixels there is no warning, and neither is there one for text between two pixels without a transform. An element that is mirrored counts as turned, which was not measured. | Chromium compared with itself on Linux arm64, moved by an animation and at the same place in `style`, in the worst 32 by 32 pixels: for text 19 px high with `top: 50%; transform: translateY(-50%)` an SSIM of 0.537 at 90 degrees, 0.736 at 180 and 0.995 at 270; for an element at `translate(3.3px, 2.6px)` 0.940, 0.962 and 0.897. On whole pixels, and for text at `top: 12.5px`, it was at least 0.993. Some moves of the text by parts of a pixel were above 0.99 too, and have the warning all the same. All with one font in one size |
| An element that an animation scales, if something is painted in it: a border, a box or an inline element with a background. At a scale of exactly 1 there is no warning, and neither is there for a plain box with nothing in it or for a scale around the element. An `<img>` that is scaled itself has none either: Chromium drew it the same. Text in it was not measured, and has no warning. A scale of an element around the moved one does not count: for three bars in a `scale(0.8)` Chromium compared with itself had 0.967, and at 1.03 and 1.5 at least 0.983. | Chromium compared with itself on Linux arm64, scaled by an animation and at the same place in `style`, at scales from 0.5 to 1.4: an SSIM from 0.862 to 1 in the worst 32 by 32 pixels. The lowest were a border with 0.862 and three bars with 0.926. A plain box had 1. Ours with three bars had 0.946 against Chromium |
| An element that an animation turns, but not by a multiple of 90 degrees, if something with an edge inside is painted in it: an image, a gradient in which a colour changes at once, a border, a box on a box, or something that `overflow: hidden` cuts off. Hard edges look frayed in Chromium, which turns the finished picture of the element. A plain box of one colour has no warning. | With hard edges in a gradient, 741 pixels of a box of 100 by 70 px were off by up to 239 of 255 on Linux arm64. In smooth ones it was up to 11, like the edge of a plain box, so they have no warning. Chromium compared with itself, turned by an animation and in `style`: an SSIM of 0.942 in the worst 32 by 32 pixels with something that is cut off, and 0.776 to 0.965 if the element is scaled as well. A border, a child or several bars in an element that is only turned were above 0.97, and they have the warning too. An image was not measured |
| A character that is a picture in colour (from the tables `CBDT` and `CBLC` of a font), if it is turned, or if only its height is changed | In 52 rows of text on Linux x86-64 the SSIM was at least 0.987. Single pixels at the edge were up to 251 off. Of 12 rows turned by 90, 180 or 270 degrees, two missed their line: one picture has one column of pixels too many at one edge, up to 171 off. Turned and scaled at once was not recorded. |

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
- **Lines under and through text** are not drawn. They are reported with BV2001, unless there is `text-decoration: none` or `inherit`.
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
- **The rules** are those of [CSS Animations Level 1](https://www.w3.org/TR/css-animations-1/) and [Web Animations](https://www.w3.org/TR/web-animations-1/): the delay, also a negative one, the count, the direction, the fill mode, `paused`, and easing functions, also in a keyframe. Exactly at its end an animation is over. Before the start and after the end `steps()` has not made the step that is exactly there ([CSS Easing 1](https://www.w3.org/TR/css-easing-1/#step-easing-algo), the "before flag"). Where a value jumps, a frame shows what is there just after its time, so a step comes in the frame whose time it has. That is our own choice: which side of a step Chromium takes exactly on it follows from the last bit of a sum. The browser that makes our references is 0.005 to 0.01 ms late too.
- **Several keyframes at the same place** are one if they have the same easing. What the earlier one adds counts only if no later one there has the property. With different easings each stays, the animation goes to the first of them, and goes on from the last. `ease` and the same `cubic-bezier()` are different here, as in Chromium.
- **Values between two keyframes:** numbers, lengths and shares, colours in sRGB, shadows, and transforms whose functions are of the same kind one by one. `translate`, `rotate` and `scale` are mixed like that too. Words change in the middle. A colour whose channels are not whole, as most from `hsl()` and one like `rgb(100.4 20 0)`, is rounded before it is mixed, so a channel can be 1 of 255 off. A radius of `calc(infinity * 1px)` cannot be mixed with another one and is an error.
- **BV2006 names what is left out:** colours of the newer forms such as `oklch()`, if the two are not the same, because a browser mixes them in another way; a colour made with `color-mix()` from `currentcolor`, if the text colour moves too; `vertical-align`, `text-transform`, `font-size`, `display`, custom properties and `all` in a keyframe, different values of `background-image`, transforms that do not fit together, `animation-composition` other than `replace`, animations of the page around the video, and `@keyframes` of which one with the same name is in a condition that is not known. A property or a value that is not supported elsewhere is not in a keyframe either.
- An element whose `opacity` or `transform` is animated is painted as one group from its start to its end, also where the value does nothing.

`steps.jsonl` has 672 animations with `steps()`, each right before, at and after its start, and after its end. All 3,360 values match. `exact-steps.jsonl` has 500 more, with 3,000 values right after a step, and `doubles.jsonl` 600 animations with several keyframes at the same place, at 7 times each. All of them match.

`moves.jsonl` has 1,251 animations with what Chromium computes at 4 to 16 times each: timing, easing, keyframes and pairs of values for 31 properties. 1,083 of them give the same 11,244 values, and 168 are reported: transforms that do not fit together, pictures that change, colours of which one is a newer form, and an `object-position` of four words. Both files with keyframes are from Chromium on arm64.

`transitions.jsonl` has 1,668 changes of a style with the transitions that Chromium starts: all pairs of values for each property, and 700 random ones. `animations.tsv` has 330 values of `animation`. All 86 that move something are reported, and 24 others too, such as an animation that is already over.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## The mouse

`:hover` never matches here. When Remotion renders on Linux x86-64, the browser has a mouse at 0,0, though nobody moves one. An element that covers the top left corner of the video is drawn with its `:hover` styles there. In 8 recorded runs a box in that corner had them in all 24 frames, and one in the centre never did. On macOS none has them, and `(hover: hover)` is false on Linux all the same. We do not copy this, and there is no report for it.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/64 px in a few of them, because Chromium rounds some places the other way. `flex-rounding.txt` has 300 rows and columns whose items share space, and all must be exact. All 81 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_breaks.mjs` records where the browser breaks lines in 9,732 short texts: every kind of character next to every other one, every character we know between letters, numbers and spaces, signs before brackets and low quotes, and random ones. In 4,436 of them the first characters fit on the line, because a hyphen at the start of a line keeps what follows it. `record_text.mjs` makes random texts in random boxes, and records the boxes and the characters, place and width of every line. `text.txt` has 400 of them. `edges.txt` has 150 with elements that start and end with spaces, in boxes that are as wide as a part of their text or a few 1/64 px more or less. `spacing.txt` has 296 with letter spacing on texts such as "1 000" with a narrow space, over line breaks and elements. `fits.txt` has layouts where 1/64 px decides whether a line fits. `inside.txt` has absolute boxes among text that wraps. `inline.txt` has 640 with images in the lines: every `vertical-align` we read, also on a `<br>`, where it changes nothing, and breaks around images, in boxes from the narrowest to the widest width that changes something. `boxes-in-text.txt` has 296 with margins, paddings, borders and `position: relative` on inline elements. `inline-blocks.txt` has 300 with `inline-block` and `inline-flex` in the lines, inside each other and in flex boxes; three of them have something else that we report. `clipped-pictures.txt` has 120 chosen ones with images in inline blocks, most of them with `overflow: hidden`. `boxes-in-words.txt` has 100 with absolute boxes in inline elements with `position: relative`. `spaces.txt` has 1,031 with spaces and line feeds that `white-space` keeps; 62 of them have something that we report, and 54 are off by up to 1/32 px. `content-sizes.txt` has 478 with a `width` or `height` such as `fit-content`, in blocks, flex boxes, lines of text and absolute boxes; five of them have something else that we report. `aligned-blocks.txt` has 100 with a block in an inline element that has a `vertical-align`; 52 of them are reported. `boxes-by-blocks.txt` has 100 with absolute boxes beside or in an inline element with a block in it; 70 are reported, and 60 of these would be wrong. `isolates.txt` has 136 with block tags with `display: inline` and elements with `dir`: 59 differ, and all of these have a warning. `cases.tsv` has 1,978 texts and 6,162 small pages with `text-transform`. `lines.txt` has the shortest layouts we found that go wrong without one of our rules.

`record_all_cases.mjs` records `cases-all.tsv`, which has what every character of the first four planes of Unicode does with each of the three values, and 3,760 texts with accents, joiners and variants of emoji in all places: each is as in Chromium or refused. It also has 1,078 names of languages. It was recorded on Linux x86-64.

`record_shares.mjs` records shares of a height in lines: `shares-images.txt` has 300 layouts with a height, limits and insets in % on images, most of them beside a block; 55 have an absolute box that we report. `shares-inline.txt` has 300 with `position: relative` on inline elements; 19 have such a box. In runs with 6,000 others none was wrong. Both were recorded on Linux x86-64.

`page.txt` has 454 layouts of what can be outermost in a composition, inside elements with the styles that we recorded from the page of a video. It was recorded on Linux x86-64, and the same script gave the same file on arm64. Twelve more boxes in the tests come from that page itself.

`record_tags.mjs` records every computed value of about 110 tags that differs from that of a `<span>`, also in parents of 25 different weights, with styles of their own, with attributes such as `href`, and lists in each other. Each tag must have exactly these values or be refused. `tags.txt` has 360 layouts with the tags above: chosen ones, such as headings in two sections, margins that touch and flex items, and random ones. All of them match. `lists.txt` has 400 with lists without markers, links and italic and small text. Its italic font is another one, so that a wrong choice shows.

`buttons.txt` has 292 layouts like those of `words.txt`, but about half of the elements are buttons. `labels.txt` has 300 like those of `text.txt` with text in buttons.

`record_lists.mjs` records what `list-style` and its parts mean with every pair of 30 words and other pieces, and with random longer values. `record_links.mjs` records which of 48 values of `href` are painted as visited, on five page addresses. `record_kerning.mjs` records whether two letters are kerned where the font size changes between them: only if both sizes are the same 32-bit number. All three were recorded on Linux x86-64, and the same scripts gave the same files on arm64.

`words.txt` comes from the same script as `text.txt`. Its layouts also have every other word and spelling that the tables above list and that can move a box, such as `normal`, `em`, one to four values, or the parts of a border.

`record_hints.mjs` records the computed width of an `<img>` for 249 values of `width`, most of them random characters, and with styles against them. All agree. The tests use the same answers for `height`.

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

The test stops at the first layout that is off by more than 1/64 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
