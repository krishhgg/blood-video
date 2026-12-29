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

- **BV5001:** a kind of layout that is not supported. The table below lists them.
- **BV5002:** flex boxes inside each other, so deep that measuring them takes too long. 100 levels are fine.
- **BV5003:** an image that is missing.

These layouts are refused with BV5001, because Chromium's result depends on the order in which it measures things:

| Refused | What to do |
|---|---|
| A column with `flex-wrap` that takes its width from its contents, if these have images or sizes in %, or if they wrap differently in the final width | Give the column a width, or remove `flex-wrap`. |
| A flex item stretched between top and bottom margins in %, or an image with padding in %, inside a column item whose width is not in px | Give the margins or padding in px, or give the item a width in px. |
| An item in a column that has to shrink below its own `height` and holds an image without a height in px | Set `flex-shrink: 0` on the item, or give the image a height. |
| `align-self` on an absolute box with both `top` and `bottom` that is longer than the space between them | Remove `align-self`, `top` or `bottom`. |
| `align-content` on an element that is not a flex box | Add `display: flex`, or remove it. |

## What elements start with

Every element starts with `box-sizing: border-box`, and the language of the page is `en`. That is how the pages of a Remotion project are, unlike an empty page in a browser.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/32 px in a few of them, because Chromium rounds some shares the other way. The pages in `fixtures/layout` that have no text must match exactly.

`reduced.txt` holds small layouts that once differed. Each has to match now, or be refused.

Longer runs with other seeds still find a rare flex layout that differs, about 1 in 40,000. They have sizes in % inside boxes that take their size from their contents, nested several levels deep. To make such a run, record more layouts over one of the files, for example 20,000 with seed 7, up to 4 levels deep:

```
node pkg/scene/testdata/record_boxes.mjs flex 7 20000 4 > pkg/scene/testdata/flex.txt
blood test -k "random flex"
git checkout pkg/scene/testdata/flex.txt
```

The test stops at the first layout that is off by more than 1/32 px, and shows its HTML. If there is none, only the expected numbers of refused and rounded layouts differ.
