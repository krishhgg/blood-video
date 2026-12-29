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

Not supported anywhere: `calc()`, `var()`, `inherit`, `initial`, `unset`, `!important`, escapes and comments. `hsl()` with a saturation or lightness above 100% is refused, because Chromium limits it in some forms and not in others.

## Properties

| Property | Values |
|---|---|
| `display` | `none`, `block`, `inline`, `flex` |
| `position` | `static`, `relative`, `absolute` |
| `top`, `right`, `bottom`, `left`, `inset`, `margin` and its sides | length, `%`, `auto` |
| `padding` and its sides | length, `%` |
| `width`, `height`, `min-width`, `min-height` | length, `%`, `auto` |
| `max-width`, `max-height` | length, `%`, `none` |
| `box-sizing` | `content-box`, `border-box` |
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

- **BV5001:** a kind of layout that is not supported. A column with `flex-wrap` needs a width that does not follow from its contents.
- **BV5002:** flex boxes inside each other, so deep that measuring them takes too long. 100 levels are fine.
- **BV5003:** an image that is missing.

## How it is checked

`pkg/scene/testdata/record_css.mjs` puts values together from pieces, with a fixed seed, and records what Chrome Headless Shell 161.0.8219.4 does with them: whether it takes the value, and the computed colour. The tests compare all of them. Whatever we read, Chromium must take, and each value that Chromium takes and we refuse belongs to a gap named on this page.

`record_boxes.mjs` makes random trees of boxes with random styles and records where the same browser puts each border box. The tests allow a difference of 1/32 px in a few of them, because Chromium rounds some shares the other way. The pages in `fixtures/layout` that have no text must match exactly.

Longer runs with other seeds still find a few flex layouts that differ, about 1 in 1,000. The ones we looked at have percentages or images in boxes that take their size from their contents.
