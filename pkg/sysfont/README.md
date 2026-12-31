# Fonts of the computer

A project can ask for a font that it does not bring along: `font-family: Menlo, monospace`. A browser then takes one that is installed. This package chooses one by the rules of Chromium on Linux. `blood-video render` uses it, and warns with BV4011. With `--strict-fonts` such a text is an error.

## Use

```blood
provide { bvideo.sysfont.Library } {
    let fonts = bvideo.sysfont.Fonts.open()?       // reads the list once
    defer bvideo.sysfont.Fonts.close(move fonts)
    match fonts.choose(question)? {
        .Has { place } => ..,         // a font of the project, or `fonts.all()[font]` with its path and index
        .Lacking => ..,               // no font of the list has the character: report it
        .Unsure { font, why } => ..,  // the rules name no font: report it
        .NoFont => ..,
    }
}
```

fontconfig is the library that knows the installed fonts on Linux. `c/fonts.c` loads the computer's own one while the program runs. Nothing of it is in a build. If it is missing, `open` fails and says so. The same holds on macOS, where we have no rules yet. One lock guards all calls, so several threads may ask.

The answer can name a font that our font code cannot read, such as one with CFF outlines or a variable one. That is for the caller to report.

## Edges of letters

Chrome can draw an installed font differently from the same file as a web font. It moves the edges of the letters towards whole pixels (hinting) if fontconfig says so (`hintstyle`), and `--font-render-hinting=none` does not change that for installed fonts. We always draw without hinting. The warning BV4011 says so.

Measured with `testdata/hinting.mjs`: one page with four lines of PT Serif, 13 to 56 px, in Chrome 161 on Linux x86-64 and arm64. With `hintnone` in the settings of fontconfig the installed font gave the same bytes as the web font. With `hintslight`, 2,550 pixels were more than 40 of 255 off, and the largest difference was 255. The widths of the lines were the same in all three. Another font, DejaVu Serif, was so too in one line at 56 px on arm64. `hintmedium` and `hintfull` are not measured.

Whole frames: 30 pages of text with lists such as `Menlo, Consolas, monospace` and `Inter, system-ui, sans-serif`, 13 to 40 px, 400 and 700, each with two sets of installed fonts (DejaVu, and DejaVu with Liberation). Chrome 161 drew them on Linux x86-64, and our program on arm64 with the same font files. The pass line was written down before: SSIM at least 0.985, at most 2 of 255 off in flat areas, and SSIM at least 0.97 in every block of 32 px.

| Hinting in Chrome | Frames on the pass line | Lowest SSIM of a frame | Lowest SSIM of a block |
| --- | --- | --- | --- |
| `hintnone` | 60 of 60 | 1.0000 | 0.9867 |
| as Ubuntu 24.04 sets it | 7 of 60 | 0.9978 | 0.6822 |

So the right font is at the right place, and with the usual settings of a computer Chrome draws the edges of its letters differently.

## Bold letters

Chromium makes the letters of an installed font bolder itself if a text asks for **more than 200 above the weight of the file**. A file of weight 400 is drawn as it is up to 600, one of 600 up to 800, and one of 700 up to 900. For a web font the limits are others. We cannot make letters bolder, so such a text is the error BV4005.

Measured with `testdata/bolder.mjs`: 12 families with files of the weights 400 to 900, 16 weights from 400 to 1000, upright and slanted, in Chromium 161 on Linux arm64 with `hintnone`. Each text was compared with the file that DevTools names, loaded as a web font for all weights. The rule is right in 384 of 384 cases, for text of the page and for text on a canvas. On Linux x86-64 it is right in 416 of 416 cases, with 13 families of the packages there. A file with a weight between two names of fontconfig counts as the lower one, which is our own choice.

## The rules

`testdata/rules.mjs` has all of them, for the recorder. `src/choose.blood` has them for the renderer, but of rules 5 and 6 only the first point of rule 5: the fonts of the list and the one of rule 4. If none of them has a character, the answer is `Lacking`, and the caller has to stop with an error. It never means a box. The tests of both compare them with the same recording. We ask fontconfig, as Chromium does, and never guess its answer.

1. **A name.** fontconfig is asked for the name with weight and slant. Its answer counts only if it is a font of that family, or of a twin with the same widths: Arial, Helvetica, Arimo and Liberation Sans; Times New Roman, Times, Tinos and Liberation Serif; Courier New, Courier, Cousine and Liberation Mono; Calibri and Carlito; Cambria and Caladea. Otherwise the next name is asked. For `monospace`, `sans` and `serif`, also in quotes, each answer counts.
2. **Weights** between two that fontconfig knows lie on a straight line and are rounded down.
3. **Generic names.** `sans-serif` is Arial by rule 1, and only without a twin of it fontconfig's `sans-serif`. `serif` is Times New Roman in the same way. `monospace` is fontconfig's. `system-ui` is fontconfig's `sans`. `emoji` is the colour emoji font, if there is one. All others, such as `ui-monospace` or `fangsong`, count as names, but not `cursive`, `fantasy` and `math`: see "No claim".
4. **The end of the list.** Times New Roman by rule 1. Without a twin of it, and without a generic name in the list, fontconfig's `sans`.
5. **A character that the chosen font lacks.** The first that has it is taken:
   1. the fonts of the list, then the one of rule 4
   2. for bold (600 and more) or slanted text: the first name of the list as an upright font of weight 400. Not for emoji.
   3. for characters with the Unicode property Emoji_Presentation or Emoji_Modifier_Base: fontconfig's sorted list for the family `emoji`
   4. fontconfig's sorted list without a family

   If the text is bold or slanted, a font from the last two is replaced by one of the same family that is as bold and as slanted, if there is one with the character.
6. **No font has it.** The box for a missing character of the first font.
7. **Formats.** Only TrueType and CFF. If fontconfig's best font for a name has another format, such as Type 1, the name counts as missing. In the sorted lists such fonts are passed over.

The language of the page changes nothing (4,260 texts with fonts for Chinese, Japanese and Korean, as `en`, `ja`, `zh-CN`, `zh-TW` and `ko`).

**No claim.** In six cases the rules name no font, and the renderer has to stop with an error there:

- A font of the list lacks the character but has its parts, such as `U` and an accent for `Ủ`. Chromium may write it with them.
- A family has some weights or slants only as Type 1. Once Chromium has asked for such a one, the whole family is missing for all later text of the page.
- The names of two families differ only in spaces, such as `Cabin Sketch` and `CabinSketch`. fontconfig takes one for the other, Chromium does not, and then the same happens.
- Rule 5 leads to a slanted font that does not call itself slanted in its file, such as the Caslon of the package `fonts-georgewilliams`. fontconfig takes it for slanted. In the three recorded texts Chromium did not.
- The list comes to `cursive`, `fantasy` or `math`, in quotes or not, and no font before it has the character. For these words Chromium has fonts of its own: with a font of the right name installed, it took that one. The recordings here have no such font. The same holds for `Sans-Serif` without quotes and `'System-UI'` in quotes, when they have a capital letter: Chromium did not take them for what they are in small letters.
- The font would be one that we cannot use: without a file or family name, with more than 64 family names, or with a name or path that is longer than 4,096 bytes or not UTF-8. Chromium can still take it; it did with a path that is not UTF-8.

A font that we cannot use does not touch the others. `count_unusable` counts them, and `has_unusable` tells whether one is of a family. Fonts with a damaged name table mostly do not belong to them: fontconfig 2.15.0 names those after their file, and leaves out files that are no font.

**Known difference.** Rarely, Chromium gives a text the font of another text on the same page; alone on a page it follows the rules. All recorded cases have the weights 631, 815, 839 or 933.

**Not measured:** web font files (WOFF) among the installed fonts, fontconfig settings of a user, other distributions than Ubuntu 24.04, Debian 12 and Fedora 45, emoji made of several characters, scripts that join letters or run from right to left. Of variable fonts, DevTools only tells the family, so their weights are not checked.

**On Fedora with its usual fonts, nearly every text without a font of the project stops with an error.** The rules choose the right font there, but it is a variable one, and the renderer cannot use those yet. This holds for `sans-serif`, `serif`, `monospace`, `system-ui` and `Arial`.

**The language of the computer** can change the choice, because fontconfig reads `LANG` and `LC_ALL`: with DejaVu as the only fonts, `LC_ALL=ar` changed 24 of 161 texts on arm64, in Chromium and in fontconfig's answers alike.

## Where the rules come from

The first version was general knowledge, source unknown. It was wrong in several places. Each rule above is one that the recordings needed. Further sources:

- fontconfig's user manual: patterns, names of the weights, sorted lists
- fontconfig's settings file `30-metric-aliases.conf`: which families are twins
- CSS Fonts 4: weights and generic names
- Unicode: the two emoji properties, and what a character is made of. `rules.mjs` takes both from the JavaScript engine that runs it

## The checks

Each check had new questions, and its pass line was written down before it: nothing wrong. "Usual" are questions as real projects ask them, and random ones with a weight of 100, 200 and so on up to 900. The other rows have odd weights such as 631.

The rules failed the first four checks, on x86-64 and arm64, and changed after each. Then:

| Check | Rows | Right | No claim | Right only alone on the page | Wrong |
| --- | --- | --- | --- | --- | --- |
| arm64, 8 sets of new fonts | 24,000 | 23,917 | 80 | 3 | 0 |
| arm64, 21 sets, after one more change | 89,460 | 88,982 | 476 | 2 | 0 |
| x86-64, the fonts of the reference machine | 4,260 | 4,248 | 12 | 0 | 0 |
| x86-64, 3 sets of new fonts, usual | 9,797 | 9,758 | 32 | 6 | 1 |
| x86-64, 3 sets of new fonts, odd weights | 2,983 | 2,961 | 13 | 7 | 2 |

So the last check missed its pass line by 3 rows. All three ask for a slanted `⁍` or `‱` and lead to that Caslon. The 13 rows of its column "right only alone" have the two names of Cabin Sketch. The last two cases without a claim came after that, so no fresh check has tested them; they only take claims away. With them, the same questions have nothing wrong.

arm64 and x86-64 chose the same fonts in all 4,260 rows of the one set that was recorded on both.

**Other distributions.** The same questions in containers of Debian 12 and Fedora 45 on x86-64, with the font names that are installed there. The pass line was again written down before, and both met it:

| System | fontconfig | Fonts | Right | Right, by family only | No claim | Wrong |
| --- | --- | --- | --- | --- | --- | --- |
| Debian 12, five font packages | 2.14.1 | 319 | 4,253 | 0 | 7 | 0 |
| Fedora 45, its group `fonts` | 2.18.4 | 387 | 2,878 | 1,371 | 11 | 0 |

"By family only" are variable fonts. On Fedora they are the usual ones: `sans-serif`, `serif`, `monospace` and `Arial` all lead to a variable Noto font there. The packages on Debian were DejaVu, Liberation, FreeFont, Noto without Chinese, Japanese and Korean, and Noto Color Emoji.

`testdata/reference.json` is the recording of the reference machine: a GitHub runner with Ubuntu 24.04 after `playwright install --with-deps chromium`, fontconfig 2.15.0. Its 90 fonts include Noto Color Emoji. There `sans-serif` is Liberation Sans, `serif` Liberation Serif, `monospace` DejaVu Sans Mono and `system-ui` DejaVu Sans. `scripts/system-fonts.test.ts` and `src/choose_tests.blood` compare it with the rules.

The counts in both tables are from before `cursive` and the other words above lost their rule. That only takes claims away: the recording of the reference machine now has 4,196 right and 64 without a claim, Debian 4,179 and 81, Fedora 2,822 and 1,351 by family and 87, and nothing is wrong.

## Record again

```sh
npm --prefix tools/reference ci
node pkg/sysfont/testdata/record_choices.mjs NAME OUT
node pkg/sysfont/testdata/check_choices.mjs OUT/NAME.json
```

This needs the programs of fontconfig. `FONTCONFIG_FILE` chooses another set of fonts than the computer's, `SEED` other random questions. A recording has the fonts with version and SHA-256, fontconfig's answers and Chromium's choices, so the check needs neither the fonts nor a browser.

If a rule changes, check it with fonts and a seed that it was not made with, and fix the rules and the pass line before that.
