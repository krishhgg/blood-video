# Style sheets

`pkg/css` splits the text of a style sheet into rules and declarations, by [CSS Syntax Level 3](https://www.w3.org/TR/css-syntax-3/) and [CSS Nesting Level 1](https://www.w3.org/TR/css-nesting-1/). Nothing uses the package yet.

`read(css)` gives:

- **Rules:** style rules, also inside each other, `@media`, `@supports`, `@layer`, `@font-face`, `@property`, `@import`, and the name of every `@keyframes`. Escapes in names are replaced.
- **Declarations:** name, value and `!important`. The value stays as written.
- **Rules it does not read:** `Unread` is a rule that Chromium knows, such as `@page` or `@container`. `Unknown` is one whose name we never asked Chromium about. Both keep their text, so that the next step can report them.
- **Dropped names:** properties and at-rules that Chromium does not know, with their lines. At most the first 100.

Wrong text is dropped as in Chromium, up to the same character. Text that ends too early is closed.

## Not checked by `read`

These need the meaning of the text, so later steps have to decide them:

- Whether a condition or a value is valid. This includes a wrong `var()` in a custom property, which Chromium drops. [Selectors](#selectors) have their own functions.
- An `@import` after other rules, which Chromium drops.
- The descriptors of `@font-face` and `@property`, and whether an `@property` is complete.
- The contents of `@keyframes`.

A byte order mark at the start of a file belongs to the decoding of the file. `read` takes it for a part of the text, as Chromium does in a `<style>` element.

## Selectors

`Selectors.add` reads the selectors of a style rule by [Selectors Level 4](https://www.w3.org/TR/selectors-4/), also those of a rule inside of another one, with `&`. It gives none if Chromium drops the rule. `Matcher.look` then says for one selector and one element: yes, no or *not known*. *Not known* has to be reported, if the rule would change something.

| Selectors | Answer |
|---|---|
| Tags, `*`, classes, ids, attributes, the four combinators, `&`, `:is()`, `:where()`, `:not()`, `:root`, `:scope`, `:empty`, `:first-child`, `:last-child`, `:only-child`, `:nth-child()`, `:nth-last-child()` | yes or no |
| What needs a mouse, a keyboard, a window or a scroll bar, such as `:hover`, `:focus` and `:target`, and `:host` | no, so `:not(:hover)` is yes |
| `:disabled`, `:enabled`, `:checked`, `:required`, `:optional`, `:indeterminate`, `:placeholder-shown`, `:in-range` and `:out-of-range` on a `<button>` | yes or no, but `:disabled` and `:enabled` are not known for one in a `<fieldset>` |
| `:any-link`, `:link` and `:visited` on an `<a>` | `:any-link` is yes with `href`. The other two are known if it starts with `https://`, `mailto:` or `tel:`. A link to the page itself counts as visited. |
| Other states of form controls, and those of media | no for other elements, otherwise not known |
| `:has()`, `:nth-child(… of …)`, `:nth-of-type()` and the like, `:lang()`, `:dir()`, `:defined`, `:read-only`, and every other name | not known |
| `[style]`, and attributes with a namespace such as `xlink:href` | not known |

- **The rest of a selector still counts.** `.a:has(b)` is a clear no for an element without the class.
- **Names that we never asked Chromium about** make the whole rule *not known*, because Chromium may drop it. So do `ns|a`, a pseudo-class after a pseudo-element, functions such as `::part()` and `:lang()`, and numbers from 1,000,000,000 on in `:nth-child()`.
- **Pseudo-elements:** `Selector.pseudo_element` has the name, and the answer is about the element that it belongs to.
- **`@namespace`** can change what a tag means. `read` gives it as `Unread`, and the caller has to report it.
- **Text:** `:empty` is no for an element with any text, even a space. Comments and empty text nodes change nothing.

`Index` saves asking every selector for every element. It files each one under an id, a class, a tag or an attribute that its last part needs, and leaves out those that need a mouse and the like. `Matcher.all` gives the selectors that match an element or are not known for it, in the order in which they were added. The answers are the same as those of `Matcher.look`, but take fewer steps of the limit below.

Chromium differs from the standard here, and we follow it: `[a=b s]` drops the rule, `&div` is wrong while `div&` is not, and each of the three numbers of a specificity ends at 255.

## Which declaration wins

`Styles` holds all style sheets of a project, and `Cascader.look` finds the winners for an element, by [CSS Cascading and Inheritance Level 5](https://www.w3.org/TR/css-cascade-5/). From weak to strong:

1. What the browser has for the tag.
2. The style sheets: each `@layer`, then the rules without one. In each of these the higher specificity wins, then the later rule.
3. The `style` attribute.
4. Declarations with `!important` in a style sheet: first those without a layer, then the layers the other way round.

- **Shorthands** such as `margin` stand for their parts, and logical names for the side that they mean, so each part has its own winner. `all` stands for everything but `direction`, `unicode-bidi` and custom properties.
- **Only winners are reported.** A property or value that is not supported is fine where another rule wins.
- **Layers** have the order in which their names come first, over all style sheets. A name in a condition that is false does not count, and one in an `@container` always does, as recorded.
- **`revert-layer`** goes back to the layer below. With `!important` it leaves out the `style` attribute and all stronger layers too, as recorded.

The caller has to report these if they would win for an element that is drawn, with the selector, the file and the line:

| Code | What |
|---|---|
| BV2011 | A selector that is *not known* to match, and `::before`, `::after`, `::first-letter` and `::first-line`. Without a `content`, `::before` and `::after` have no box and are fine. |
| BV2012 | A rule in an `@media` or `@supports` that is *not known*, see below, or in any `@container`. |

And these once for a style sheet:

| Code | What |
|---|---|
| BV2008 | `@import`. The bundler puts files of the project in its place, so this is one from another server. |
| BV2009 | A limit, see below. |
| BV2010 | A warning: a name that Chromium does not know. Names such as `-moz-…` are left out. |
| BV2012 | `@scope`, `@namespace` and unknown at-rules, an `@property` in a condition that is *not known*, and a layer whose place in the order depends on one. |

`@keyframes`, `@font-face`, `@page` and others that say nothing by themselves are not reported. What uses them is.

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
- **`@property`** counts with `inherits` and `initial-value`. With a `syntax` other than `*`, only values that mean the same everywhere are known: a plain number, `px` or `%`, and colours. For `<color>` these are names, `#` with digits, `transparent`, `currentcolor`, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()` and `oklch()` with plain numbers, and `color-mix()` of them. What is surely no colour, such as `nocolor` or `foo(1)`, is invalid as in Chromium: the property then has its initial or inherited value, and an `@property` with such an initial value is dropped. `testdata/colors.tsv` has 1,898 values with what Chromium on arm64 says. System colours, `calc()` in a colour, `light-dark()`, relative colours and the like are reported. A length of `0` is `0px` once it is computed, so `flex: var(--l)` is `flex: 0px`. Others, such as `1em` or `calc()`, are reported if a `var()` uses them.
- **A rule that is *not known* to apply** makes its variables *not known* too. It is reported if a winner uses them.
- **Limits:** a value can grow to 65,536 bytes, and 128 variables can use each other in a row. Beyond that the declaration is reported.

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

`selectors.mjs` makes random trees with text, comments and SVG, and random selectors with few names, some of them inside each other and some of them damaged. Every rule sets a custom property, and the computed styles of all elements say where Chromium applied it. A second rule with exactly the specificity that we give has to win if it comes later and to lose if it comes first. `selectors.jsonl` has 100 trees with 2,400 rules. Longer runs with about 260,000 rules, among them those of Bootstrap, Bulma, Pico, KaTeX and Tailwind CSS, had no difference.

For every tree the tests also compare the answers of the index with those without it.

`conditions.mjs` in `pkg/css/testdata` makes random conditions, also wrong ones, in windows of five sizes. `conditions.jsonl` has 1,200. Two longer runs with 80,000 had no wrong answer, and 15% were *not known*.

The browser ran on Linux arm64. On Linux x86-64 it gave the same `conditions.jsonl`, `names.blood` and `supports.blood`, byte for byte, and our answers had no difference in 20,000 more conditions.

`conditions.mjs` also writes `src/supports.blood`, and `capture_names.mjs` asks the same browser which names it knows and writes `src/names.blood`.
