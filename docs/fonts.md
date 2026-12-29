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

let g = run.glyphs[0]
let mask = f.mask(g.id, size, 0, 0)?                      // 8-bit coverage, origin at (0, 0) in its pixel
```

`mask` takes the part of the glyph's position that is inside a pixel, from 0 to below `font.ONE`. `mask.left` and `mask.top` say where its first pixel goes relative to that pixel. `font.MaskCache` keeps masks up to a byte limit and draws each one once.

Sizes, positions and advances are `i64` in 1/65536 px. `font.px` and `font.to_px` convert from and to `f64`.

`font.parse` takes over the bytes. Everything that can fail returns one of these failures:

- `font.Malformed`: the file is damaged. It names the table and the byte offset.
- `font.Unsupported`: browsers handle this and we do not yet. `feature` names it and `message()` describes it. For text it also gives the character and its byte offset.
- `font.OutOfRange`: the size is negative or above 8192 px, the offset is not inside a pixel, the mask would have more than 67 million pixels, or a damaged font moves glyphs by an absurd distance.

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
- Any other positioning that browsers apply by default, such as "E˞" in Gentium Plus. Only pair kerning is applied. "Hello" is fine in the same font: a rule counts only where its glyphs, and those it needs around them, are in the text.

A font can have rules for one language, such as Romanian. `shape` does not know the language of the text and uses the script's default rules.

Both checks use one list of default features, because a font may put any feature in GSUB or in GPOS: abvm, blwm, calt, ccmp, chws, clig, curs, dist, kern, liga, locl, ltra, ltrm, mark, mkmk, rand, rclt, rlig and rvrn, and HarfBuzz's test features Harf, HARF, Buzz and BUZZ. It was measured in Chromium 161.0.8219.4 with a small font for each feature and table (`testdata/feature_fonts.py` and `testdata/capture_features.mjs` in `pkg/font`). HarfBuzz 15.0.0 has the same list without chws.

Some reports are stricter than needed. Fonts with only one of the numr and dnom features are reported at fractions. So are other positioning rules that happen to move nothing, and marks in lookups that pass over bases or ligatures.

## What layout must do

- **Shape each candidate line again after a break.** Kerning crosses spaces, and rules can look at glyphs on both sides, so the widths of words do not add up to the width of a line. Neither can a shaped paragraph be cut in two.
- **Pass on `lang`.** A `lang` attribute can change glyphs, so it must reach `shape`. Until `shape` takes a language, layout must report text with a `lang` attribute and not drop it.

## How Chromium lays out a line

Measured with Chromium 143.0.7499.4 on Linux, and the same in 161.0.8219.4, `--font-render-hinting=none`, scale factor 1. `line_metrics` follows the first two points. The rest is for the code that lays out and draws text.

- Ascent, descent and line gap come from hhea, or from the typographic values in OS/2 if the font sets that flag. Each is scaled and then rounded to a whole pixel. `line-height: normal` is their sum.
- Half of the line gap goes above the text, rounded down.
- Advances are not rounded. The width of an element is, up to 1/64 px.
- Page text uses a slightly lower size if `font-size` is not a whole number: 13.3px is set at 13.297px, a multiple of 1/64. Canvas text uses the exact size.
- A closing bracket has the script of its opening bracket, which matters for fonts with rules for each script. Chromium remembers the last 32 open brackets, and so does `shape`.
- Kerning applies across spaces in page text. Canvas `measureText` leaves it out in PT Serif.
- A `letter-spacing` other than 0 turns off liga, clig and calt, in GSUB and in GPOS. So does `font-variant-ligatures: none`. Pass `ligatures: false` for both.
- `font-variant-ligatures: no-common-ligatures` turns off liga and clig but not calt. `shape` has no option for that yet, so layout must report it.

## How Chromium draws glyphs

`mask` gives the exact area of the outline in each pixel, without hinting, contrast or gamma. Chromium differs in ways that show in its screenshots:

- **Position.** The x of a glyph is rounded to the nearest quarter pixel, halves up, and the baseline to a whole pixel, halves up. For the same pixels, round `x` that way before splitting it into a whole and a fractional part.
- **Outline.** Points act as if rounded to 1/64 px and then, vertically only, to 1/4 px. The em dash of Poppins Regular at 96 px has edges at 31.488 and 38.88 px. It is drawn from 31.5 to 38.75.
- **Contrast.** Coverage is changed depending on the text colour. The typical results for greyscale text:

| Coverage | 32 | 64 | 96 | 128 | 160 | 192 | 224 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Black text | 32 | 64 | 95 | 125 | 156 | 187 | 220 |
| White text | 44 | 80 | 112 | 143 | 172 | 201 | 230 |

- **LCD text.** On an opaque page Chromium uses coloured subpixel antialiasing unless it is started with `--disable-lcd-text`. All numbers here use that flag.

### Compared with Chromium

7,880 drawings: about 100 characters in Poppins and PT Serif, Regular and Bold, at 12, 16, 24, 48, 96 and 160 px. Up to 48 px each is drawn at x offsets of 0, 1/4, 1/2 and 3/4 px, above that at 0 and 1/4. SSIM is taken over the box around the glyph, with 7 by 7 windows, or smaller ones if the box is smaller.

| | SSIM below 0.95 | Ink off by more than 5% |
| --- | --- | --- |
| Black text on white, as drawn | 12 | 265 |
| Black text, after the contrast table | 8 | 137 |
| Black text, contrast table and Chromium's point rounding | 1 | 55 |
| White text on black, as drawn | 23 | 2,158 |

The first and last rows are this package. The two in the middle are experiments that show the cause. The black-text misses:

- SSIM: the hyphen and em dash in Poppins Regular at 96 px, 0.88 to 0.89, and at 12 px the equals sign and em dash in PT Serif Regular, 0.94, and the equals sign in PT Serif Bold, 0.70 to 0.77.
- Ink: 164 at 12 px, 67 at 16 px, 32 at 24 px, none at 48 px, 2 at 96 px and none at 160 px. The worst is 14.6% too little. About half are the characters `. : ; = + "`.

`reference_tests.blood` checks a stored sample of 424 of these drawings on every platform. 42 miss a pass line, and `testdata/known_misses.txt` lists them. The same file checks glyph ids, advances, widths and line metrics against 96 stored lines of text. `testdata/capture.mjs` records both, with Chrome Headless Shell 161.0.8219.4.

Fractional y offsets have no reference, because Chromium does not draw them.

## Speed

Glyphs per second on one core of an Arm Neoverse-V2 running Linux, release build, median of 5 runs of 1 second and the range. The machine was shared. The text is a 69-character English sentence.

| Font and size | Drawn each time | From the cache |
| --- | --- | --- |
| Poppins Regular 12 px | 303,000 (285,000 to 305,000) | 76 million |
| Poppins Regular 16 px | 281,000 (280,000 to 282,000) | 73 million |
| Poppins Regular 48 px | 130,000 (126,000 to 130,000) | 76 million |
| Poppins Regular 160 px | 41,300 (41,300 to 41,300) | 76 million |
| PT Serif Regular 12 px | 263,000 (255,000 to 267,000) | 76 million |
| PT Serif Regular 16 px | 229,000 (207,000 to 230,000) | 73 million |
| PT Serif Regular 48 px | 120,000 (120,000 to 121,000) | 75 million |
| PT Serif Regular 160 px | 40,600 (40,600 to 40,700) | 75 million |

Placing text at 16 px runs at 12.5 million glyphs per second in Poppins and 2.9 million in PT Serif, which has substitution and kerning rules to check.

The whole process peaked at 2.1 MB of memory without the cache and 2.5 MB with it. The cache itself held at most 0.44 MB, for 58 masks at 160 px.

## Untrusted files

Every read is checked against the length of its table. Composite glyphs may nest 8 deep and use at most 512 parts and 65,536 points, and at most 1 MB of names is read, so a small file cannot ask for unbounded work or memory.

`shape` counts every step it takes in a table, for all rules of a call together. The limit is 2,000,000 steps for a line and 3,000 more for each character. A font that needs more is reported as `Malformed` with `TooComplex`.

Each lookup is first asked which of the line's different glyphs can start its rules, and only those places are tried. So a font with hundreds of rules costs little for ordinary text. Of 24 real fonts, 18 need less than 250 steps for each character in every text that was tried. Fonts for programming need the most: 1,544 for each character in a line of nothing but `<` in JetBrains Mono. All 24 can set lines of 20,000 characters.

Fonts of up to 1 MB that were made to waste time took about 30 ms at most for 1,000 characters, on one core of an Arm Neoverse-V2.

Drawing has limits on points, pieces, pixels and steps too.
