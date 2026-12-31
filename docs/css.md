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
| `display` | `none`, `block`, `inline`, `flex`, `inline-block`, `inline-flex`, `grid`, `inline-grid`, and `list-item`, which is a block with a marker, see `list-style` |
| `list-style`, `list-style-type`, `list-style-image` | `none`. With another type, or `url("…")` in quotes, the marker is reported with BV5001 at each list item. |
| `position` | `static`, `relative`, `absolute` |
| `top`, `right`, `bottom`, `left`, `inset`, `margin` and its sides | length, `%`, `auto` |
| `padding` and its sides | length, `%` |
| `width`, `height` | length, `%`, `auto`, `min-content`, `max-content`, `fit-content` |
| `min-width`, `min-height` | length, `%`, `auto` |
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
| `grid-template-columns`, `grid-template-rows` | `none`, and a list of length, `%`, `fr`, `auto`, `min-content`, `max-content`, `minmax()` and `repeat()` with a number. Up to 1,000 tracks. |
| `grid-auto-columns`, `grid-auto-rows` | the same without `none` and `repeat()` |
| `grid-column`, `grid-row`, their `-start` and `-end`, `grid-area` | `auto`, whole numbers up to 1,000, also below 0, and `span` with a number |
| `grid-auto-flow` | `row` |
| `justify-items`, `justify-self` | the words of `align-items` without `baseline`, and `auto` for `justify-self`. Only in a grid. |
| `place-content`, `place-items`, `place-self` | one or two of the values above |
| `background-color`, `background-image`, `background` | one colour, or one `linear-gradient()` without colour hints |
| `box-shadow` | any number of outer shadows |
| `opacity` | number, `%` |
| `isolation` | `auto`, `isolate` |
| `will-change` | `auto`, and names of properties but `filter`, `backdrop-filter` and `position` |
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
| `text-transform` | `none`, `uppercase`, `lowercase`, `capitalize` |
| `white-space` | `normal`, `nowrap`, `pre`, `pre-wrap`, `pre-line` |
| `text-wrap` | `wrap`, `nowrap`, also with `auto`, `stable` or `balance`. `text-wrap-mode` and `text-wrap-style` set one of the two. Not `pretty`. |
| `vertical-align` | `baseline`, `middle`, `super`, `sub`, `text-top`, `text-bottom`, `top`, `bottom`, length, `%`. Only for images in a line of text. On a `<br>` it changes nothing. |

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
| `align-content` on an element that is not a flex box or a grid | Add `display: flex`, or remove it. |
| `justify-items` on an element that is not a grid, and `justify-self` on one that is not in a grid | Remove it. |
| `start` and `end` in a flex box with `row-reverse`, `column-reverse` or `wrap-reverse` | Use `flex-start` or `flex-end`. |
| Items of a grid on a common baseline | Use `start`, `center` or `end`. |
| An absolute box right in a grid that has neither `left` nor `right`, or neither `top` nor `bottom`, or that has `grid-column`, `grid-row` or `grid-area` | Set `left` and `top`, and remove the grid lines. |
| An image in a grid whose width follows from a height that it gets from the grid, by a height in % or `stretch`, if its column is as wide as its contents | Give it a width in px, or use columns such as `repeat(3, minmax(0, 1fr))`. |
| Boxes that reach further than 33,554,431 px, alone or in a row. Chromium cuts off every sum there. Sizes, margins, gaps, padding and borders count without their sign, so a few layouts that would fit are refused too. | Use smaller lengths. |

Two results differ from what one may expect, and follow Chromium:

- An absolute image between `top` and `bottom` keeps its shape with `align-self: normal`, and `stretch` stretches it. For all other boxes the two words are the same.
- `flex: 1 1 0px` does not always give equal widths. With `border-box`, an item with 40 px of padding and one without get 120 and 80 px of 200. By the specification each would get 100.

Items of a flex box that share too much or too little space get whole units. The specification leaves the rounding open. In Chromium the last item takes its part first, rounded to 1/64 px with halves away from zero, then the one before it takes its part of what is left, and so on. The factors are numbers of 32 bits. This was found from recordings only: with it, all of 3,000 random rows and columns are exact, 900 shares on half a unit among them.

In random layouts all others are at most 1/64 px off. We have not found the reason for these. In 6,013 layouts up to 4 levels deep it was 133, and 863 were refused.

### Grids

`display: grid` follows [CSS Grid Layout Level 1](https://www.w3.org/TR/css-grid-1/), sections 7 to 12. Items without a line go into the next free place, row by row. More rows than named ones get their size from `grid-auto-rows`.

- **Shares are 32-bit numbers.** The size of one `fr` is rounded to one, and each track loses what is less than 1/64 px. So three tracks of `1fr` need not fill a grid of 100 px. We found this from recordings.
- **Rows can be computed twice.** Without a height, the rows give the grid its height. If they have a size in `fr` or `%`, or the gap between them is in `%`, they are then computed again with that height.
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

With `white-space: pre` and `pre-wrap` all spaces stay, and a line feed ends the line. `pre-line` keeps only the line feeds. Text with `pre` breaks nowhere else. With `pre-wrap`, spaces that end a line hang over the edge of the box if they have no room there: they do not move centred text, but a background of an inline element goes on under them. An element that has only spaces in it makes a line, except in a flex box. An inline element can have `pre-wrap` in a text with `normal`, or the other way round. Then each space collapses or stays as its own element says, and one that collapses goes away only after another one that does (CSS Text 3, 4.1.1).

`text-wrap: balance` moves the line breaks so that the lines are about equally wide. The standard leaves the breaks to the browser. We found those of Chromium from recordings:

- Only the lines up to the first `<br>` or kept line feed are balanced, and they stay as many as they are. More than six stay as they are, and so do lines with a word that is wider than the box. The box keeps its size.
- Of all ways to break the text, Chromium takes the one with the smallest sum of the squares of the space left in the lines. If there are four places or more where a line can end, counting the end of the text, a last line with a single piece is avoided.
- The padding, border or margin of an element that ends with a line does not count, and may hang over the edge of the box.
- An absolute box between two words goes to the next line if `balance` put the break there.

An absolute box among text never changes the lines. Without `left` and `right`, or without `top` and `bottom`, it goes where it would be without `position`:

- What was `inline`, `inline-block` or `inline-flex` goes to the place that the text has reached, at the top of its line.
- What was a block starts at the left edge, whatever `text-align` says. It is below the line if something comes before it on that line, and otherwise at its top.
- Of several such boxes between a block and the text after it, only the last one belongs to the line. The others are placed as if the line were empty. If all of this is in an inline element, every box belongs to the line.
- After spaces at the end of a text that `pre-wrap` keeps and that have no room, the box goes to an empty line below.

CSS 2.2, sections 10.3.7 and 10.6.4, leaves some of this to the browser. We found it from recordings, see `places.txt` below.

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
| `white-space` or `text-wrap` on an inline element that differs from the text around it, except `normal` and `pre-wrap` in one text | Set it on the element around the whole text. |
| In a text with both `normal` and `pre-wrap`: spaces of both kinds next to each other at the end of a line, such as `<span class="kept">a </span> b` if the line breaks there | Remove one of the spaces. |
| `text-wrap: balance` on a text with both | Set `white-space` on the element around the whole text. |
| In a text with both: a space that collapses before a line feed that is kept, if the last letter has kerning with it and the text is not at the left, or has a background or shadow | Remove the space, or set `font-kerning: none`. |
| In a text with both: a line feed that collapses after kept spaces at the start of a line, or, in a box with `pre-wrap`, a space that collapses at the end of a line that is too long or if it is alone in its element | Write a space instead of the line feed, or remove the space. |
| `text-wrap: balance` with a negative margin of an inline element in the lines. Chromium then breaks them as in a box that is about as narrow as possible, and we do not know how close it gets. | Use a margin of 0 or more, or remove `balance`. |
| `text-wrap: balance` if two ways to break the text are exactly equal, as with the same word five times. Which one Chromium takes follows no order that we found. | Set the breaks with `<br>`, or change the width a little. |
| `text-wrap: balance` if the text has a line more only because a padding, border or margin on the right of an inline element has no room. Chromium then breaks it as with a negative margin. | Change the width or the padding a little, or remove `balance`. |
| `text-wrap: balance` with `white-space: pre-wrap`, if an absolute box, or a padding, border or margin on the right of an element, comes right before or after a kept space | Move the space out of the element, or the box behind the space. |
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
| Round corners of an inline element over several lines with a gradient and a border | 109 |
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
| An absolute box that reaches out of a box with `overflow: hidden`, from inside an element with an opacity between the two | Give the box with `overflow: hidden` a `position: relative`. |

Drawn with the warning BV5013:

| What | How far it can be off |
|---|---|
| An inline element over several lines with a shadow, or with a gradient and a border, with an edge between two pixels. Chromium shows a part of the shadow or gradient at the edges of its pieces. | 255, in one row or column of pixels |
| An inline element over several lines with a shadow that is moved both sideways and down, or that has a spread and is moved, if one of these lengths is not a whole number of pixels after all transforms. The corner between the box and the shadow is off. | 103, in a few pixels |
| An inline element over several lines with a shadow, a gradient or round corners that is turned or skewed. Its pieces are cut with smooth edges here. | not measured |
| A blurred shadow whose element is stretched by more than 4 to 1, with all transforms around it | In 121 shadows with stretches of 4.2 to 50 to 1, single pixels were up to 78 of 255 off, on Linux arm64. That was at 50 to 1, where the shadow ended in another place. |
| A border with a side that a scale makes thinner than one pixel, with all transforms around it | In 100 boxes with a scale between 0.1 and 0.8, 68 had pixels more than 2 steps of 255 off, and single ones were up to 198 off. That is 40 boxes on Linux arm64 and 60 on Linux x86-64. None of them was turned as well. In the 60 boxes of `one-way-borders.html`, whose sides have one width and all stay at least one pixel wide, the difference is at most 2. The warning also covers borders whose sides have different widths: 17 boxes on the two `border-widths` pages have it although their pixels stay within the limits. A side that is less than a millionth of a pixel too thin has no warning, because that can come from rounding. |
| An upright clip whose edge rounding may move: `overflow: hidden`, or a background, border or image that is cut off. Each transform around it adds to what rounding can change, so it is mostly for several transforms inside each other, also if they change nothing. One possible reason is an edge half way between two quarters of a pixel. | A straight edge can be up to a quarter of a pixel elsewhere. That changes what it covers of a pixel by up to 64 of 255. Drawings over each other, or two edges in one pixel, can make the difference larger. The curve of a round corner is not looked at. With very many transforms, or with sizes that an `f32` cannot hold, we cannot tell how far. This is a bound, so many clips with the warning are right. Of 3,601 edges in made-up cases that lay exactly half way between two quarters, 265 were wrong. See [the last digit of a clip](drawing.md#known-differences). |
| An element with a `will-change` that changes how it is drawn, [see below](#will-change), if it is turned, scaled or moved by a part of a pixel, also by an element around it. With `transform` and those like it, also one that starts or ends between two pixels, or has a box in it that does. | An edge can be up to a pixel elsewhere, so up to 255. For a text that is only moved by a part of a pixel it was 24, in up to 8 pixels. |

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
| `span`, `time`, `data`, `label`, `a` without `href`, `abbr` | nothing |
| `img`, `br` | see [Layout](#layout) and [Text](#text) |

- **The project's own styles win,** for example `margin: 0` or `fontWeight: 400`. The `em` of a margin counts from the element's own size, and the `em` of a size from that of its parent.
- **A bold font file is needed** for headings, `strong` and `b`. Without it there is BV4005.
- **An italic font file is needed** for `em`, `i` and the like. Without it there is BV4005. `font-style: normal` needs none.
- **Bullets and numbers** are not drawn. A list needs `list-style: none`, as the reset sheets of Tailwind and others have it. A list in a list starts with a marker again.
- **Lines under and through text** are not drawn. They are reported with BV2001, unless there is `text-decoration: none`.
- **`monospace`** is a font of the computer, so text in `code` or `pre` needs a `font-family` of its own.
- **`href`** may not be empty, or only spaces: such a link leads to the page itself. Chromium paints `href=""` as visited, in another colour. All other links are painted as not visited, also `#` and the page's own address.
- **An `h1` is as large in a `section`** as anywhere else. Chromium 161 does the same.
- **All other tags** are reported with BV3020 and their name. Tables and forms have a layout of their own, and `sub` and `sup` move text up and down.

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

There is no answer, but a reason, for a `<br>`, for an inline element with a block in it, and for what counts from such an element. If the layout reports an error, no element has an answer.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/64 px in a few of them, because Chromium rounds some places the other way. `flex-rounding.txt` has 300 rows and columns whose items share space, and all must be exact. All 82 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_grid.mjs` makes random grids in five kinds: sizes and shares, contents, items over several tracks, items with all kinds of styles, also with images, flex boxes and grids in them, and the same in tracks from `auto` to a fixed limit. `grid.txt` has 623 of them: 585 are exact in every box, 3 are at most 5/64 px off, and 35 are refused. In a run with 26,000 it was 24,843 exact, 241 off by 1/64 px, 11 by up to 5/64 px, and 905 refused, all with an image. `grid-moved.txt` has 60 more, with `position: relative` and shares in `left` and `top` on the items, and all are exact. In a run with 2,000 of that kind it was 1,697 exact, 2 off by up to 5/64 px, and 301 refused, all with an image. `record_grid_css.mjs` records what Chromium takes as a value of the grid properties. It has 961 values: every one that we read means the same to Chromium, and 99 that Chromium takes are refused. Both were recorded on Linux x86-64.

`record_breaks.mjs` records where the browser breaks lines in 9,732 short texts: every kind of character next to every other one, every character we know between letters, numbers and spaces, signs before brackets and low quotes, and random ones. In 4,436 of them the first characters fit on the line, because a hyphen at the start of a line keeps what follows it. `record_text.mjs` makes random texts in random boxes, and records the boxes and the characters, place and width of every line. `text.txt` has 400 of them. `edges.txt` has 150 with elements that start and end with spaces, in boxes that are as wide as a part of their text or a few 1/64 px more or less. `spacing.txt` has 296 with letter spacing on texts such as "1 000" with a narrow space, over line breaks and elements. `fits.txt` has layouts where 1/64 px decides whether a line fits. `inside.txt` has absolute boxes among text that wraps. `inline.txt` has 620 with images in the lines: every `vertical-align` we read, also on a `<br>`, where it changes nothing, and breaks around images, in boxes from the narrowest to the widest width that changes something. `boxes-in-text.txt` has 296 with margins, paddings, borders and `position: relative` on inline elements. `inline-blocks.txt` has 300 with `inline-block` and `inline-flex` in the lines, inside each other and in flex boxes; three of them have something else that we report. `boxes-in-words.txt` has 100 with absolute boxes in inline elements with `position: relative`. `places.txt` has 600 with absolute boxes whose place depends on the text, from `make_places.mjs`. 63 of them have something that we report, and one is off by up to 1/32 px. `spaces.txt` has 1,031 with spaces and line feeds that `white-space` keeps; 62 of them have something that we report, and 54 are off by up to 1/32 px. `two-spaces.txt` has 774 with `normal` and `pre-wrap` in one text: 174 with chosen borders between the two and 600 random ones. 165 of them are reported, and 5 are off by up to 1/32 px. `content-sizes.txt` has 478 with a `width` or `height` such as `fit-content`, in blocks, flex boxes, lines of text and absolute boxes; five of them have something else that we report. `cases.tsv` has 1,978 texts and 6,162 small pages with `text-transform`. `lines.txt` has the shortest layouts we found that go wrong without one of our rules.

`page.txt` has 454 layouts of what can be outermost in a composition, inside elements with the styles that we recorded from the page of a video. It was recorded on Linux x86-64, and the same script gave the same file on arm64. Twelve more boxes in the tests come from that page itself.

`record_tags.mjs` records every computed value of about 110 tags that differs from that of a `<span>`, also in parents of 25 different weights, with styles of their own, with attributes such as `href`, and lists in each other. Each tag must have exactly these values or be refused. `tags.txt` has 360 layouts with the tags above: chosen ones, such as headings in two sections, margins that touch and flex items, and random ones. All of them match. `lists.txt` has 400 with lists without markers, links and italic and small text. Its italic font is another one, so that a wrong choice shows. Eleven of them use `font`, which is not supported yet.

`record_lists.mjs` records what `list-style` and its parts mean with every pair of 30 words and other pieces, and with random longer values. `record_links.mjs` records which of 48 values of `href` are painted as visited, on five page addresses. `record_kerning.mjs` records whether two letters are kerned where the font size changes between them: only if both sizes are the same 32-bit number. All three were recorded on Linux x86-64, and the same scripts gave the same files on arm64.

`words.txt` comes from the same script as `text.txt`. Its layouts also have every other word and spelling that the tables above list and that can move a box, such as `normal`, `em`, one to four values, or the parts of a border.

`balance.txt`, `balance-boxes.txt` and `balance-ends.txt` have 400 texts each with `text-wrap: balance`, by `record_text.mjs`. They were recorded on Linux x86-64, and arm64 gave the same files. Of these, 1, 29 and 5 are refused, 4 are up to 1/32 px off, and all others are exact. With other seeds we recorded 3,000 more and ran them once at the end: 2,886 were exact, 16 up to 1/32 px off, 96 refused, one had a kept space that was 50/64 px too wide, and one had other breaks. A few texts with inline elements in them break in another place than in Chromium, and we do not report it, because we do not know when it happens. Of 6,900 texts with elements at the ends of lines that we made to find the rules, 6 were so, and of 600 whose sides do not fit at a break, 1. A warning for texts whose second best way is nearly as even as the best does not help: to have 5 of these 7, it would also have to name 517 of 5,913 texts that are right (8.7 %).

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
