# Style sheets

`pkg/css` splits the text of a style sheet into rules and declarations, by [CSS Syntax Level 3](https://www.w3.org/TR/css-syntax-3/) and [CSS Nesting Level 1](https://www.w3.org/TR/css-nesting-1/). It also says which declarations win for an element, and `pkg/scene` gives the element their values. [css.md](css.md) lists the properties and values that work.

`read(css)` gives:

- **Rules:** style rules, also inside each other, `@media`, `@supports`, `@layer`, `@font-face`, `@property`, `@import`, and `@keyframes`. Escapes in names are replaced.
- **Declarations:** name, value and `!important`. The value stays as written.
- **Rules it does not read:** `Unread` is a rule that Chromium knows, such as `@page` or `@container`. `Unknown` is one whose name we never asked Chromium about. Both keep their text, so that the next step can report them.
- **Dropped names:** properties and at-rules that Chromium does not know, with their lines. At most the first 100.

Wrong text is dropped as in Chromium, up to the same character. Text that ends too early is closed.

## Not checked by `read`

These need the meaning of the text, so later steps have to decide them:

- Whether a condition or a value is valid. This includes a wrong `var()` in a custom property, which Chromium drops. [Selectors](#selectors) have their own functions.
- An `@import` after other rules, which Chromium drops.
- The descriptors of `@font-face` and `@property`, and whether an `@property` is complete.

A byte order mark at the start of a file belongs to the decoding of the file. `read` takes it for a part of the text, as Chromium does in a `<style>` element.

## Selectors

`Selectors.add` reads the selectors of a style rule by [Selectors Level 4](https://www.w3.org/TR/selectors-4/), also those of a rule inside of another one, with `&`. It gives none if Chromium drops the rule. `Matcher.look` then says for one selector and one element: yes, no or *not known*. *Not known* has to be reported, if the rule would change something.

| Selectors | Answer |
|---|---|
| Tags, `*`, classes, ids, attributes, the four combinators, `&`, `:is()`, `:where()`, `:not()`, `:root`, `:scope`, `:empty`, `:first-child`, `:last-child`, `:only-child`, `:nth-child()`, `:nth-last-child()` | yes or no |
| What needs a mouse, a keyboard, a window or a scroll bar, such as `:hover`, `:focus` and `:target`, and `:host` | no, so `:not(:hover)` is yes. One case differs in a browser, see [The mouse](css.md#the-mouse) |
| `:disabled`, `:enabled`, `:checked`, `:required`, `:optional`, `:indeterminate`, `:placeholder-shown`, `:in-range` and `:out-of-range` on a `<button>` | yes or no, but `:disabled` and `:enabled` are not known for one in a `<fieldset>` |
| `:any-link`, `:link` and `:visited` on an `<a>` | `:any-link` is yes with `href`. The other two are known if it starts with `https://`, `mailto:` or `tel:`. A link to the page itself counts as visited. |
| Other states of form controls, and those of media | no for other elements, otherwise not known |
| `:has()` | yes or no in most cases, see [What is inside](#what-is-inside) |
| `:nth-child(… of …)`, `:nth-of-type()` and the like, `:lang()`, `:defined`, `:read-only`, and every other name | not known |
| `:dir()` | yes or no, see [Direction](#direction) |
| `[style]`, and attributes with a namespace such as `xlink:href` | not known |

- **The rest of a selector still counts.** `.a:lang(en)` is a clear no for an element without the class.
- **Names that we never asked Chromium about** make the whole rule *not known*, because Chromium may drop it. So do `ns|a`, a pseudo-class after a pseudo-element, functions such as `::part()` and `:lang()`, and numbers from 1,000,000,000 on in `:nth-child()`.
- **Pseudo-elements:** `Selector.pseudo_element` has the name, and the answer is about the element that it belongs to.
- **`@namespace`** can change what a tag means. `read` gives it as `Unread`, and the caller has to report it.
- **Text:** `:empty` is no for an element with any text, even a space. Comments and empty text nodes change nothing.

### Direction

`:dir(ltr)` and `:dir(rtl)` go by the attribute `dir`, never by the property `direction`. All of this is recorded.

- **The element itself, else the nearest one around it, decides**, with `dir="ltr"` or `dir="rtl"` in any case. Without any, it is `ltr`. A wrong value, such as `dir="rlt"`, counts as no attribute.
- **`dir="auto"` depends on the text**, so the answer is *not known*, also for everything inside that has no `dir` of its own. The same holds for a `<bdi>` without `dir`.
- **An `<input type="tel">`** without `dir` is `ltr` whatever is around it. A `dir` on an SVG element does nothing.
- **Other names**, such as `:dir(auto)`, match nothing. Without exactly one name, Chromium drops the rule.

This is only about selectors. In a video, `dir="ltr"` is the only value that an element can have, and every other one is BV3021.

### What is inside

`:has()` looks at what is inside of an element, by Selectors Level 4, section 4.5. `:has(> svg)` asks the children, and `:has(svg)` everything inside. Elements around the one that is asked and beside it do not count.

- **Known:** one compound in each place of the list, such as `:has(> svg)`, `:has([data-slot=action], .icon)` or `:has(button:not(:hover))`. States such as `:focus-visible` are the same inside as outside.
- **Not known:** `:has(+ p)`, `:has(~ p)`, a longer chain such as `:has(> span > svg)`, also in an `:is()` inside, and `:scope` or `&` for the element itself. If another place of the same list matches, the answer is still yes.
- **States that nothing has in a video**, such as `:hover`, decide it wherever they stand: `:has(+ span:hover)` and `:has(> a:focus > svg)` match nothing. `:has(+ span:not(:hover))` stays *not known*.
- **`html`, `body` and `head`** have children that we do not know, so a no is *not known* there.
- **The weight** is that of the heaviest selector in the list, also if another one matches.
- **A wrong selector in the list**, another `:has()` or a pseudo-element drops the rule, or its place in a list of `:is()`.

Each frame asks again, so a child that comes, goes or changes counts from that frame on.

`Index` saves asking every selector for every element. It files each one under an id, a class, a tag or an attribute that its last part needs, and leaves out those that need a mouse and the like. `Matcher.all` gives the selectors that match an element or are not known for it, in the order in which they were added. The answers are the same as those of `Matcher.look`, but take fewer steps of the limit below.

Chromium differs from the standard here, and we follow it: `[a=b s]` drops the rule, `&div` is wrong while `div&` is not, and each of the three numbers of a specificity ends at 255.

## Which declaration wins

`Styles` holds all style sheets of a project, and `Cascader.look` finds the winners for an element, by [CSS Cascading and Inheritance Level 5](https://www.w3.org/TR/css-cascade-5/). From weak to strong:

1. What the browser has for the tag, see [Tags](css.md#tags).
2. The attributes `width` and `height` of an `<img>`, see the same place. `revert` goes back behind them, `revert-layer` and `revert-rule` only to them, as recorded.
3. The style sheets: each `@layer`, then the rules without one. In each of these the higher specificity wins, then the later rule.
4. The `style` attribute.
5. Declarations with `!important` in a style sheet: first those without a layer, then the layers the other way round.

- **Shorthands** such as `margin` stand for their parts, and logical names for the side that they mean, so each part has its own winner. `all` stands for everything but `direction`, `unicode-bidi` and custom properties.
- **Only winners are reported.** A property or value that is not supported is fine where another rule wins.
- **Layers** have the order in which their names come first, over all style sheets. A name in a condition that is false does not count, and one in an `@container` always does, as recorded.
- **`revert-layer`** goes back to the layer below. With `!important` it leaves out the `style` attribute and all stronger layers too, as recorded.

These are reported if they would win for an element that is drawn, with the selector, the file and the line:

| Code | What |
|---|---|
| BV2011 | A selector that is *not known* to match, `::first-letter` and `::first-line`, and `::before` and `::after` with a `content` on the page around the video. On elements of the video [they work](#before-and-after). |
| BV2012 | A rule in an `@media` or `@supports` that is *not known*, see below, or in any `@container`. |

These are reported once for a style sheet:

| Code | What |
|---|---|
| BV2008 | `@import`. The bundler puts files of the project in its place, so this is one from another server. |
| BV2009 | A limit, see below. |
| BV2010 | A warning: a name that Chromium does not know. Names such as `-moz-…` are left out. |
| BV2012 | `@scope`, `@namespace` and unknown at-rules, an `@property` in a condition that is *not known*, and a layer whose place in the order depends on one. |

`@keyframes`, `@font-face`, `@page` and others that say nothing by themselves are not reported. What uses them is.

## Before and after

`::before` and `::after` are boxes at the start and at the end of an element, by [CSS Pseudo-Elements Level 4](https://www.w3.org/TR/css-pseudo-4/), section 4.1. `Cascader.look_part` finds their winners, and `pkg/scene` adds an element like a `<span>` for each one to a copy of the tree. The tree of the messages stays as it is.

- **`content`** can be text in quotes, also several texts and escapes such as `"\201C"`, or come from a `var()`. With `none`, `normal` or without any there is no box. All else is reported with BV2002: `attr()`, counters, pictures, quotes such as `open-quote`, and a text for screen readers after a `/`.
- **All other properties** work as on an element, and what is reported there is reported here.
- `<img>` and `<br>` have none, as recorded.
- A report calls such a box `::before of <div>`, and has the place of its element in the code.

## Conditions

`condition.blood` answers yes, no or *not known*. Rules in a condition that is false are gone, and need no support.

**`@media`**, by [Media Queries Level 4](https://www.w3.org/TR/mediaqueries-4/):

| Feature | Answer |
|---|---|
| `width`, `height`, `aspect-ratio`, `orientation`, also with `min-`, `max-`, `<` and the like | from the size of the composition, whatever the scale of the output. `em` and `rem` are 16 px, whatever the sheets say. |
| `all`, `screen` | yes |
| `print`, `speech` and old media | no |
| `prefers-color-scheme` | `light` |
| `prefers-reduced-motion` | `no-preference` |
| `resolution`, `-webkit-device-pixel-ratio` | `1dppx` times the scale of the output |
| Everything else, such as `hover`, `pointer`, `calc()` and wrong text | *not known* |

Chromium takes two sizes for the same if they differ by 0.015 px, and not if they differ by 0.016 px. In between it is *not known*. With `<` and `>` it already is with the smallest difference.

**`@supports`** says what Chromium supports, not what we do. Otherwise we would draw what a project has for old browsers. A property that Chromium does not know is a no, and a custom property a yes. For values and selectors `src/supports.blood` has recorded answers, for those that real style sheets ask about. All others are *not known*.

## Custom properties

`var()` works by [CSS Custom Properties Level 1](https://www.w3.org/TR/css-variables-1/), in style sheets and in inline styles: children take over the values, `!important` and words such as `inherit` and `revert` count, and a `var()` without a value takes its fallback. If there is none, the property is `unset`, and a `revert` in a fallback goes back to a weaker rule. Only what a `var()` asks for is worked out.

- **Variables that use each other** have no value. A fallback that is not needed does not count for that, and neither does the one of a variable in such a circle, as recorded.
- **A value that does not fit in the end** is reported with BV2002 and the text with all `var()` replaced. In a browser the property would be `unset`, but we cannot tell a wrong value from one that is only not supported here. A value that ends up empty is `unset`.
- **`@property`** counts with `inherits` and `initial-value`. With a `syntax` other than `*`, only values that mean the same everywhere are known: a plain number, `px` or `%`, and colours. Others, such as `1em` or `calc()`, are reported if a `var()` uses them.
- **A rule that is *not known* to apply** makes its variables *not known* too. It is reported if a winner uses them.
- **Limits:** a value can grow to 65,536 bytes, and 128 variables can use each other in a row. Beyond that the declaration is reported.

## The page around the video

Rules such as `*`, `div` or `body > div` also match the page in which a video is rendered. `outside.blood` has its five elements: `html`, `body`, `div#video-container`, `div#remotion-canvas` with the size of the video, and a `div` that fills it with `display: flex` and `flex-direction: column`. They were recorded from the output of version 4.0.550. The rules apply to them first, and the video takes over what children inherit: `html { line-height: 1.5; font-family: Inter }` works, and `rem` counts from `html`.

- **Nothing changes** with most properties on the outer four, because the last one is absolute: margins, sizes, `display: flex`, `overflow` and others that `FREE` lists. `check_unseen.mjs` compares pictures with and without them.
- **`body { background }`** has no effect, because the page sets it in a `style` attribute.
- **If a rule does change something**, such as `body > div { position: relative }` or a margin on all `div`, the five elements get boxes like those of the video and are painted. `overflow: hidden` on `html` or `body` then counts for the whole picture. `outside.jsonl` has the boxes and colours of 316 sheets, 300 of them random, recorded on Linux x86-64 with `record_outside.mjs`. In longer runs with 15,000 others, some on arm64, nothing differed without a report.
- **BV2013** stays for these:
    - a background on `html` or `body` that wins, because it would fill the whole picture. Set it on an `AbsoluteFill`.
    - `display` on `script`, `style` or `head`, as in `* { display: flex }`. A browser writes their text into the video.
    - rules that show other elements of the page, or that need their size. `body` has empty `div`s below the video and one far above it. How many there are depends on the version. A rule such as `div { height: 100px !important; background: blue !important }` shows them. With `div { padding: 10px; background: red }` they are below the picture, and there is no report.
    - `display: inline` on one of the five while something there can be seen, and `overflow` on `body` if `html` is a flex box.
- **Places among siblings** in `body` are *not known*. Another version may have other elements there.

Every element starts with `box-sizing: border-box`, and `body` with `margin: 0`. Every rule of the project wins against these two, except in an `@layer`. This is recorded for both: the page acts as if it had one sheet without a layer before those of the project.

## `<style>` in the video

A `<style>` in a component is a style sheet for the frames in which it is mounted. It comes after all sheets that the project imports, and several count in the order of the elements. It can change `html` and `body` too, and its `@layer`s share one order with the others. This is recorded from the output of version 4.0.550. React's `dangerouslySetInnerHTML` works for this tag only, and its value is the text.

- **Every frame reads it again**, and nothing is kept. On top of the times below, this took 0.06 ms with Tailwind CSS as the imported sheet, 0.6 ms with Bootstrap and 1.8 ms with Bulma, most of it for copying the rules of that sheet.
- **`media`** works as `@media` does, and is reported with BV2012 if it is *not known*. With a `type` other than `text/css` the text is no style sheet.
- **BV3021** reports `href` together with `precedence`, because React moves such an element out of the video, where it stays for later frames. A plain `<style>` does not have this problem. It also reports `title` and `disabled`, which can turn the sheet off.
- **`@font-face`** in a `<style>` loads no font. A text that needs the font is reported with BV4004, and BV4001 stands for a rule whose name another loaded font has.

In reports the first one is named `<style>`, the second one `<style> 2`.

## Limits

| Limit | Error |
|---|---|
| 4 MiB of text | `TooLarge` |
| 256 open brackets of any kind | `TooDeep`, with the line |
| 100,000 rules, with those inside of others | `TooManyRules`, with the line |
| 10,000 layers | `NoteKind.Limit` |
| 32 open brackets in a condition | *not known* |
| 1,024 simple selectors, such as `.a`, in the selectors of one rule | `SelectorError.TooLong` |
| 256 open brackets in a selector | `SelectorError.TooDeep` |
| 20,000,000 elements looked at with one `Matcher`, which is for one frame | `TooMuchWork` |

The work for one selector grows with its length and the number of elements that it can reach, not with their combinations.

## How it is checked

`pkg/css/testdata/cases.mjs` has style sheets of eight kinds and short texts with one question each: damaged strings, addresses and brackets, every at-rule in every place, and what a nested rule can start with. `compare.mjs` also breaks them, by chance but the same for each seed. It writes our answer out as a clean sheet and gives this one and the original to Chrome Headless Shell 161.0.8219.4. Both must give the same rules. Every rule and custom property of ours must be in Chromium too, except for the points above, which it counts.

`sheets.jsonl` has the answers for 923 texts, and the tests compare all of them. In longer runs about 130,000 texts had no difference, among them parts of the style sheets of Tailwind CSS, Bootstrap, Bulma and other public packages.

`selectors.mjs` makes random trees with text, comments and SVG, and random selectors with few names, some of them inside each other and some of them damaged. Every rule sets a custom property, and the computed styles of all elements say where Chromium applied it. A second rule with exactly the specificity that we give has to win if it comes later and to lose if it comes first. `selectors.jsonl` has 160 trees with 3,840 rules, 60 of the trees with many `:has()`. Longer runs with about 260,000 rules, among them those of Bootstrap, Bulma, Pico, KaTeX and Tailwind CSS, had no difference. One with 72,000 rules and many `:has()`, recorded on arm64, had one, in a weight and not about `:has()`: Chromium counts one class more for `:is(:scope .a::first-line)`, where the inside is wrong and has a `:scope`.

`directions.jsonl` has 300 random trees with `dir` attributes, right and wrong ones, and 35 ways to write `:dir()`, recorded in Chromium. The tests compare 2,005 of the 2,648 elements, and the other 643 depend on their text.

`has.jsonl` has 74 ways to write `:has()` with the matched elements and the weight, and 11 changes of a page with what matches after each of them. `record_has.mjs` has what we expected from the standard, written down before the first run, and nothing was different. What a frame shows cannot depend on the frames before it: `has_tests.blood` in `pkg/scene` changes, adds and removes what the rules ask for, and compares each picture with one that has seen no other frame and with a page without rules, in mixed order and with 1, 4 and 8 workers.

For every tree the tests also compare the answers of the index with those without it.

`record_cascade.mjs` in `pkg/scene/testdata` makes random pages with the five elements around them. Their rules have few properties that touch each other, such as `margin`, `margin-left` and `margin-inline-start`, with `!important`, `all` and the words such as `revert`. The tests compare all computed values of every element. `cascade.jsonl` has 100 pages. Four longer runs with 3,000 pages each had no difference in 64,990 elements. 224 more had a report instead, because of one value that Chromium drops and we refuse. Those inside of them and 67 pages were left out for the same reason. `variables.jsonl` has 80 pages that are full of `var()`, circles and `@property`. Three longer runs with 3,000 pages each had no difference in 44,832 elements. 2,743 more had a report instead, on themselves or on an element around them. By kind, 56% of the reports are a `calc()` that is wrong in a browser too, such as one that adds a plain 0 to a length, and 17% are more values than the property takes. 25% are typed `@property` values with `em` or `calc()`: a browser works these out, and we do not yet.

`conditions.jsonl` there has 100 pages with several style sheets full of `@layer`, `@media` and `@supports`. Four longer runs with 3,000 pages each had no difference in 57,826 elements. 2,405 more had a report instead, mostly because of an `@media (hover: hover)` in them. 1,475 pages were left out, because such a report was about the elements around the video. Since `font` is among the properties, two runs with 3,000 pages each had no difference in 30,000 elements.

`embedded.jsonl` has 100 pages of the same kind, where some of the sheets are `<style>` elements among the others. Two longer runs with 3,000 pages each, one of them recorded on Linux x86-64, had no difference in 23,179 elements. 1,640 more had a report, and 1,462 pages were left out as above.

`conditions.mjs` in `pkg/css/testdata` makes random conditions, also wrong ones, in windows of five sizes. `conditions.jsonl` has 1,200. Two longer runs with 80,000 had no wrong answer, and 15% were *not known*.

The browser ran on Linux arm64. On Linux x86-64 it gave the same `cascade.jsonl`, `variables.jsonl`, `embedded.jsonl`, `conditions.jsonl` (both), `names.blood` and `supports.blood`, byte for byte, and our answers had no difference in 20,000 more conditions and 7,226 more elements. The rules of public packages were compared on arm64 only.

## Time and memory

Measured in a release build on a shared Linux arm64 machine, with ten classes on each element that are typical of a video. *Styles* is what the style sheets add to a frame: finding the rules and working out which one wins. *Layout* is everything from the elements to the boxes, with the styles in it.

| Style sheet | Read, once | Styles, 100 elements | Layout, 100 | Styles, 500 elements | Layout, 500 |
| --- | --- | --- | --- | --- | --- |
| Tailwind CSS 3 | 0.9 ms | 0.7 ms | 1.7 ms | 3.4 ms | 4.8 ms |
| Tailwind CSS 4 | 1.1 ms | 0.7 ms | 1.4 ms | 3.3 ms | 4.2 ms |
| Bootstrap 5 | 9.5 ms | 0.9 ms | 1.9 ms | 5.3 ms | 6.6 ms |
| Bulma 1 | 24 ms | 1.3 ms | 1.6 ms | 7.0 ms | 7.4 ms |

Without style sheets the layout takes about 0.5 ms for 100 elements and 0.9 to 1.2 ms for 500. Nothing is kept from one frame to the next yet.

`:has()` is asked again in every frame. On a page with 2,000 elements the styles took 1.5 ms without it, 2.1 ms with ten such rules as projects write them, such as `.card:has(> svg)`, and 3.0 ms with ten that ask every element. These are medians of 41 runs.

**Stack.** One debug render with style sheets, from the rules to the display list, uses at most 2.7 MB of the 8 MiB of a thread for 255 levels of elements with a text in the last one. That is for columns inside each other, the worst of 1,577 random kinds of trees. Style sheets add less than 10 KB to it. With 511 levels it is 5.4 MB.

`conditions.mjs` also writes `src/supports.blood`, and `capture_names.mjs` asks the same browser which names it knows and writes `src/names.blood`.
