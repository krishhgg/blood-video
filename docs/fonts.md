# Fonts

`pkg/font` reads TrueType fonts in pure Blood. It uses integer arithmetic, and for font sizes and widths above 256 px a few IEEE operations that no CPU may round in its own way. So the same input gives the same result on every CPU.

## Use

Layout needs four calls:

```blood
let f = font.parse(std.sys.Fs.read("Poppins-Regular.ttf")?)?
let size = font.page_size(48.0)         // from `font-size`, cut as in Chromium

let line = f.line_metrics(size)?       // ascent, descent, line_gap; line.normal_height() is their sum
let lang = font.Language.of("en")      // from the nearest `lang` attribute
let run = f.shape("Hello", size, font.ShapeOptions { language: .Some(lang) })?
// run.width, and for each of run.glyphs: id, at (byte in the text), x, y, advance
```

`ShapeOptions` also has `kerning` and `ligatures`, both on by default. `x` and `y` count from the start of the run on the baseline, with y down. See "What layout must do" below.

Drawing needs a tone, the position on the pixel grid and the cache:

```blood
let drawn = font.drawn_size(size)                             // without a transform
let cache = font.MaskCache.new(16_000_000)                    // limit in bytes, one cache for all fonts
let tone = font.Tone.from_premultiplied(1.0, 1.0, 1.0, 1.0)   // text colour as in the display list

for g in run.glyphs {
    // `left` and `baseline` are where the run starts on the canvas, in 1/65536 px.
    let (x, y) = (left + g.x, baseline + g.y)
    if font.Turn.upright(drawn).is_small() {
        x = (x + font.ONE / 8) >> 14 << 14    // to a quarter pixel
        y = (y + font.ONE / 2) >> 16 << 16    // to a whole pixel
    }
    // The first 0 is this font's number.
    let mask = cache.mask(0, f, g.id, drawn, x & (font.ONE - 1), y & (font.ONE - 1), tone)?
    // Its first pixel is at column (x >> 16) + mask.left and row (y >> 16) + mask.top. Then follow
    // mask.width by mask.height bytes of coverage, row by row.
}
```

`drawn` is the size after all transforms. Under a transform use `Turn.of` with the `page_size`: Chromium cuts the size only once, after the scale. "What a renderer does" below gives the rules. `f.mask(glyph, size, dx, dy, tone)` draws the same without a cache, and `font.Tone.of(r, g, b)` takes sRGB bytes.

For other uses, `f.glyph_id('A')?` gives a glyph id, or 0 if the font has no such character. `f.outline(id)?` gives quadratic contours in 1/1024 font unit, y up, and `f.units_per_em()` the font units in one em.

Sizes, positions and advances are `i64` in 1/65536 px. `font.px` and `font.to_px` convert from and to `f64`. For a `font-size`, use `font.page_size`.

`font.parse` takes over the bytes. Everything that can fail returns one of these failures:

- `font.Malformed`: the file is damaged. It names the table and the byte offset.
- `font.Unsupported`: browsers handle this and we do not yet. `feature` names it and `message()` describes it. For text it also gives the character and its byte offset.
- `font.OutOfRange`: the size is negative or above 8192 px, a number of the matrix is not finite or too large to compute with, the offset is not inside a pixel, the mask would have more than 67 million pixels, or a damaged font moves glyphs by an absurd distance.

## WOFF and WOFF2

Google Fonts serves WOFF2 files to Chrome. `pkg/woff` turns them, and WOFF 1.0 files, into the TrueType or OpenType file inside. Any other file comes back unchanged, so every font file can go through it:

```blood
let f = font.parse(bvideo.woff.to_sfnt(move bytes)?)?
```

It follows the W3C documents [WOFF 2.0](https://www.w3.org/TR/WOFF2/) and [WOFF 1.0](https://www.w3.org/TR/WOFF/), with the transformed `glyf`, `loca` and `hmtx` tables. Variable fonts keep all of their tables, although `font.parse` still refuses them.

- A damaged file gives `Error.Damaged` with the reason, and a font collection `Error.Unsupported`. An unpacked font can have at most 64 MiB, else `Error.TooLarge`.
- A font from a WOFF 1.0 file is the original byte for byte, if that was well formed. One from a WOFF2 file is not: the points in `glyf` can be packed in other ways, glyphs begin at even offsets, and the checksums follow from that. The tables stay in the order of the WOFF2 file.
- Metadata and private data are skipped.
- Chromium decides which damaged files count. It reads some that break the W3C documents, for example with other bytes than zeros as padding, or with bytes left over in a transformed table. It refuses some that the documents allow, such as a WOFF2 file whose total size in the header is less than the file. We tried 253 changed files in Chromium 161 and give the same answer, except:
  - Bytes after the Brotli stream of a WOFF2 file are refused, because the Brotli package cannot tell where a stream ends. Chromium ignores them.
  - A table that is there twice is refused. Chromium accepts it in WOFF 1.0 files and leaves out part of the font.
  - What an untransformed table says is not checked here, but by `font.parse`. It refuses the four files with a damaged `loca`, as Chromium does.

## Supported

- Tables: head, hhea, maxp, hmtx, OS/2, name, cmap formats 4 and 12, loca, and glyf with simple and composite glyphs.
- Family and style come from names 16 and 17 if present, else 1 and 2.
- Text in Latin, Greek and Cyrillic, with punctuation, currency signs, arrows, mathematical operators and geometric shapes.
- Ligatures, such as fi in PT Serif: every GSUB rule that puts one glyph in the place of several (lookup type 4, also through extension lookups), in any feature that browsers apply by default, and for the language of the text. `ligatures: false` turns off liga, clig and calt.
- Contextual alternates (`calt`): rules that pick another form of a letter, or a ligature, by the letters around it. Inter raises the colon between digits this way, and JetBrains Mono joins `->`. See "Contextual alternates" below.
- Pair kerning from GPOS (by glyph and by class, also through extension lookups), or from the kern table if GPOS does not list kerning for the script. `kerning: false` turns it off.

## Reported as unsupported

In fonts: CFF outlines, variable fonts with another axis than the weight, font collections, WOFF and WOFF2 files that are still packed, colour and bitmap glyphs other than PNG pictures in `CBDT`, fonts that only have Apple's layout tables, and fonts without a Unicode character map in format 4 or 12.

In text:

- Other scripts, right-to-left text, emoji, combining marks, control characters and invisible formatting characters.
- Characters the font lacks. A browser would try the next font.
- Any other glyph substitution that browsers apply by default, such as most local forms (locl), and the rules of `calt` that are listed under "Contextual alternates". The check follows the font's own rules, so "Ţara" in PT Serif is reported in Romanian and fine in English.
- A ligature that its font calls a mark, and one around glyphs that its rule passes over.
- Digits next to U+2044, if the font can set fractions.
- Any other positioning that browsers apply by default, such as "E˞" in Gentium Plus. Only pair kerning is applied. "Hello" is fine in the same font: a rule counts only where its glyphs, and those it needs around them, are in the text.

The checks use one list of default features, because a font may put any feature in GSUB or in GPOS: abvm, blwm, calt, ccmp, chws, clig, curs, dist, kern, liga, locl, ltra, ltrm, mark, mkmk, rand, rclt, rlig and rvrn, and HarfBuzz's test features Harf, HARF, Buzz and BUZZ. It was measured in Chromium 161.0.8219.4 with a small font for each feature and table (`testdata/feature_fonts.py` and `testdata/capture_features.mjs` in `pkg/font`). HarfBuzz 15.0.0 has the same list without chws.

Some reports are stricter than needed. Fonts with only one of the numr and dnom features are reported at fractions. So are other positioning rules that happen to move nothing, and marks in lookups that pass over bases or ligatures.

### Languages

A font can have rules for one language. PT Serif has other forms of Ş and Ţ for Romanian, for example. `ShapeOptions.language` takes the nearest `lang` attribute: `font.Language.of("ro")`.

- `shape` uses the font's rules for that language, or the script's default ones if it has none. Kerning is applied. Ligatures are too. Any other substitution is reported, with the tag `locl` for local forms, and only if the text contains such a glyph.
- Which rules belong to a tag was measured: all two-letter codes, with common scripts and regions. For Chinese only plain `zh` counts, because there regions and scripts change the rules. For other tags, such as `fil`, `zh-TW` or `el-polyton`, we do not know the browser's choice. If any language's rules would change the text, `shape` reports `Feature.Language`.
- Without a language, text counts as English. Chromium takes the language it runs in when a page has no `lang`, or an empty one: English with `LANG` unset, C or English, and Romanian with `LANG=ro_RO.UTF-8`. We fix it to English, so that all machines agree. Page settings such as `navigator.language` do not matter. A `Content-Language` meta tag does, and counts as `lang` on the page.

## What layout must do

- **Shape each candidate line again after a break.** Kerning crosses spaces, and rules can look at glyphs on both sides, so the widths of words do not add up to the width of a line. Neither can a shaped paragraph be cut in two. In a font with contextual alternates, a line can also keep forms that depend on text beyond its end: see "Contextual alternates" below.
- **Pass on the script.** Spaces, digits and punctuation take the script of the text around them, in the whole paragraph. That goes across elements, fonts, `<br>` and wrapped lines, but not into or out of an absolutely positioned element. So ask `font.scripts_of` for the text of the whole paragraph, and give `shape_part` each run with its part of that list. `shape` only looks at its own text. The rules, also for text without letters, are below. Recorded in Chromium 161.0.8219.4 on Linux x86-64 with a font that kerns differently for each script. `testdata/scripts.tsv` has 408 texts in PT Serif with the Cyrillic letters from a second file. All are placed as in Chromium, up to 1/32 px. If each run is shaped with `shape` alone, 34 of them are off by more than half a pixel.
- **Expect fewer glyphs than characters.** `at` of a ligature is the byte of its first character. The next glyph's `at` tells where it ends. See "Ligatures" below.
- **Pass on `lang`.** A `lang` attribute can change glyphs, so the nearest one must reach `shape`.

### Weights in one file

A variable font covers a range of weights in one file. Widths, outlines, kerning and line heights follow the weight. A glyph that the font replaces at some weights is reported there. A page chooses the weight with `font-weight`: see [css.md](css.md#text).

```blood
let weight = f.weight_at(600, 100, 900)?       // font-weight, then the range in @font-face
let run = f.shape(text, size, font.ShapeOptions { weight })?
let line = f.line_metrics(size, weight)?
let mask = f.mask_turned(run.glyphs[0].id, weight, font.Turn.upright(size), dx, dy, tone)?
```

Equal `Weight` values give equal glyphs in the same font, so a cache can use them as part of its key.

This is how Chromium 161.0.8219.4 finds a width. Each step was checked against its output. That the weight goes from 1/65536 to 1/16384 is in the [OpenType specification](https://learn.microsoft.com/en-us/typography/opentype/spec/otvaroverview). For the other roundings several forms were compared with recordings. For some of them our notes do not show whether the idea or the recording came first:

1. The weight is held inside the range of the `@font-face`, whichever end comes first, and then inside the axis of the font.
2. Its distance from the font's own weight, as a part of that side of the axis, is rounded to 1/65536. `avar` bends it, the result is rounded to 1/65536 again and then to 1/16384.
3. At the font's own weight nothing changes, whatever the tables say. Elsewhere the changes from `HVAR` are added up and rounded to a whole font unit, halves up. How much of a change applies, between the ends of its region and its peak, is rounded to 1/65536 before. No glyph gets narrower than 0.
4. From there it goes on as in any other font.

`testdata/variable_font.py` builds two fonts whose widths show each of these steps, and `testdata/capture_variable.mjs` records them at 868 settings of weight and range on Linux x86-64. `variable_tests.blood` checks that all 11,284 widths are the same. In 31 variable fonts from Google Fonts, 65,472 widths at 200, 16 and 13.3 px were compared too, and all are the same up to the 1/64 px that a page can tell.

Chromium loads a font whose `HVAR` is damaged, unless the table is empty, and the widths then change only as far as it can read them:

- If the regions or the rows of the map end outside of the table, no width changes.
- If the head of the map cannot be read or has an unknown format, the font counts as one without a map.
- A list of changes that ends outside of the table or names a region that does not exist changes nothing.
- Versions are not looked at.

`font` does the same. `testdata/variable_damage.tsv` holds the answers for 3,516 copies of the two fonts, cut off or with one byte changed. 3,441 give the widths of Chromium. The other 75 have a glyph more than 32,767 px wide, where Chromium's numbers overflow. These fail with `OutOfRange`.

Only whole numbers are taken for the weight. Chromium seems to cut others to a quarter: 433.3 gave the widths of 433.25. Fonts with other axes or with version 2 of `avar` are refused.

#### Outlines

`gvar` lists for each glyph how its points move. This is what Chromium does with it:

1. Points that a set of moves does not name follow the named ones before and after them on their contour, as the specification describes.
2. The moves of all sets are added up. The moved point is rounded to 1/64 font unit, halves up.
3. A part of a composite glyph moves by whole font units, rounded halves up. If the font scales the offset of a part (`SCALED_COMPONENT_OFFSET`), that does not scale its move.
4. The origin of the glyph can move too. It moves by whole units as well, but in a font without `HVAR` a simple glyph's moves by 1/64.
5. In a font without `HVAR`, a glyph gets wider by the distance that its origin and its end move apart, rounded to a whole unit. A composite glyph that takes the width of one of its parts gets wider by as much as that part.

`testdata/moves_font.py` builds two fonts for these steps, with 16 units to an em, so that a whole unit is easy to see. `testdata/capture_moves.mjs` records them on Linux x86-64: 309 rows of widths, which are all the same, and 480 drawings, with an SSIM above 0.96 and ink within 3%. Among them are contours that overlap at some weights only. The rounding to 1/64 was found with real fonts, and an independent measurement of single points confirmed it exactly.

32 variable fonts from Google Fonts were compared at 13, 48 and 160 px and at weights 250, 333, 450, 617 and 755, with 40 letters each. JetBrains Mono, the only one without `HVAR`, is among them. Of 19,200 drawings, 90 are of six letters that their font replaces by another glyph at some weights (`rvrn`), such as a dollar sign without the inner bar. `shape` reports those. For the other 19,110:

| Size | Lowest SSIM | Mean SSIM | Ink | Outside the pass lines |
|---|---|---|---|---|
| 13 px | 0.967 | 0.9992 | 0.933 to 1.069 | 13 |
| 48 px | 0.990 | 0.9994 | 0.984 to 1.021 | 0 |
| 160 px | 0.994 | 0.9992 | 0.995 to 1.007 | 0 |

The 13 miss the line for ink, which is 5%. Each of them has an SSIM of at least 0.967. A thin edge there lies close to where Chromium fills one more quarter of a pixel. The last column has the ink of a static cut of the same weight, made with fontTools 4.63.0. It misses in 4 of the same letters. In most others it is close, since the points of a cut are rounded to whole font units, which moves that edge.

| At 13 px | Letter | SSIM | Ink | Ink of a static cut |
|---|---|---|---|---|
| Lora 250 | Ö | 0.989 | 1.054 | 1.054 |
| Lora 333 | Ö | 0.989 | 1.054 | 1.054 |
| Manrope 450 | t | 0.981 | 1.069 | 0.998 |
| Montserrat 250 | ç | 0.994 | 1.059 | 1.005 |
| Raleway 250 | 0 | 0.984 | 0.938 | 0.940 |
| Raleway 333 | 0 | 0.990 | 0.949 | 0.952 |
| Roboto 250 | o | 0.991 | 0.948 | 0.997 |
| Saira 250 | & | 0.994 | 1.052 | 1.006 |
| Source Sans 3 250 | o | 0.973 | 1.068 | 1.008 |
| Source Sans 3 250 | $ | 0.991 | 1.051 | 1.005 |
| Source Sans 3 250 | ö | 0.986 | 1.060 | 1.007 |
| Source Sans 3 250 | ø | 0.967 | 1.068 | 1.020 |
| Space Grotesk 250 | 8 | 0.987 | 0.933 | 0.933 |

A damaged `gvar` does not stop Chromium from loading a font, unless the table is empty. It reads the moves for widths and for drawing in two ways, which disagree about damaged numbers. `font` never draws something else than Chromium: it gives the same, or it fails with `Malformed` when the glyph is used. `testdata/moves_damage.tsv` holds the answers for 2,768 copies of a font with one byte of `gvar` changed. Of 47,056 glyphs in them, 45,701 have the widths of Chromium and, where the recording can tell, its drawing. 1,355 fail. Two things are taken over from Chromium: a table whose head cannot be read counts as missing, and a set that asks for a peak that is not there is left out.

`parse` refuses a font in which a set of moves has its peak at the font's own weight. In Chromium such a set can change widths even at that weight, where `font` moves nothing. None of 548 families from Google Fonts has one.

On one core of an Arm Neoverse-V2, another weight costs 0.3 to 0.6 µs more for each outline, on top of about 8 µs for a mask at 48 px. The masks of 101 letters take 57 to 66 KB there, and each weight needs its own. One request may move 4,194,304 points in all. Each point of a glyph counts once itself, and once more for each composite glyph that it is in, and each part counts 8. The heaviest glyph of 495 variable fonts from Google Fonts needs 41,576, and fonts of up to 144 KB that were made to waste time took 50 ms at most for a glyph.

#### Kerning, replaced glyphs and line heights

- **Kerning.** The changes of the values in GPOS are in `GDEF`. Chromium does not round them, neither the sum nor how much of each change applies. At the font's own weight there are none. An offset to a change that cannot be read counts as no change. Chromium scales a value and its change each by itself and rounds both to 1/65536 px. `testdata/repeats.tsv` has the widths of 1,024 times the same pair, which show this: all 252 are the same.
- **Replaced glyphs.** GSUB and GPOS can list other lookups for a feature, under conditions on the weight. The first entry whose conditions all hold counts, with both ends included. No conditions always hold, and one of an unknown kind never does. Chromium reads these lists in fonts without an axis too, as at the font's own weight. `shape` uses the lookups they lead to, so a replaced glyph is reported like any other, mostly with the tag `rvrn`.
- **Line heights.** `MVAR` can change ascent, descent and line gap (hasc, hdsc, hlgp), whichever table they come from. Each change is rounded to a whole font unit. The changes of the `usWin` values (hcla, hcld) have no effect.

`testdata/pairs_font.py` builds fonts for all of this, and `testdata/capture_pairs.mjs` records them on Linux x86-64: 3,975 widths of kerned pairs, 308 rows of replaced glyphs and 195 line heights. All are the same.

485 variable families from Google Fonts were compared with their Latin letters at five weights, 237 short texts each. 564,157 widths could be set. All are the same except for 4, which are off by 1/64 px. So are all 4,850 line heights. The four lie 1/65536 px above a step of 1/64 px. Chromium adds up widths in 32 bits, which cannot hold that much of a width above 256 px. In a box that fits exactly, this can move a line break. 10,568 texts were reported, 528 of them because of `rvrn`. Ten more families were refused, because they have colour glyphs.

If one of these tables is damaged, Chromium ignores all of it or uses parts of it, and `font` fails with `Malformed` or gives the same as Chromium. `testdata/pairs_damage.tsv` has the answers for fonts with one byte of `GDEF`, `GSUB` or `MVAR` changed. `testdata/parts_damage.tsv` has them for 2,414 copies of two fonts in which all five parts of `GDEF` are filled. 1,639 give the widths of Chromium, 775 fail, and none gives other widths.

- Chromium ignores all of `GDEF`, and with it the kerning by weight, if one of its parts reaches past the end of the table. It accepts parts in an unknown format, glyphs that are not in the font and lists in a wrong order.
- An offset of 0 to a list of changes means that there is none. That is no damage.
- `MVAR` with records longer than 8 bytes fails. Chromium accepts it. No family above has one.

## How Chromium lays out a line

Measured with Chromium 143.0.7499.4 on Linux, and the same in 161.0.8219.4, `--font-render-hinting=none`, scale factor 1. `line_metrics` follows the first two points. The rest is for the code that lays out and draws text.

- Ascent, descent and line gap come from hhea, or from the typographic values in OS/2 if the font sets that flag. Each is scaled and then rounded to a whole pixel. `line-height: normal` is their sum.
- **Known difference:** where a scaled descent or ascent is exactly half a pixel, Chromium sometimes rounds it down, and we always round it up. Our line is then 1 px taller, without a warning. We do not know the rule. In a local Chromium 161 on Linux arm64, 15 fonts of one weight at the 193 whole sizes from 8 to 200 px had 58 such descents in 2,895. Chromium rounded 4 of them down, all in Bebas Neue, at 105 and 195 px. It also rounded 2 of 58 such ascents down.
- Half of the line gap goes above the text, rounded down.
- Advances are not rounded. The width of an element is, up to 1/64 px.
- Text has a slightly lower size if `font-size` is not a whole number, in a page and on a canvas. Chromium cuts it to two decimals, in 32 bits, so that 8.4px gives 8.39px (`page_size`). Below 256 px it draws the glyphs at that size cut to a multiple of 1/64 px: 13.3px at 13.297px. `drawn_size` gives that size.
- `shape` gives glyphs these exact widths, as recorded in `testdata/widths.tsv`. Kerning uses `page_size`, cut to 1/65536 px: Chromium keeps the size of a font unit in 32 bits, cut to 1/4294967296 px, and rounds each move to 1/65536 px (`testdata/kerning.tsv`). Below a font size of 1/64 px, `shape` leaves kerning out, and Chromium does not. For the glyphs, Chromium first rounds the size of a font unit at the drawn size to 1/4194304 px, and then the width of the glyph to 1/65536 px. Above 256 px it takes the width at 64 px, enlarges it in 32 bits, and cuts it to 1/65536 px.
- A closing bracket has the script of its opening bracket, which matters for fonts with rules for each script. An opening bracket still counts after its pair is closed, so in "(A) Б)" both closing ones are Latin. Chromium remembers the last 32 open brackets, and so does `shape`. That is recorded in `testdata/brackets.tsv`, on Linux x86-64: with 0 to 70 brackets between the two of a pair, the opening one counts up to 31 and not from 32 on. 301 random texts with many open brackets agree. A limit of 31 would be wrong in 7 of the 513 texts, and one of 33 in 15.
- Text without any letter is set by the font's rules for Latin if every character is in U+0020 to U+00FF or U+2010 to U+2027, such as "11". With any other one, such as "€11" or "11→", it is set by the font's default rules. If the font has none of the one kind, the other counts. The language does not matter. Noto Serif JP has other digits in the two.
- Four characters go with some scripts only, and cut the text next to the others: `·` (Latin, Greek, Coptic), the narrow space U+202F (Latin, Mongolian), U+02CD (Latin, Lisu) and U+0375 (Greek, Coptic). So "от 1 000 ₽" is cut before the narrow space. The new stretch reaches to the next letter. If neither a letter nor another of the four decides, U+0375 is Greek. The other three are set by the font's rules for Coptic, Mongolian or Lisu, or by its default ones if it has none for that script, or else by those for Latin. No kerning reaches across a cut. `shape` does the same, and refuses the text only if the font has rules for one of those three scripts and Chromium would take them. If only one script fits two of the characters, it counts: "1· 1" is Latin. `testdata/cuts.tsv` has 1,204 texts in five fonts, and `cut_tests.blood` checks them.
- A few more characters belong to some scripts only: U+02BC, U+02C7, U+02C9 to U+02CB, U+02D7, U+02D9, U+0374, U+204F, U+205A and U+205D. Where Chromium would set them, and the digits after them, by the rules of a script that is not supported, `shape` refuses them, whatever the font has.
- All of this was measured in Chromium 161.0.8219.4 on Linux x86-64 for all 867 shared characters, alone and next to Latin, Greek and Cyrillic letters, with a font that has other rules for each of 60 scripts. Thirteen of the characters were also tried with 693 language tags.
- Chromium looks at the whole paragraph for this, also across elements and line breaks. So does `scripts_of`. `shape` sees only the text that it is given.
- Where these rules come from: that shared characters take the script of the character before them, and that both brackets of a pair have the same script, is in [Unicode Standard Annex #24](https://www.unicode.org/reports/tr24/tr24-39.html#Common), section 5.1. The annex leaves the rest open, so we measured it: the start of a text, a second closing bracket, how many open brackets count, text without letters, and how far a paragraph reaches (`pkg/font/testdata/scripts.tsv`, `cuts.tsv`, `brackets.tsv` and `pkg/scene/testdata/paragraph-scripts.txt`).
- Text that counts as Mongolian gets no `letter-spacing`, except after spaces and no-break spaces, whatever rules the font has. So in "от 1 000 ₽" there is none after the narrow space and the zeros. `joined_bytes` tells this for a whole paragraph, and the page layout uses it.
- Kerning applies across spaces in page text. Canvas `measureText` leaves it out in PT Serif.
- A `letter-spacing` other than 0 turns off liga, clig and calt, in GSUB and in GPOS. So does `font-variant-ligatures: none`. Pass `ligatures: false` for both.
- `font-variant-ligatures: no-common-ligatures` turns off liga and clig but not calt. `shape` has no option for that yet, so layout must report it.

### Ligatures

`shape` follows the OpenType specification. Two points that it leaves open were recorded in Chromium 161.0.8219.4 on Linux x86-64, with 542 small fonts (`testdata/ligature_fonts.py` and `testdata/capture_ligatures.mjs`):

- The font's lookups apply in their order, whatever features they belong to. Only those of rvrn go before all others. That holds for all 506 pairs of default features.
- A lookup can pass over ligatures or bases. What a new ligature is, the font's table of glyph kinds (GDEF) says. If the font has no such table, a new ligature counts as a ligature and every other glyph as a base.

`shape` gives the same glyphs for all 506 pairs and for 26 of the 36 other fonts. It reports the other 10. `testdata/ligatures.tsv` holds 72 lines of PT Serif with the glyph ids, places and widths from Chromium. All are equal, up to 1/64 px.

These rules are for the code that lays out text. They were recorded in the same version, in PT Serif, Roboto, Lato and Cormorant Garamond at 60 px:

- **Across elements:** a ligature also forms across `<span>`s and separate text nodes, if both sides have the same font, size, language and font settings. A different colour, background, underline, opacity or `position: relative` does not prevent it. The element with its first letter gets the whole width and the whole glyph, in its colour. The rest gets width 0.
- **None forms** across a different `lang`, `letter-spacing`, `font-kerning`, weight or size, across padding, a margin or a border, an inline block, `unicode-bidi: isolate` or an absolutely positioned element, even an empty one.
- **Letter spacing** turns ligatures off, even 0.001px.
- **Line breaks:** each line is shaped by itself. A break inside "ffi" gives "f" and an fi ligature, for example. A soft hyphen where the line does not break leaves the ligature whole.

### Contextual alternates

A rule of `calt` looks at a few glyphs before and after a place, and calls another lookup there. `shape` applies such a rule if it calls one lookup, for one glyph (type 1) or for a ligature (type 4). The rules are those of the OpenType specification, types 5 and 6:

- The first rule that matches at a place counts, also if it changes nothing. The lookup goes on behind the glyphs that the rule matched.
- A rule sees the glyphs before its place as the same lookup left them, and those after it as they were.

Recorded in Chromium 161.0.8219.4 on Linux x86-64, because the documents leave it open or because it matters for lines:

- A rule also works across elements that differ only in colour, and across spaces.
- **The end of a line:** if a space follows the last letter and the line starts at the left, the letters keep the forms that they have in the unbroken text, also if the letter that caused them is on the next line. In lines that are centred or right-aligned, and where no space follows, the end is set again without the text behind it.
- **The start of a line** is set again up to the next place that no rule looked across. All behind it stays as in the unbroken text.
- **Room:** a line has to fit with the forms of the unbroken text too, also if its end is then set again and gets narrower.
- **The narrowest width** of a box comes from the unbroken text, so there both sides keep their forms.

`Run.reaches` lists the stretches that rules looked at, so that layout knows these places. The width does not tell, because another form can be as wide as the usual one.

`testdata/alternates_font.py` builds a font with seven such rules, and every form in it has a width of its own. `testdata/alternates.tsv` has 1,476 texts with the glyphs, places and widths from Chromium. All 1,376 that `shape` can set are equal, up to 1/64 px; the other 100 use values of `font-variant-ligatures` for which it has no option. `pkg/scene/testdata/alternates.txt` has 600 random layouts with lines that end inside such stretches, and `text_tests.blood` finds all of them exact. So were 1,800 others that nobody had looked at before. All of this was recorded on Linux x86-64.

Of the 50 most used families of Google Fonts, 15 have rules in `calt`. They are not in the repository, so they were compared once with Chromium on Linux arm64, with texts that nobody had looked at before. Of 900 texts, 895 have the same glyphs, places and widths, up to 1/64 px, and in the other 5 the font has no "↑". Of 1,500 random boxes with lines, 1,458 are exact in every line, and 42 are reported, because a line could break inside of a ligature such as the arrow for `->`.

Reported as unsupported in `calt`, by name and only where the rule would match: a rule without context for one glyph, one that calls several lookups, one that calls a lookup of another type or with other flags, other forms to choose from (type 3), rules that work backwards (type 8), and a glyph that becomes a mark. So is all text with separate combining marks.

## Drawing like Chromium

`mask` starts from the exact area of the outline in each pixel, without hinting. Two steps then make it look like Chromium. They are always on. Tests can switch each one off.

### Step 1: rounding the outline

`rounding.blood`, before filling, at every size:

1. Points are rounded to 1/64 px, turned, and then their height is rounded to 1/4 px, halves up. `Turn.of` and `place` in `raster.blood` do this in four steps:
   1. The numbers of the matrix go to 1/1024, halves up.
   2. The size is the font's `page_size` times how much higher the matrix makes the text, cut to 1/64 px. For a turned or skewed matrix that factor is `|ad - bc| / sqrt(a² + b²)`, with the rounded numbers.
   3. The size of a font unit goes to 1/65536 of 1/64 px, halves up. Each point is multiplied by that and goes to 1/64 px, in both directions, before any turn. Where a font leaves out the point between two control points, the middle of the two rounded points is cut to 1/64 px, towards the baseline and the left edge of the glyph, so towards zero.
   4. What is left of the matrix without that factor turns the points. They are not rounded to 1/64 px again. Then come the heights to 1/4 px. Halves go up in the font, except that a height exactly between two quarters goes down on the screen.

   Above 256 px points are rounded at 64 px in the same way, and then enlarged with the numbers of the matrix as they are. Their curves are off as far as those of any path, see [Large letters](#large-letters).
2. A curve that turns up or down is cut where it turns. Each part becomes 2 straight pieces if it bends less than 3.75 px, 4 below 15.75, 8 below 63.75, and so on: each limit is 1/4 px below a power of four. The bend is `|P0 - 2 P1 + P2|`, taken as the longer of x and y plus half of the shorter. The upper end goes to 1/4 px, and the whole part moves with it. Then each inner point is rounded, from the upper end down. If it lies at least 2 px below the point before it, both not rounded, its height goes to the nearest whole row, and it moves sideways with the line that comes from the rounded point before it. Else its height goes to 1/4 px and it does not move sideways. All halves go towards larger y, which is down in the picture. A point that would lie below the rounded lower end moves up to it, and one that is not below the rounded point before it is left out.
3. A glyph that is a single upright rectangle and spans 3 to 32 pixel columns, such as a hyphen, keeps its height to 1/64 px. For large ones this is probably wrong, see [Single glyphs](#single-glyphs).

### Step 2: contrast

`tone.blood`, after filling, up to 256 px per em. A table replaces each coverage value. There are 8 curves of 256 bytes, from black text, which gets slightly lighter edges, to white text, which gets bolder ones. `Tone` picks the curve from the text colour: each channel keeps its top 3 bits, and `(54 r + 183 g + 19 b) / 256` is divided into 8 equal parts. The background and the opacity play no part.

| Exact coverage | 32 | 64 | 96 | 128 | 160 | 192 | 224 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Black text | 32 | 64 | 95 | 125 | 156 | 187 | 220 |
| White text | 44 | 80 | 112 | 143 | 172 | 201 | 230 |

### Overlapping contours

Many fonts build letters from contours that overlap. A mask counts such an area once. It fills by the nonzero rule: a spot is inside if the contours around it, plus 1 for each that turns one way and minus 1 for each that turns the other, do not add up to 0. So contours that turn the same way are one shape, and one that turns the other way cuts a hole.

Chromium does the same, whether the font sets the overlap flags of the glyf table or not. `testdata/capture_overlaps.mjs` records it on Linux and `overlap_tests.blood` checks it:

- 180 shapes of overlapping boxes, 60 of them composite glyphs: no pixel differs by more than 2 of 255.
- 180 random shapes with slanted edges: the mean difference per edge pixel is 2.1 to 2.7, against 2.1 for triangles without overlaps. 10 of about 5,100 edge pixels differ by more than 64, and the most by 103. They are where contours of opposite directions meet, or where one contour crosses itself. Our values there are the exact area. Chromium gives more in some and less in others.
- 17 letters of Gentium Plus at 16 and 48 px: SSIM of at least 0.997, ink within 1.2%.

Poppins and PT Serif do not set the flags. In each of the four files one glyph changes through this rule.

### Where this comes from

The two steps were checked against Chromium's output for shapes that are not letters. Not every idea came from there. That points go to 1/64 px is in the [OpenType specification](https://learn.microsoft.com/en-us/typography/opentype/spec/ttch01). That contrast stops above 256 px, and that rectangles of 3 to 32 columns keep their height, was expected from general knowledge of such libraries before recordings confirmed it. For some other parts our notes do not show whether the idea or the recording came first. No renderer's code was read. `testdata/look_font.py` builds such shapes and `testdata/capture_look.mjs` records them. `look_tests.blood` checks against that record:

- The curve is right for all 512 combinations of the top 3 bits, and for 57 more colours.
- The 8 curves equal the measured ones.
- Rounding lowers the mean difference per edge pixel, of 255, from 7.1 to 2.1 for random triangles, from 11.0 to 2.0 for random curved shapes and from 3.8 to 0.2 for rectangles. These shapes were not used to find the rules.

Sizes, scales and turns were measured with staircases, whose steps end at 940 heights. `testdata/edges_font.py` builds them. Three recordings on Linux x86-64 have 445,276 heights at up to 256 px in the lowest 97.5% of the em, and the rule is right for all of them. Not every part of it was found from the recordings:

| Part of the rule | Where it comes from |
| --- | --- |
| Matrix to 1/1024 | Found from the first recording: the size that fits each setup best, then nine steps compared |
| Size cut to 1/64 px | Found from the first recording: the sizes that fit are whole numbers of 1/64 px |
| Font unit to 1/65536 of 1/64 px | Known before and documented, then confirmed. FreeType's [reference](https://freetype.org/freetype2/docs/reference/ft2-sizing_and_scaling.html) describes `x_scale` and `y_scale` as "a 16.16 fractional scaling value to convert" metrics "from font units to 26.6 fractional pixels". The [OpenType specification](https://learn.microsoft.com/en-us/typography/opentype/spec/ttch01) says: "TrueType describes pixel coordinates to the nearest sixty-fourth of a pixel." That halves go up was measured. |
| Points rounded at that size, turned after it | Expected before and documented, then confirmed. FreeType's [reference](https://freetype.org/freetype2/docs/reference/ft2-glyph_retrieval.html) says that a glyph is "scaled to device pixels" and that "the loaded glyph may be transformed". The second and third recording decide it against the other order. |
| Above 256 px, points rounded at 64 px and enlarged | That large text can be drawn at one size and enlarged is general knowledge, source unknown. The 64 px were found by comparing the sizes 32, 64, 128, 256, 1000 and 2048 px and no such size with recorded heights. Letters compared with paths confirm the border at 256 px, see [Large letters](#large-letters). |
| The point between two control points cut towards zero | General knowledge of such libraries, source unknown, then confirmed. Not rounded, down, up, away from zero and to 1/32 px were compared with recordings, and all are worse. |

The second and third recording were made to check the rule. Each form was compared on the 84,600 heights of one series of scales:

| Matrix rounded to | Size cut to 1/64 px | Font unit rounded | Heights wrong |
| --- | --- | --- | --- |
| not rounded | no | no | 2,277 |
| not rounded | yes | no | 1,994 |
| 1/512 | yes | no | 4,049 |
| 1/1023 | yes | no | 1,059 |
| 1/1025 | yes | no | 1,867 |
| 1/2048 | yes | no | 2,014 |
| 1/1024, always down | yes | no | 3,837 |
| 1/1024 | no | no | 1,183 |
| 1/1024 | yes | no | 114 |
| 1/1024 | yes | yes | **0** |

Of 79,288 heights at sizes that are not a multiple of 1/64 px, 2,144 are wrong if the size is also cut before the scale, and none if it is only cut after it. Above 256 px the rule is right for all 14,480 heights in the lowest 96% of the em, and 988 were wrong before. Five letters under 52 matrices, turned, skewed and stretched, had 1,031 pixels that were off by more than 20 of 255. Now there are none, and the largest difference is 15.

`edge_tests.blood` checks 47 of the setups with staircases and 14 of the matrices. The setups were picked so that every form above fails in some of them. `testdata/capture_edges.mjs` records them.

#### Large letters

Chromium draws letters above 256 px as paths, with the points of the outline rounded at 64 px and enlarged. We recorded 8 characters in Poppins Bold and PT Serif Regular at ten sizes from 200 to 400 px on Linux x86-64, and drew the same outlines as `<path>` in the same browser. Up to 256 px letter and path differ. At 256.5 px and more, 75 of 96 letters have no pixel that is off by more than 2 steps from the path. 21 have some, up to 42 pixels in a letter and up to 52 steps. We did not look for the cause.

Our letters against Chromium's in the same recording:

| | Letters | Lowest SSIM | Pixels over 2 steps in a letter, median and most | Largest difference |
| --- | --- | --- | --- | --- |
| Up to 256 px | 64 | 0.9998 | 258 and 526 | 18 |
| Above 256 px | 96 | 0.9989 | 430 and 1,006 | 112 |

So single pixels on the curves of large letters are further off. It is the difference that all our [paths](drawing.md#paths) have: in six letters at 300 px, the code for paths misses by as much in the same places. As an example, a "3" of 300 px has 411 pixels over 2 steps, the largest with 67, against a Chromium on Linux arm64. There is no warning for it.

What we know to be different or did not measure:

- In the top 1% of the em, steps can be up to half a pixel lower in Chromium: 24 of 1,792 above 95.5% of the em in the stored setups. They are cut there by the line. In the same font with a line that is half an em higher, none of 1,540 differs. We do not cut letters at the line.
- Under an exact quarter turn a height exactly between two quarters can go the other way. This was so for 3 of 30 letters, all at a scale of 1.0492.
- Fonts above 800 px in a small scale, running CSS animations, and perspective were not measured.

The limits for curves come from 600 random curves that bend by about 3.75, 15 or 60 px, and were then checked with 800 others. A curve tells which number of pieces Chromium used if one choice is clearly closer than the other:

| Curves for the check | Tell | Wrong with 4, 16, 64, 256 px | Wrong with 3.75, 15, 60, 240 px | Wrong with 3.75, 15.75, 63.75, 255.75 px |
| --- | --- | --- | --- | --- |
| Around 4 px | 156 | 47 | 0 | **0** |
| Around 16 px | 156 | 8 | 28 | **0** |
| Around 64 px | 163 | 2 | 37 | **0** |
| Around 256 px | 167 | 0 | 39 | **0** |

None of the curves around 256 px in this table lies between 255.75 and 256 px. So 60 more were drawn, with bends of 255.3 to 256.3 px. 39 of them tell, and the number changes between 255.73 and 255.75 px, with one curve that does not follow. That was measured while inner points were still rounded by themselves, and not again since. With whole rows for long pieces the limits at 3.75, 15.75 and 63.75 px were compared again with those at 4, 16, 64 and at 3.75, 15, 60. Both are worse. Larger bends were not measured.

That inner points are rounded from the upper end was checked with curves that were not used to find the rule, recorded on Linux x86-64. Each number is the sum of all differences:

| Curves | Each point by itself | From where the curve starts | **From its upper end** |
| --- | --- | --- | --- |
| 400 at 64 and 37 px, and 100 small ones under 7 transforms | 425,994 | 512,290 | **255,549** |
| 400 bars with a very flat curve, in 4 setups | 169,894 | not measured | **70,730** |

The first row holds curves that turn and curves that do not, upright, turned, mirrored, skewed and stretched. The rule is closer in each of these groups. A curve that turns is measured from the upper end of each part: with the upper end of the whole curve the sum is 281,672. Two more curves have an inner point that lies above the lower end before rounding, but already slightly below the rounded one. Moving it up to the rounded end, as we do, gives a sum of 28, and leaving it out 310.

These sums are older than the rule for long pieces, which end on whole rows. That rule was found with curves of shapes on Linux arm64, in two runs whose pictures are not in this repository. `testdata/curves.bin` shows it for glyphs: 690 of the 1,418 inner points of its curves follow a step of at least 2 px, and the steps closest to that limit are 1.998 and 2.002 px. It has no example of two details. No point lies exactly 2 px below the one before it, which we take as long, and none that goes to a whole row lies exactly between two, which we move towards larger y too. On the same recordings on Linux x86-64, without it and with it:

| Drawings | Number | Pixels off by more than 2 steps | Largest difference | Sum of all differences |
| --- | --- | --- | --- | --- |
| Letters at 12 and 16 px | 2,240 | 20,305, the same | 62, the same | the same |
| Letters at 24 px | 960 | 16,231 to 15,997 | 64, the same | 149,529 to 145,600 |
| Letters at 48 px | 80 | 3,401 to 2,821 | 66, the same | 36,178 to 27,410 |
| Letters at 96 px | 272 | 13,671 to 10,829 | 71 to 69 | 151,899 to 109,007 |
| Letters at 160 px | 24 | 5,714 to 3,821 | 89 to 66 | 60,384 to 31,249 |
| Turned, skewed and scaled letters | 46 | 2,943 to 2,743 | 77 to 66 | 29,524 to 25,940 |
| Curves of `curves.ttf` | 253 | not counted | not counted | 40,034 to 22,623 |
| 40 of them turned | 40 | not counted | 77 to 96 | 26,950 to 23,278 |

This table is older than the rule for the matrix in step 1. With it the 40 turned curves come to 7,100 instead of 23,278, and the upright ones stay the same.

One letter got a worse single pixel in a check with other fonts, on a local Chromium on arm64: "g" of DejaVu Serif at 160 px. Its largest difference goes from 113 to 174 steps, where a point lies 1/128 px from a tie. The sum of its differences falls from 5,876 to 4,078.

`curve_tests.blood` checks these two and 251 more curves, 40 of them also turned. `testdata/curves_font.py` builds them and `testdata/capture_curves.mjs` records them on Linux x86-64.

### What a renderer does

Every backend must do the same, on the CPU, and only upload the masks:

1. **Size:** `font.Turn.of(size, a, b, c, d)` with the font size and the matrix of all transforms, neither of them rounded before. For the text of a page, the font size is its `page_size`, not its `drawn_size`. 24 px text scaled by 2 is drawn like 48 px text.
2. **Position:** apply the transforms to the glyph's origin. If `turn.is_small()`, which means that one em is at most 256 px long in both directions, round it, halves up. Along a level baseline round x to a quarter pixel and y to a whole one. If the transforms only scale and move, y is `floor(f32(f32(scale * y) + f32(move - top)) + 1/2) + top`. `top` is the whole pixel above the text: `floor(move + scale * (y - ascent))`, or for a negative scale, where the text stands on its head, `floor(move + scale * (y + descent))`. Both are from `line_metrics`. If it is above the picture, `top` is 0. From a move of 2^24 px on, leave this out and round `move + scale * y`: such numbers have no digits left for it. This only matters for baselines that lie almost exactly between two rows, as they do now and then in a slow zoom. [Lines between two rows](drawing.md#known-differences) says how often it is wrong. Under a skew this rule does not hold: there 42 of the 456 lines in `baselines.tsv` are on another row in a local Chromium on arm64, and we do not know the rule for them. Along a baseline that runs straight up or down round y to a quarter pixel and x to a whole one. For all other text round both to a quarter pixel. A baseline counts as level or upright if it is off by less than 1/2048 for each unit, before the font size. Text that turns slowly past that slope can jump by up to half a pixel if its origin lies between two pixels. Chromium does the same. Do not round larger text. Chromium itself switches at a few angles when one em is exactly 256 px, because of its own rounding errors. Here 256 px is always small. Pass the parts inside the pixel as `dx` and `dy`.
3. **Tone:** `font.Tone.from_premultiplied(r, g, b, a)` with the display list's text colour, without any group opacity.
4. **Mask:** `MaskCache.mask_turned(font, f, glyph, weight, turn, dx, dy, tone)`, or `mask` with a size for upright text at the font's own weight. The key is font, glyph, weight, turn, dx, dy and tone. A tone has 8 values, so text in many colours shares masks. Above 256 px the cache ignores it.
5. **Blend:** the colour with the mask as plain coverage, on sRGB values. Add no gamma or contrast.

The mask is computed with integers and tables only. `from_premultiplied` turns the four floats into integers with an exact step first. The display list needs no new field.

The rules for turned, skewed, mirrored and stretched text are measured with 46 drawings of single glyphs in Poppins. `pkg/draw/testdata/capture_turned.mjs` records them. See docs/drawing.md for the results.

On an opaque page Chromium uses coloured subpixel antialiasing unless it is started with `--disable-lcd-text`. All numbers here use that flag.

### Colour pictures of glyphs

Fonts for emoji can have a PNG picture for a glyph, in the tables `CBDT` and `CBLC`. `f.picture(glyph, size)` finds it and `f.png` gives the file. `pkg/draw` draws it like this:

1. **Size:** the font size of the page (`font.page_size`), not cut to 1/64 px. The transform goes to steps of 1/1024.
2. **Which picture:** a font can have pictures in several sizes. The smallest that is not smaller than the text on the surface is taken, else the largest.
3. **Position:** the origin of the glyph is rounded as for small letters, at every size: along a level baseline to a quarter pixel, across it to a whole one. Under a transform that is more than an even scale, what is then left below a whole pixel goes through the transform once more, without the part that scales the text. So a turned picture is up to a pixel away from where a letter would be.
4. **Smaller copies:** the sides are halved as often as they then, rounded up, are still not smaller than the picture on the surface, whose sides are not rounded for this. If a transform stretches, the mean of both directions counts. Halving is as in [Scaling images](contracts/display-list.md#scaling-images), but a side of `n` pixels becomes `n / 2`, rounded down, and there is no last stretch.
5. **Colours:** upright pictures, also mirrored ones and those turned by 180 degrees, have weights in steps of 1/16, as in step 7 there. All others have exact weights, rounded to the nearest number.
6. **Edges:** hard. The box of an upright picture goes to whole pixels, halves up. In all others a pixel counts if its centre is in the picture.
7. **Colour of the text:** only its alpha counts, for each glyph by itself. Bold text has the same picture.
8. **Sharp shadow:** `text-shadow` without a blur gives a flat shape in the colour of the shadow, with the alpha of the picture. This is recorded for two pictures, and `pkg/draw` does not do it yet: a `DrawGlyphs` in another colour draws the picture again. A blurred shadow is not recorded.

The width of such a glyph is that of its picture times size / ppem, and not the number in `hmtx`.

**Where this comes from.** The tables are read as the OpenType specification says. The rules are those of letters and images where they fit, and our own recordings of Chromium 161.0.8219.4 on Linux x86-64 for the rest. `pkg/font/testdata/pictures_rule.py` has them, with the lines that a picture has to meet. A first version of the rules missed: 100 of 147 pictures met its line. It was corrected with those pictures. A second set of 213 new pictures, with the lines written down before the recording, gave:

| Pictures | Meet the line | Lowest SSIM |
| --- | --- | --- |
| Upright, 12 to 200 px | 90 of 90 | 0.9975 |
| Scaled evenly | 12 of 12 | 1.0000 |
| Mirrored, and turned by 90, 180 and 270 degrees | 30 of 30 | 0.9995 |
| With opacity, a colour, a sharp shadow, bold | 8 of 8 | 0.9991 |
| Turned by other angles | 45 of 45 | 0.9951 |
| Stretched or skewed | 21 of 21 | 0.9962 |
| Slanted, as `font-style: italic` does it | 6 of 7 | 0.9847 |

Turned and stretched pictures only had to reach an SSIM of 0.985, and all others 0.99, with no pixel more than 8 of 255 off outside of ties. A tie is a place that falls exactly on a step of 1/16, where the last digit decides. They are listed by arithmetic alone, before the recording. In upright pictures 13.7% of the pixels are ties. They were up to 21 of 255 off in noise, and up to 12 in a drawn face. Outside of ties no pixel of the first four rows was more than 1 off. At the hard edge of a turned or stretched picture single pixels can be on the other side, which is a difference of up to 252.

These are the numbers of the rules in `pictures_rule.py`. `pkg/draw` then drew 204 of the 213, all but the slanted ones and two with a shadow, and each met its line too. Its lowest SSIM is 0.9975 for upright pictures, 0.9944 for turned and 0.9962 for stretched ones, and its largest difference at an edge is 244. Twelve of them are a test of `pkg/draw`.

**Rows of text.** Those pages have one glyph each, at a whole pixel. So we recorded lines with one, two or five pictures and with pictures between letters, moved by parts of a pixel. In a first set, 48 of 48 rows that were moved, scaled or spaced met the line, and only 7 of 16 turned ones did. The second half of point 3 was missing. We found it by fitting the places in those 16 rows, and nobody read any source for it, so they say nothing about whether it is right. For that we recorded a second set of 92 new rows, once. The lines were written down before it (`pkg/font/testdata/rows_rule.py`), and so were the SHA-256 of the frames of `pkg/draw`:

| Rows | Meet the line | Lowest SSIM | Largest difference | Result |
| --- | --- | --- | --- | --- |
| Turned by other angles than multiples of 90 degrees | 32 of 32 | 0.9952 | 251 | drawn, with a warning |
| Only the height changed, `scaleY(-1)` too | 8 of 8 | 0.9996 | 8 | drawn, with a warning |
| Scaled evenly | 8 of 8 | 0.9994 | 1 | drawn |
| Mirrored to the side | 3 of 8 | 0.9672 | 238 | missed, **error** |
| Turned by 90, 180 or 270 degrees | 10 of 12 | 0.9870 | 171 | missed, drawn with a warning |
| Stretched or skewed | 22 of 24 | 0.9371 | 156 | missed, **error** |

A group needed 95% of its rows. So the last three missed, although their single glyphs at a whole pixel met the line. Mirrored, stretched and skewed ones are refused with BV5010. Quarter turns are drawn with the warning, because a turning picture passes through them. 10 of 12 held, so the group missed: in the other two rows, both turned by 180 degrees, one picture has one column of pixels too many at one edge, up to 171 of 255 off, and the rest is at most 11 off. Turned and scaled at once was not recorded, and has the warning.

Not drawn, and an error by name: pictures that are mirrored to the side, stretched or skewed, artificially slanted pictures (6 of 7 met the line, which is not enough), glyphs with a picture and an outline, pictures that only another size of the font has, and pictures in the tables `COLR`, `SVG`, `sbix` and `EBDT`. A picture whose sides differ from those in the font's tables is refused too. The transforms are refused by `pkg/scene`, which knows the element. `pkg/draw` draws them by the rules above if a display list has them.

## Compared with Chromium

Chrome Headless Shell 161.0.8219.4, `--font-render-hinting=none`, scale factor 1. The pass lines are an SSIM of at least 0.95 over the box around the glyph, with 7 by 7 windows or smaller ones for smaller boxes, and ink within 5%.

### Single glyphs

Linux x86-64. 7,880 drawings for each colour pair: about 100 characters in Poppins and PT Serif, Regular and Bold, at 12, 16, 24, 48, 96 and 160 px. Up to 48 px each is drawn at x offsets of 0, 1/4, 1/2 and 3/4 px, above that at 0 and 1/4. Chromium's coverage is read from the colour channel with the widest range, as a whole number from 0 to 255. Each cell gives the SSIM misses, then the ink misses.

| Text on background | Exact | Rounding only | Contrast only | Both |
| --- | --- | --- | --- | --- |
| #000000 on #ffffff | 12, 265 | 1, 1 | 13, 168 | **1, 0** |
| #ffffff on #000000 | 23, 2,158 | 1, 2,339 | 16, 138 | **1, 0** |
| #f4ead8 on #0b1f24 | 22, 2,005 | 1, 2,147 | 16, 156 | **1, 0** |
| #a9c5c4 on #0b1f24 | 17, 757 | 1, 453 | 16, 175 | **1, 0** |
| #d5dfdb on #0b1f24 | 17, 805 | 1, 509 | 16, 169 | **1, 0** |
| #8fb0b0 on #0b1f24 | 17, 390 | 1, 79 | 16, 185 | **1, 0** |
| #0b1f24 on #e8a35c | 13, 208 | 1, 1 | 13, 155 | **1, 0** |

One glyph still misses with both steps: the em dash of PT Serif Regular at 12 px and an offset of 1/4 px. Its SSIM is 0.942, 0.915, 0.915, 0.929, 0.929, 0.942 and 0.942 in the order above. The cause is one pixel: the dash reaches 1/64 px into its last column. Chromium leaves that pixel empty, and we draw it with 3 of 255 in black on white. The dash is one pixel high, so SSIM sees a wider box. The worst ink of all glyphs is 4.1% off, and was 28.9% off without the steps.

We do not copy this. Chromium leaves an edge pixel of an upright rectangle empty if at most 1/32 of it is covered, but only in rectangles of 3 to 32 columns, and not in all of them. 3,425 new rectangles, recorded on Linux x86-64, contradict the rule for some large and some stretched ones. They were drawn in 6 setups: at 64 px, at 64 px moved by 1/4 px, at 37 px moved by 1/2, at 51 px moved by 3/4, at 64 px mirrored top to bottom, and at 32 px stretched by 1.5 across and 1.25 down. Among these drawings the rule would have added 5 misses.

Rule 3 of step 1 does not hold for large rectangles either. In them Chromium seems to round heights to 1/4 px, as in other glyphs. On the same rectangles, the top and bottom rows differ from ours by at most 8 of 255 up to a size of 1,024, and above it by up to 34, or 38 if stretched. That is about 1/8 px. The size is the number of columns, rounded up to a multiple of 4, times the number of rows. So the "l" of Poppins Bold at 96 px is above the limit with 16 x 72, and that of Poppins Regular is below it with 12 x 72. This limit was found in the captures afterwards and not confirmed with new ones. We do not apply it.

A further 720 drawings each in black and white, of 12 characters at 255, 256, 257, 300 and 400 px, have no miss with or without the steps. The mean SSIM is 0.998 with them and 0.996 without.

### Lines of text

The pages in `fixtures/layout`, captured on Linux x86-64: 11 pages, 17 colour pairs, 12 to 160 px. Glyphs are placed by `shape`, drawn over the page's background and compared one by one.

| About 1,662 glyphs | Exact | Rounding only | Contrast only | Both |
| --- | --- | --- | --- | --- |
| SSIM misses | 0 | 0 | 0 | **0** |
| Lowest SSIM | 0.952 | 0.991 | 0.953 | **0.994** |
| Ink misses | 77 | 63 | 1 | **0** |
| Worst ink | 9.2% | 8.7% | 5.0% | **3.1%** |

37 or 38 glyphs are left out because they stick out of the box with their background. With rounding one glyph fewer does. In `transform-text` the text scaled by 2 and the text moved by 0.4 px also match, with an SSIM of at least 0.992. docs/drawing.md has the results for the rotated text. Not compared are the two pages that draw text with opacity or a rounded clip.

`reference_tests.blood` checks a stored sample of 3,576 single glyphs on every platform, with all four combinations of steps. They miss 694, 572, 317 and 7 times. The 7 are the same as above, and `testdata/known_misses.txt` lists them, as colour pair, font, size, character and offset in quarter pixels. The same file checks glyph ids, advances, widths and line metrics against 96 stored lines of text. `testdata/capture.mjs` records both. It gives the same bytes on Linux x86-64 and arm64, and so do `capture_look.mjs` and `capture_overlaps.mjs`. Widths are also checked against 504 lines from `testdata/capture_widths.mjs`, with sizes from 7.5 to 640.1 px and up to 506 characters. All are equal to 1/64 px, and the script gives the same bytes on Linux x86-64 and arm64.

## Speed and memory

Glyphs per second of processor time on one core of an Arm Neoverse-V2 running Linux, release build, white text. Median of 3 runs of 1 second, with the four cases taking turns. The machine was busy, and runs differ by up to 11%. The text is a 69-character English sentence.

| Font and size | Exact | Rounding only | Contrast only | Both |
| --- | --- | --- | --- | --- |
| Poppins Regular 12 px | 104,000 | 370,000 | 103,000 | **358,000** |
| Poppins Regular 48 px | 51,000 | 189,000 | 49,300 | **175,000** |
| Poppins Regular 160 px | 22,800 | 50,900 | 20,800 | **40,500** |
| PT Serif Regular 12 px | 93,900 | 229,000 | 86,300 | **217,000** |
| PT Serif Regular 48 px | 46,900 | 130,000 | 46,600 | **125,000** |
| PT Serif Regular 160 px | 21,400 | 48,300 | 19,600 | **39,900** |

Rounding makes drawing faster, because curves become fewer pieces. From the cache it is about 77 million glyphs per second in all cases. The process then peaked at 2.3 MB, and at 1.9 MB without the cache. The cache held at most 0.44 MB, for 58 masks at 160 px. Text in colours with different tones needs that once for each tone.

## Untrusted files

Every read is checked against the length of its table. A composite glyph can be drawn if it nests at most 8 deep and uses at most 512 parts, and at most 1 MB of names is read, so a small file cannot ask for unbounded work or memory.

Chromium does not load a font without `cmap`, `glyf`, `head`, `hhea`, `hmtx`, `loca`, `maxp`, `name`, `OS/2` or `post`, nor one in which one of them is empty or too short. It then uses the next font of the page. `parse` fails with `Malformed` for the same fonts. `needed.blood` has the rules for the tables of which `font` reads little or nothing. `testdata/capture_tables.mjs` records 1,168 fonts in Chromium 161.0.8219.4 on Linux x86-64: one with each table left out, cut to its different lengths, or with another number in its head. 1,004 are refused, and `needed_tests.blood` checks that `parse` gives the same answer for each.

The same script records 1,482 fonts with other whole tables. These are maps of characters, names in other languages, names of glyphs, and fonts with fewer glyphs. Chromium reads every map in `cmap` that it could use, and the one for variation selectors, and refuses the font if any of them is damaged. `parse` does too. 858 are refused, and 591 load with the same width for U+E000. For the other 33, Chromium takes a map for symbols or one of format 13. `parse` fails with `Unsupported` for these.

If a font has several maps, Chromium takes the first of these: symbols (3, 0), Windows with all characters (3, 10), Unicode (0, 4), Unicode (0, 3) in format 12, Windows (3, 1), Unicode (0, 1), (0, 0), and (0, 3) in format 4. `parse` takes the same one. A map can point to a glyph that the font does not have. Chromium then draws nothing, and `glyph_id` fails with `Malformed`.

The tables can be in any order in the file and in its list of tables. Chromium refuses a font if any table, also an unknown one, is empty, ends outside of the file, starts at a place that is no multiple of 4, or shares bytes with another table or with the list. If the same table is there twice at different places, it takes the last one. `directory.tsv` has 143 such lists, and `parse` gives the same answer for each.

This covers the damage that these recordings contain. `parse` may still load a font with other damage that Chromium refuses.

Chromium reads every outline when it loads a font. If one is damaged it refuses the whole file and uses the next font, also when the text never needs that glyph. `parse` does the same and reports `Malformed`, with the place in `loca` or `glyf`. It refuses:

- a glyph that starts after its end, or ends outside of `glyf`. An empty glyph may lie anywhere.
- an outline that is longer than its glyph. Bytes left over after it are fine.
- fewer than -1 contours, contours that do not end one after the other, or more than 65,535 points.
- a box with its edges the wrong way round, a flag with bit 7, bit 6 on any flag but the first, a flag repeated 0 times or past the last point, and a part that is not in the font.
- a glyph that contains itself, directly or through others, and a glyph whose parts add up to more than 65,535 points.

`testdata/capture_damage.mjs` records 302 fonts in Chromium 161.0.8219.4 on Linux x86-64, 207 of them refused. `glyph_check_tests.blood` checks that `parse` gives the same answer for each. All 85 real font files that were tried still load. The limits that a font states in maxp change no answer. Beyond the stored fonts, every single bit was turned over in the outlines and offsets of one font with all kinds of glyphs: 1,592 fonts, and the same answer for each.

The number of parts and the depth of nesting do not matter to Chromium: it loaded 100,000 parts in one glyph, and glyphs nested 40,000 deep. `parse` accepts them too, but a glyph over the limits for drawing above fails with `TooComplex` when it is drawn. Two other kinds of glyph load as in Chromium and fail with `BadValue` when they are drawn: parts attached at a point that does not exist, and coordinates that add up to more than about a million font units. What Chromium does with deeper nesting is not known for certain, because some of those fonts got no answer within 15 seconds.

The check follows each part once, however often its glyph is used, so its time depends only on the size of the file. On one core of an Arm Neoverse-V2 it takes 0.4 ms for Noto Sans (0.55 MB) and 1.4 ms for Google Sans (2 MB). Fonts with 65,535 glyphs take 2 ms if all are nested in each other (1.6 MB), and 12 ms if each uses the next one 20 times (11.5 MB).

`shape` counts every step it takes in a table, for all rules of a call together. The limit is 2,000,000 steps for a line and 3,000 more for each character. A font that needs more is reported as `Malformed` with `TooComplex`. At another weight than its own, a font without `HVAR` also pays for the outline of each letter. The twelve such fonts among those 495 need up to 2,302 steps for a glyph, and lines of 200,000 letters do not reach the limit in any of them. A font that needs more than 3,000 for each letter is refused in long lines only: with 4,000, after about 2,000 letters.

Each lookup is first asked which of the line's different glyphs can start its rules, and only those places are tried. So a font with hundreds of rules costs little for ordinary text. Of 24 real fonts, 18 need less than 250 steps for each character in every text that was tried. Fonts for programming need the most: 1,544 for each character in a line of nothing but `<` in JetBrains Mono. All 24 can set lines of 20,000 characters.

Fonts of up to 1 MB that were made to waste time took about 30 ms at most for 1,000 characters, on one core of an Arm Neoverse-V2.

Lists that grow with the font have a limit on their length too, because a list can grow a lot for few steps. A lookup may have 262,144 places to start in a line. The most that 29 real fonts needed was 2,412.

Drawing has limits on points, pieces, pixels and steps. An outline may have 262,144 straight pieces, and the border that is left of it may have as many parts. The heaviest glyph found in 29 real fonts has 11,077 pieces and 10,723 parts at 8192 px. A glyph over a limit is reported as `OutOfRange` with `Mask`.
