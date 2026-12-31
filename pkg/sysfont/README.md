# Fonts of the computer

A project can ask for a font that it does not bring along: `font-family: Menlo, monospace`. A browser then takes one that is installed. This package chooses one by the rules of Chromium on Linux. `blood-video render` uses it, and warns with BV4011. With `--strict-fonts` such a text is an error.

## Use

```blood
provide { bvideo.sysfont.Library } {
    let fonts = bvideo.sysfont.Fonts.open()?       // reads the list once
    defer bvideo.sysfont.Fonts.close(move fonts)
    match fonts.choose(question)? {
        .Has { place } => ..,         // a font of the project, or `fonts.all()[font]` with its path and index
        .Box { place } => ..,         // no font has the character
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

## The rules

`src/choose.blood` has them for the renderer, and `testdata/rules.mjs` for the recorder. The tests of both compare them with the same recording. We ask fontconfig, as Chromium does, and never guess its answer.

1. **A name.** fontconfig is asked for the name with weight and slant. Its answer counts only if it is a font of that family, or of a twin with the same widths: Arial, Helvetica, Arimo and Liberation Sans; Times New Roman, Times, Tinos and Liberation Serif; Courier New, Courier, Cousine and Liberation Mono; Calibri and Carlito; Cambria and Caladea. Otherwise the next name is asked. For `monospace`, `sans` and `serif`, also in quotes, each answer counts.
2. **Weights** between two that fontconfig knows lie on a straight line and are rounded down.
3. **Generic names.** `sans-serif` is Arial by rule 1, and only without a twin of it fontconfig's `sans-serif`. `serif` is Times New Roman in the same way. `monospace` is fontconfig's. `system-ui` is fontconfig's `sans`. `emoji` is the colour emoji font, if there is one. All others, such as `ui-monospace` or `cursive`, count as names.
4. **The end of the list.** Times New Roman by rule 1. Without a twin of it, and without a generic name in the list, fontconfig's `sans`.
5. **A character that the chosen font lacks.** The first that has it is taken:
   1. the fonts of the list, then the one of rule 4
   2. for bold (600 and more) or slanted text: the first name of the list as an upright font of weight 400. Not for emoji.
   3. for characters with the Unicode property Emoji_Presentation or Emoji_Modifier_Base: fontconfig's sorted list for the family `emoji`
   4. fontconfig's sorted list without a family

   If the text is bold or slanted, a font from the last two is replaced by one of the same family that is as bold and as slanted, if there is one with the character.
   **With U+FE0F or U+FE0E behind it** a character is wanted as a picture in colour or as an outline (`Question.kind`). Then the first font of step 1 with that kind of glyph is taken. If there is none, the computer is asked for one font, as above, but step 3 is for U+FE0F, whatever the character, and step 2 is not. For U+FE0E it is the other way round. Only then the kind of that font counts: if it is the wrong one, or no font is found, the first font of step 1 that has the character in any kind is taken. If there is none either, it is the font of the computer all the same.
6. **No font has it.** The box for a missing character of the first font.
7. **Formats.** Only TrueType and CFF. If fontconfig's best font for a name has another format, such as Type 1, the name counts as missing. In the sorted lists such fonts are passed over.

The language of the page changes nothing (4,260 texts with fonts for Chinese, Japanese and Korean, as `en`, `ja`, `zh-CN`, `zh-TW` and `ko`).

**No claim.** In seven cases the rules name no font, and the renderer has to stop with an error there:

- A font of the list lacks the character but has its parts, such as `U` and an accent for `Ủ`. Chromium may write it with them.
- A family has some weights or slants only as Type 1. Once Chromium has asked for such a one, the whole family is missing for all later text of the page.
- The names of two families differ only in spaces, such as `Cabin Sketch` and `CabinSketch`. fontconfig takes one for the other, Chromium does not, and then the same happens.
- A character with U+FE0F or U+FE0E, and in the list a font of the computer with the other kind of glyph before a font of the project with the right one. In 39 of 73 cases Chromium took the first.
- U+FE0E in bold or slanted text, if step 2 finds a font of pictures. Chromium did not always take the same one.
- Rule 5 leads to a slanted font that does not call itself slanted in its file, such as the Caslon of the package `fonts-georgewilliams`. fontconfig takes it for slanted. In the three recorded texts Chromium did not.
- The font would be one that we cannot use: without a file or family name, or with a name or path that is longer than 4,096 bytes or not UTF-8. Chromium can still take it; it did with a path that is not UTF-8.

Such a font does not touch the others. `count_unusable` counts them, and `has_unusable` tells whether one is of a family. Fonts with a damaged name table mostly do not belong to them: fontconfig 2.15.0 names those after their file, and leaves out files that are no font.

**Known difference.** Rarely, Chromium gives a text the font of another text on the same page; alone on a page it follows the rules. All recorded cases have the weights 631, 815, 839 or 933.

**Not measured:** web font files (WOFF) among the installed fonts, fontconfig settings of a user, other distributions than Ubuntu, emoji made of several characters, scripts that join letters or run from right to left. Of variable fonts, DevTools only tells the family, so their weights are not checked.

## Where the rules come from

The first version was general knowledge, source unknown. It was wrong in several places. Each rule above is one that the recordings needed. Further sources:

- fontconfig's user manual: patterns, names of the weights, sorted lists
- fontconfig's settings file `30-metric-aliases.conf`: which families are twins
- CSS Fonts 4: weights and generic names
- Unicode: the two emoji properties (17.0, the same characters as in Chromium 161), and what a character is made of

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

`testdata/reference.json` is the recording of the reference machine: a GitHub runner with Ubuntu 24.04 after `playwright install --with-deps chromium`, fontconfig 2.15.0. Its 90 fonts include Noto Color Emoji. There `sans-serif` is Liberation Sans, `serif` Liberation Serif, `monospace` DejaVu Sans Mono and `system-ui` DejaVu Sans. `scripts/system-fonts.test.ts` and `src/choose_tests.blood` compare it with the rules.

### U+FE0F and U+FE0E

`testdata/selectors.json` has 18 characters without a selector and with each of the two, for eight lists of families, in 400 and 700, upright and slanted, on x86-64 with five sets of up to 54 free fonts. That makes 8,640 questions. The rule for U+FE0F was written down before the recording and all 2,880 of its questions followed it. For U+FE0E the first version was wrong 58 times, all in bold or slanted text whose first name is a font of pictures. That case has no claim now, so this part of the rule was made with the recording that checks it. Of all questions 8,496 are right, 144 have no claim and none is wrong. That was found on arm64, and then a run on x86-64 with the same font files gave the same font in all 8,640.

## Record again

```sh
npm --prefix tools/reference ci
node pkg/sysfont/testdata/record_choices.mjs NAME OUT
node pkg/sysfont/testdata/check_choices.mjs OUT/NAME.json
```

This needs the programs of fontconfig. `FONTCONFIG_FILE` chooses another set of fonts than the computer's, `SEED` other random questions. A recording has the fonts with version and SHA-256, fontconfig's answers and Chromium's choices, so the check needs neither the fonts nor a browser.

`record_selectors.mjs FONTS OUT` does the same for U+FE0F and U+FE0E, with the fonts of a folder.

`check_selectors.mjs OUT/selectors.json` compares the rules with it.

If a rule changes, check it with fonts and a seed that it was not made with, and fix the rules and the pass line before that.
