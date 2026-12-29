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
| `display` | `none`, `block`, `inline`, `flex` |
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
| `transform` | `none`, `translate`, `scale`, `rotate`, `skew` with their X, Y and `rotateZ` forms, `matrix` |
| `transform-origin` | one or two values |
| `color` | colour |
| `font-family` | list of names. `inherit`, `initial`, `unset`, `revert` and the like need quotes to be a name. |
| `font-size` | length, `%` |
| `font-weight` | `normal`, `bold`, whole numbers from 1 to 1000 |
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

- **BV4004:** the first name in `font-family` is not a loaded font, or the text has no `font-family`. A browser takes such a font from the computer if it is there, so the same video could look different elsewhere. This also holds for names such as `serif` and `system-ui`. Names after a loaded font do not matter.
- **BV4005:** the bold file is missing, or two loaded files have the same family, weight and style. Artificial bold is not supported.
- **BV4006:** the font has no glyph for a character, or needs a font feature that is not supported.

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

Known differences from Chromium:

- **1/64 px:** Chromium adds up the widths of a long text in 32 bits, in an order that we have not found. About one of 10,000 random layouts has a text that is 1/64 px wider or narrower for that.
- **A line that just fits:** if the room ends within 2/64 px of the last glyph, or of the space after it, that glyph can have the distance it has in the middle of a text instead of the one at an end. We saw this in one of 50,000 random layouts, and it moved the glyph by 0.8 px. In an element whose `letter-spacing` differs from the one around it, it moves by the difference of the two, which can be several pixels.

The place of a break was the same in all of them. It can differ in two cases, which we saw only in boxes made as wide as a part of their text:

- **A box that is 1/64 px too narrow:** if a line needs exactly 1/64 px more than there is, Chromium sometimes breaks it earlier than we do, or later. That was so in 8 of 4,000 such boxes with much kerned text. With 1/64 px more or less, all 8 were right.
- **A last glyph that moves by one pixel:** if a break moves the last glyph of a line by less than 1 px, Chromium asks if the line fits after that, and else before. Where it moves by 1 px to within 1/64 px, for example the "A" in "A “A”" in PT Serif at 52 px, we can choose the other one.

Chromium itself does not always give the same answer. It remembers how it set the first text in a font, and a later one can differ from the same text on a fresh page. We compare with a fresh page. For some kerned glyphs before a space, `Range.getClientRects()` gives other places than the picture has, or leaves the glyph out. We follow the picture and the boxes.

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser. [`page.json`](../fixtures/title-card/reference/linux-x64/values/page.json) has the recorded values.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/32 px in a few of them, because Chromium rounds some shares the other way. All 47 pages in `fixtures/layout` must match exactly, with every line of text, and every glyph within 1/32 px.

`record_breaks.mjs` records where the browser breaks lines in 5,044 short texts: every kind of character next to every other one, every character we know between letters, numbers and spaces, and random ones. `record_text.mjs` makes random texts in random boxes, and records the boxes and the characters, place and width of every line. `text.txt` has 400 of them. `edges.txt` has 150 with elements that start and end with spaces, in boxes that are as wide as a part of their text or a few 1/64 px more or less. `lines.txt` has the shortest layouts we found that go wrong without one of our rules.

`words.txt` comes from the same script. Its layouts also have every other word and spelling that the tables above list and that can move a box, such as `normal`, `em`, one to four values, or the parts of a border.

`reduced.txt` holds small layouts that once differed. Each has to match now, or be refused.

Longer runs with other seeds look for more. The last ones had no layout in 100,000 that differed without a report. To make such a run, record more layouts over one of the files, for example 20,000 with seed 7, up to 4 levels deep:

```
node pkg/scene/testdata/record_boxes.mjs flex 7 20000 4 > pkg/scene/testdata/flex.txt
blood test -k "random flex"
git checkout pkg/scene/testdata/flex.txt
```

The test stops at the first layout that is off by more than 1/32 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
