# Supported CSS

`pkg/scene` reads inline styles. Anything that is not on this page is reported, never left out in silence:

- **BV2001:** the property is not supported.
- **BV2002:** the property is, but not with this value. Values that a browser would ignore are reported too.
- **BV2003:** an element has a class. Style sheets are not applied.

There is one exception. These have no effect, so they are allowed: custom properties such as `--accent`, and properties such as `filter: none` or `visibility: visible`, where the value is what every element has anyway. `WITHOUT_EFFECT` in `declaration.blood` lists them.

Reading a value does not mean that it can be laid out or drawn. Layout and drawing report their own limits.

## Values

| Kind | Supported |
|---|---|
| Lengths | `px`, `em`, `rem`, `%` and `0`, up to 10,000,000 px. `rem` is 16 px. |
| Angles | `deg`, `turn`, `rad`, `grad` and `0` |
| Colours | names, `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `transparent`, `currentcolor` |

Not supported anywhere: `calc()`, `var()`, `inherit`, `initial`, `unset`, `!important`, escapes and comments. `hsl()` with a saturation or lightness above 100% is refused, because Chromium limits it in some forms and not in others. A few other `hsl()` colours differ from Chromium by 1 of 255 in a channel, where the exact value lies halfway between two.

## Properties

| Property | Values |
|---|---|
| `display` | `none`, `block`, `inline`, `flex`, and `list-item`, which is a block with a marker, see `list-style` |
| `list-style`, `list-style-type`, `list-style-image` | `none`. With another type, or `url("…")` in quotes, the marker is reported with BV5001 at each list item. |
| `position` | `static`, `relative`, `absolute` |
| `top`, `right`, `bottom`, `left`, `inset`, `margin` and its sides | length, `%`, `auto` |
| `padding` and its sides | length, `%` |
| `width`, `height`, `min-width`, `min-height` | length, `%`, `auto` |
| `max-width`, `max-height` | length, `%`, `none` |
| `box-sizing` | `border-box`, which every element starts with, and `content-box` |
| `border`, its sides, and `-width`, `-style`, `-color` of each | styles `solid`, `none`, `hidden` |
| `border-radius` and its corners | length, `%`, two radii with `/` |
| `overflow` | `visible`, `hidden` |
| `z-index` | `auto`, integer |
| `flex-direction`, `flex-wrap`, `flex-grow`, `flex-shrink`, `flex-basis`, `flex` | all but `flex-flow` and content sizes such as `max-content` |
| `gap`, `row-gap`, `column-gap` | length, `%`, `normal` |
| `justify-content`, `align-content` | `normal`, `flex-start`, `flex-end`, `center`, `stretch`, `space-between`, `space-around`, `space-evenly` |
| `align-items`, `align-self` | `normal`, `stretch`, `flex-start`, `flex-end`, `center`, `baseline`, and `auto` for `align-self` |
| `background-color`, `background-image`, `background` | one colour, or one `linear-gradient()` without colour hints |
| `box-shadow` | any number of outer shadows |
| `opacity` | number, `%` |
| `filter` | `none`, `blur()`, `brightness()`, `drop-shadow()`, `grayscale()`, `saturate()`, any number of them |
| `backdrop-filter` | `none`, `blur()`, `brightness()`, `grayscale()`, `saturate()`, any number of them. With `-webkit-` it has no effect, as in Chromium. |
| `mask`, `mask-image`, and both with `-webkit-` | `none`, or one `linear-gradient()` as for `background-image` |
| `transform` | `none`, `translate`, `scale`, `rotate`, `skew` with their X, Y and `rotateZ` forms, `matrix` |
| `transform-origin` | one or two values |
| `color` | colour |
| `font-family` | list of names. `inherit`, `initial`, `unset`, `revert` and the like need quotes to be a name. |
| `font-size` | length, `%`, `smaller`, `larger` |
| `font-style` | `normal`, `italic` |
| `font-weight` | `normal`, `bold`, `bolder`, `lighter`, whole numbers from 1 to 1000 |
| `font-kerning` | `auto`, `normal`, `none` |
| `line-height` | `normal`, number, length, `%` |
| `letter-spacing` | `normal`, length |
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
| A height in %, if the parent is a flex item that takes its height from its contents, both heights come out the same, and the margin of the last child reaches the lower edge | Remove the height, or the margin. |
| `align-self` on an absolute box with both `top` and `bottom` that is longer than the space between them | Remove `align-self`, `top` or `bottom`. |
| `align-content` on an element that is not a flex box | Add `display: flex`, or remove it. |
| Boxes that reach further than 33,554,431 px, alone or in a row. Chromium cuts off every sum there. Sizes, margins, gaps, padding and borders count without their sign, so a few layouts that would fit are refused too. | Use smaller lengths. |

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
| A gradient under a translucent border | Make the border opaque, or put the gradient on an element inside. |
| A gradient, a radius with a background, a shadow, an opacity, a `filter`, a `backdrop-filter`, a mask or a `z-index` on an inline element. The opacity also if only an absolute box is in the element, and the filters or a mask also if nothing of it can be seen. | Make the element a flex item. |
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
| A blurred shadow whose element is stretched by more than 4 to 1, with all transforms around it | In 121 shadows with stretches of 4.2 to 50 to 1, single pixels were up to 78 of 255 off, on Linux arm64. That was at 50 to 1, where the shadow ended in another place. |
| A border with a side that a scale makes thinner than one pixel, with all transforms around it | In 100 boxes with a scale between 0.1 and 0.8, 68 had pixels more than 2 steps of 255 off, and single ones were up to 198 off. That is 40 boxes on Linux arm64 and 60 on Linux x86-64. None of them was turned as well. In the 60 boxes of `one-way-borders.html`, whose sides have one width and all stay at least one pixel wide, the difference is at most 2. The warning also covers borders whose sides have different widths: 17 boxes on the two `border-widths` pages have it although their pixels stay within the limits. A side that is less than a millionth of a pixel too thin has no warning, because that can come from rounding. |
| A `filter` whose functions together make a difference between two colours more than 10 times stronger. `brightness(b)` counts `b` times, and `saturate(s)` `1.856 s - 0.856` times. Small differences between our picture and that of Chromium grow as well. The 10 is our own limit. | One of 400 random drawings has an SSIM of 0.9848, below our line of 0.985. Its filters count 24 times, and it is 7 of 255 off at most. |
| A scaled image that is the only thing in an element with `backdrop-filter`, or the only thing before it in the same group. A background behind the image is enough to end it. Chromium scales such an image in another way, and we did not find how. | A smooth image: up to 84 of 255 in single pixels, and up to 1.9 in the mean. An image of noise: up to 123, and up to 15 in the mean. The numbers are those of Linux x86-64, and arm64 has the same up to 1. In 106 small random cards that lie between two pixels, single pixels were up to 255 off, and the lowest SSIM was 0.781. |
| An element with `backdrop-filter`, if a box with `overflow: hidden` that lies between two pixels cuts off a part of it or of what is in it. We found the rules for most of these cases, but not for all. | In 340 random cards of 56 by 44 px on Linux x86-64, 18 have an SSIM below 0.99, with 0.966 as the lowest, and single pixels are up to 206 of 255 off. |
| An element with `backdrop-filter` that is scaled, with all transforms around it, if one of its edges lies between two pixels. **Most of them look right.** | In 540 random cards on Linux x86-64, 29 have an SSIM below 0.99, with 0.917 as the lowest, and single pixels are up to 255 of 255 off. Without a scale none of 548 such cards is below 0.994. |
| An upright clip whose edge rounding may move: `overflow: hidden`, the box of an `<svg>`, or a background, border or image that is cut off. Each transform around it adds to what rounding can change, so it is mostly for several transforms inside each other, also if they change nothing. One possible reason is an edge half way between two quarters of a pixel. | A straight edge can be up to a quarter of a pixel elsewhere. That changes what it covers of a pixel by up to 64 of 255. Drawings over each other, or two edges in one pixel, can make the difference larger. The curve of a round corner is not looked at. With very many transforms, or with sizes that an `f32` cannot hold, we cannot tell how far. This is a bound, so many clips with the warning are right. Of 3,601 edges in made-up cases that lay exactly half way between two quarters, 265 were wrong. See [the last digit of a clip](drawing.md#known-differences). |
| A line with a gradient around a `<rect>` in an `<svg>`, if an edge of the line lies between two pixels | The pixels along the edges. With lines in one colour they were 28 of 255 steps off at the median, and up to 224 if the drawing is stretched. Lines in one colour are drawn in another way and have no warning. See [lines around a rectangle](drawing.md#lines-around-a-rectangle). |
| An upright `<pattern>` that is not as large on the page as its small picture, if a column or a row of pixels lies exactly on one of that picture | A browser can take the pixels beside it, all along the line. Of 160 random patterns 9 had such a line. In 8 it was right, and in one 125 of its 240 pixels were up to 74 of 255 steps off. See [patterns](drawing.md#patterns). |
| A `<pattern>` with a side that is a whole number of pixels under a scale or a turn, but only after rounding, as 30 px at a scale of 0.9, or 30 px turned by 6 degrees. Not if it is upright at a scale of 1, 1.5 or 2, which has no rounding | A browser can repeat a picture that is one pixel larger. Of 80 recorded patterns 40 were of this kind. In 3 of them that was so, and up to a fifth of their pixels were up to 44 of 255 steps off. |
| An SVG file in an `<img>` under a transform, if its edge lies between two pixels | Only pixels along that edge, and only if something in the file reaches it. In 200 random files on Linux x86-64 we compared Chromium with itself, with the same drawing written into the page. Of 120 upright files without a scale, 118 are equal, one is 1 or 2 steps off and one has 3 pixels up to 7 of 255 off. Of 40 scaled ones 19 were more than 2 steps off, and all 40 turned ones were, with up to 319 pixels and up to 169 of 255. |
| A line with dashes in an `<svg>`, if a dash begins or ends somewhere along a curve or an arc | Most of these dashes are fine, some are not, and the warning does not mean that this one is wrong. A dash can sit a little further along the line than in a browser. See [the numbers](#dashes-on-curves). There is no warning if all of the curve is one dash, so also not for the last frame of a line that draws itself, and none for straight lines. |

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
| `span`, `time`, `data`, `label`, `a` without `href`, `abbr` | nothing |
| `img`, `br` | see [Layout](#layout) and [Text](#text) |

- **The project's own styles win,** for example `margin: 0` or `fontWeight: 400`. The `em` of a margin counts from the element's own size, and the `em` of a size from that of its parent.
- **A bold font file is needed** for headings, `strong` and `b`. Without it there is BV4005.
- **An italic font file is needed** for `em`, `i` and the like. Without it there is BV4005. `font-style: normal` needs none.
- **Bullets and numbers** are not drawn. A list needs `list-style: none`, as the reset sheets of Tailwind and others have it. A list in a list starts with a marker again.
- **Lines under and through text** are not drawn. They are reported with BV2001, unless there is `text-decoration: none`.
- **`monospace`** is a font of the computer, so text in `code` or `pre` needs a `font-family` of its own. `pre` also needs another `white-space`.
- **`href`** may not be empty, or only spaces: such a link leads to the page itself. Chromium paints `href=""` as visited, in another colour. All other links are painted as not visited, also `#` and the page's own address.
- **An `h1` is as large in a `section`** as anywhere else. Chromium 161 does the same.
- **All other tags** are reported with BV3020 and their name. Tables and forms have a layout of their own, and `sub` and `sup` move text up and down.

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
| As attribute or in `style`, on all of them | `fill`, `stroke`, `fill-opacity`, `stroke-opacity`, `stroke-width`, `color`, `opacity`, `display`, `fill-rule`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray`, `stroke-dashoffset` |

### The size of an `<svg>`

From SVG 2, section 8.12, and CSS 2.2, sections 10.3.2 and 10.6.2. What they leave open is recorded from Chromium on Linux x86-64, see `testdata/svg-sizes.txt`.

| What is given | What a side is that no style sets |
|---|---|
| `width` and `height` as lengths | That length. If the style sets one side and says `auto` for the other, the other follows by the ratio of the two attributes, also if `viewBox` has another one. |
| One of them, and a `viewBox` | The other one follows by the ratio of `viewBox`. |
| Only a `viewBox` | The width is that of the space around it, also as the start of a flex item, and the height follows. In a box that is as wide as its contents it asks for no width. |
| No `viewBox` | 300 px wide or 150 px high, without a ratio. |

`pointer-events` has no effect on the picture, on any element in an `<svg>`, as attribute or in `style`.

- An attribute loses against `style`. `fill` and the like are taken over from every element around the shape, those of HTML included, and `currentcolor` is taken over as the word.
- Animations (`<animate>`, `<animateTransform>`, `<animateMotion>`, `<set>`) are not played. They are reported with BV3020 inside of shapes and groups, also with `display: none`. In `<defs>` that is so for a `<style>` and for animations that name another element with `href`. Compositions get their movement from the frame number.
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

## SVG files

An `<img>` can show an SVG file of the project. It is drawn as shapes at every size, like an [inline `<svg>`](#inline-svg), with the same elements, attributes and limits. A report names the file and the line, and has the place of the `<img>` in the project.

- **Its place.** The drawing is laid out in the size of the `<img>`, then stretched to its box in whole pixels and cut off there. If the file has a `viewBox`, the drawing keeps its ratio and lies in the middle. Without one it is stretched from the `width` and `height` in the file. A side that the file does not give is not stretched.
- **Its size.** `width` and `height` in the file give the natural size, or one of them and the ratio of the `viewBox`. A percentage in the file counts as if it were not there. With only a `viewBox` the `<img>` is as wide as the space around it, and without anything it is 300 by 150 px. In 23,520 recorded layouts none is refused and none is more than 1/32 px off, and 2,882 are 1/64 or 1/32 px off.
- **Nothing of the page reaches into the file.** `currentcolor` is black, and `fill` or fonts of the page do not count. Scripts in a file and in attributes such as `onload` do not run, and a `class` does nothing.
- **Reported by name:** `<style>`, `<text>` and `<image>` in a file (BV3020), and an SVG file in an `<image>` or with a side of 0 in the file (BV5010). A file with a mistake in its XML or without `xmlns="http://www.w3.org/2000/svg"` cannot be read (BV5012), and a browser shows nothing for it. A file with entities of its own (`<!ENTITY`), with the name of one that another file could define, or not in UTF-8 cannot be read either, though a browser may show it.
- **Limits:** 16 MiB for a file, 256 elements in each other, 200,000 starts and ends of elements and pieces of text, 128 attributes on one element, and 1,024 bytes for a name or the address of a namespace. They are checked before anything is drawn (BV5012).
- **Under a transform** its edge can lie between two pixels. A browser then cuts the drawing in a way that we do not know, so there is a warning (BV5013).

The rules are recorded in `pkg/scene/testdata/svg-files.txt` and `svg-file-sizes.txt`, and which files a browser loads in `pkg/svg/testdata/xml-files.txt` and `xml-addresses.txt`, all from Linux x86-64.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/32 px in a few of them, because Chromium rounds some shares the other way. All 70 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_breaks.mjs` records where the browser breaks lines in 9,732 short texts: every kind of character next to every other one, every character we know between letters, numbers and spaces, signs before brackets and low quotes, and random ones. In 4,436 of them the first characters fit on the line, because a hyphen at the start of a line keeps what follows it. `record_text.mjs` makes random texts in random boxes, and records the boxes and the characters, place and width of every line. `text.txt` has 400 of them. `edges.txt` has 150 with elements that start and end with spaces, in boxes that are as wide as a part of their text or a few 1/64 px more or less. `spacing.txt` has 296 with letter spacing on texts such as "1 000" with a narrow space, over line breaks and elements. `fits.txt` has layouts where 1/64 px decides whether a line fits. `lines.txt` has the shortest layouts we found that go wrong without one of our rules.

`page.txt` has 454 layouts of what can be outermost in a composition, inside elements with the styles that we recorded from the page of a video. It was recorded on Linux x86-64, and the same script gave the same file on arm64. Twelve more boxes in the tests come from that page itself.

`record_tags.mjs` records every computed value of about 110 tags that differs from that of a `<span>`, also in parents of 25 different weights, with styles of their own, with attributes such as `href`, and lists in each other. Each tag must have exactly these values or be refused. `tags.txt` has 360 layouts with the tags above: chosen ones, such as headings in two sections, margins that touch and flex items, and random ones. All of them match. `lists.txt` has 400 with lists without markers, links and italic and small text. Its italic font is another one, so that a wrong choice shows. Eleven of them use `font`, which is not supported yet.

`record_lists.mjs` records what `list-style` and its parts mean with every pair of 30 words and other pieces, and with random longer values. `record_links.mjs` records which of 48 values of `href` are painted as visited, on five page addresses. `record_kerning.mjs` records whether two letters are kerned where the font size changes between them: only if both sizes are the same 32-bit number. All three were recorded on Linux x86-64, and the same scripts gave the same files on arm64.

`words.txt` comes from the same script as `text.txt`. Its layouts also have every other word and spelling that the tables above list and that can move a box, such as `normal`, `em`, one to four values, or the parts of a border.

`reduced.txt` holds small layouts that once differed. Each has to match now, or be refused.

Longer runs with other seeds look for more. The last ones had no layout in 100,000 that differed without a report. To make such a run, record more layouts over one of the files, for example 20,000 with seed 7, up to 4 levels deep:

```
node pkg/scene/testdata/record_boxes.mjs flex 7 20000 4 > pkg/scene/testdata/flex.txt
blood test -k "random flex"
git checkout pkg/scene/testdata/flex.txt
```

The test stops at the first layout that is off by more than 1/32 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
