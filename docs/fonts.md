# Fonts

`pkg/font` reads TrueType fonts in pure Blood. It uses integer arithmetic only, so the same input gives the same result on every CPU.

## Use

```blood
let f = font.parse(std.sys.Fs.read("Poppins-Regular.ttf")?)?
let id = f.glyph_id('A')?      // 0 if the font has no such character
let shape = f.outline(id)?     // quadratic contours, in 1/1024 font unit, y up
let em = f.units_per_em()      // font units in one em

let size = font.px(48.0)
let run = f.shape("Hello", size, font.ShapeOptions {})?   // glyph ids and positions on one line
let line = f.line_metrics(size)?                          // ascent, descent, line gap
```

Sizes, positions and advances are `i64` in 1/65536 px. `font.px` and `font.to_px` convert from and to `f64`.

`font.parse` takes over the bytes. Everything that can fail returns one of these failures:

- `font.Malformed`: the file is damaged. It names the table and the byte offset.
- `font.Unsupported`: browsers handle this and we do not yet. `feature` names it and `message()` describes it. For text it also gives the character and its byte offset.
- `font.OutOfRange`: the size is negative or above 8192 px, or a damaged font moves glyphs by an absurd distance.

## Supported

- Tables: head, hhea, maxp, hmtx, OS/2, name, cmap formats 4 and 12, loca, and glyf with simple and composite glyphs.
- Family and style come from names 16 and 17 if present, else 1 and 2.
- Text in Latin, Greek and Cyrillic, with punctuation, currency signs, arrows, mathematical operators and geometric shapes.
- Pair kerning from GPOS (by glyph and by class, also through extension lookups), or from the kern table if GPOS does not list kerning for the script. `kerning: false` turns it off.

## Reported as unsupported

In fonts: CFF outlines, variable fonts, font collections, WOFF and WOFF2 files, colour and bitmap glyphs, fonts that only have Apple's layout tables, and fonts without a Unicode character map in format 4 or 12.

In text:

- Other scripts, right-to-left text, emoji, combining marks, control characters and invisible formatting characters.
- Characters the font lacks. A browser would try the next font.
- Any glyph substitution that browsers apply by default, such as fi in PT Serif. The check follows the font's own rules, so "fan" in PT Serif is fine and "fin" is reported.
- Digits next to U+2044, if the font can set fractions.
- Default positioning rules other than pair kerning, where a glyph in the text can start one.

A font can have rules for one language, such as Romanian. `shape` does not know the language of the text and uses the script's default rules.

## What layout must do

- **Shape each candidate line again after a break.** Kerning crosses spaces, and rules can look at glyphs on both sides, so the widths of words do not add up to the width of a line. Neither can a shaped paragraph be cut in two.
- **Pass on `lang`.** A `lang` attribute can change glyphs, so it must reach `shape`. Until `shape` takes a language, layout must report text with a `lang` attribute and not drop it.

## How Chromium lays out a line

Measured with Chromium 143.0.7499.4 on Linux, `--font-render-hinting=none`, scale factor 1. `line_metrics` follows the first two points. The rest is for the code that lays out and draws text.

- Ascent, descent and line gap come from hhea, or from the typographic values in OS/2 if the font sets that flag. Each is scaled and then rounded to a whole pixel. `line-height: normal` is their sum.
- Half of the line gap goes above the text, rounded down.
- Advances are not rounded. The width of an element is, up to 1/64 px.
- Page text uses a slightly lower size if `font-size` is not a whole number: 13.3px is set at 13.297px, a multiple of 1/64. Canvas text uses the exact size.
- A closing bracket has the script of its opening bracket, which matters for fonts with rules for each script. Chromium remembers the last 32 open brackets, and so does `shape`.
- Kerning applies across spaces in page text. Canvas `measureText` leaves it out in PT Serif.
- A `letter-spacing` other than 0 turns the fi and fl ligatures off. Pass `ligatures: false`.

## Untrusted files

Every read is checked against the length of its table. Composite glyphs may nest 8 deep and use at most 512 parts and 65,536 points, and at most 1 MB of names is read, so a small file cannot ask for unbounded work or memory.

`shape` counts every step it takes in a table, for all rules of a call together. The limit is 2,000,000 steps for a line and 3,000 more for each character. A font that needs more is reported as `Malformed` with `TooComplex`.

Each lookup is first asked which of the line's different glyphs can start its rules, and only those places are tried. So a font with hundreds of rules costs little for ordinary text. Of 23 real fonts, 17 need less than 250 steps for each character in every text that was tried. Fonts for programming need the most: 1,532 for each character in a line of nothing but `<` in JetBrains Mono. All 23 can set lines of 20,000 characters.

Fonts of up to 1 MB that were made to waste time took 27 ms at most for 1,000 characters, on one core of an Arm Neoverse-V2.
