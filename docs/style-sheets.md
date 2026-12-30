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

- Whether a selector, a condition or a value is valid. This includes a wrong `var()` in a custom property, which Chromium drops.
- An `@import` after other rules, which Chromium drops.
- The descriptors of `@font-face` and `@property`, and whether an `@property` is complete.
- The contents of `@keyframes`.

A byte order mark at the start of a file belongs to the decoding of the file. `read` takes it for a part of the text, as Chromium does in a `<style>` element.

## Limits

| Limit | Error |
|---|---|
| 4 MiB of text | `TooLarge` |
| 256 open brackets of any kind | `TooDeep`, with the line |
| 100,000 rules, with those inside of others | `TooManyRules`, with the line |

## How it is checked

`pkg/css/testdata/cases.mjs` has style sheets of eight kinds and short texts with one question each: damaged strings, addresses and brackets, every at-rule in every place, and what a nested rule can start with. `compare.mjs` also breaks them, by chance but the same for each seed. It writes our answer out as a clean sheet and gives this one and the original to Chrome Headless Shell 161.0.8219.4. Both must give the same rules. Every rule and custom property of ours must be in Chromium too, except for the points above, which it counts.

`sheets.jsonl` has the answers for 923 texts, and the tests compare all of them. In longer runs about 130,000 texts had no difference, among them parts of the style sheets of Tailwind CSS, Bootstrap, Bulma and other public packages.

The browser ran on Linux arm64. On Linux x86-64 it gave the same `names.blood`, byte for byte.

`capture_names.mjs` asks the same browser which names it knows and writes `src/names.blood`.
