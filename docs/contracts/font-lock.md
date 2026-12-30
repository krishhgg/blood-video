# Font lock file, version 0

`blood-video.fonts.json` lies in the project root, beside `package.json`. It lists font files that the project keeps, each with its SHA-256. So a render needs no network and uses the same fonts tomorrow. Commit it together with the files.

```json
{
  "version": 0,
  "families": [
    {
      "family": "Poppins",
      "available": { "styles": { "normal": [400, 700], "italic": [400] }, "subsets": ["latin", "latin-ext"] },
      "license": { "path": "fonts/poppins/OFL.txt", "bytes": 4378, "sha256": "…" },
      "files": [
        {
          "style": "normal",
          "weight": 400,
          "subset": "latin",
          "unicode_range": "U+0000-00FF, U+0131, U+20AC",
          "path": "fonts/poppins/400-latin.woff2",
          "bytes": 7884,
          "sha256": "…",
          "source": "https://example.com/poppins/400-latin.woff2"
        }
      ]
    }
  ]
}
```

- **family** is the name for `font-family`: words of ASCII letters and digits, with one space between them. Two families must differ in more than spaces and upper or lower case.
- **available** says which weights the family has in each style, and which subsets, also those without a file in the project. It can be left out. Only a `loadFont()` that does not name a style or its weights needs it. Every file must be among what it names.
- **license** is the text that came with the font. Font licences ask for it wherever the files are, so it is checked like a font. It goes into every bundle that has a file of the family.
- **files** has at least one entry. The order counts: if two files fit a character equally well, the later one wins, as with `@font-face` rules. Keep the order of the style sheet that the files came from.
- **style** is `normal` or `italic`.
- **weight** is a whole number from 1 to 1000. A file holds one weight. Variable fonts need a later version of this format.
- **subset** is the name of a set of characters, such as `latin`: lowercase letters, digits and hyphens. Several files can have the same one if their `unicode_range` differs.
- **unicode_range** says which characters the file is for, as in CSS: `U+` and hexadecimal digits, one character or a range, separated by commas. The form with `?` is not supported. Whether two ranges are the same is decided by how they are written: `U+41` and `U+0041` count as different.
- **path** is relative to the lock file and follows the rules for [paths in a bundle](bundle.md). The file must really lie inside the project, also if the path is a link.
- **bytes** and **sha256** are as in a bundle.
- **source** is the `https:` address that the file came from, or `null`. It is only for people. Nothing is loaded from it.

Unlike the other JSON formats here, this one is a file that people read, review and merge. So spaces, line breaks and the order of the keys are free. If a key is there twice, only the last one counts, as in JavaScript's `JSON.parse`. All keys but `available` must be present, and the reader refuses unknown ones, other versions, and text that is not UTF-8.

## Use

`import { loadFont } from "@remotion/google-fonts/TitanOne"` takes the files of the family "Titan One": the import name is the family without its spaces. The fonts then go into the bundle like any imported file. **Only the subset `latin` is used yet.** Other subsets may be listed, but loading one is an error. So is loading a family with two files for the same style, weight and subset, or with different ranges for one subset, because what `loadFont()` returns can name only one of them.

A call that leaves out the style, the weights or the subsets loads all of them. [Remotion's documentation](https://www.remotion.dev/docs/google-fonts/load-font) says that for a call without arguments, and it was recorded for each of the three with version 4.0.550. So:

- `loadFont()` needs `available` in the lock file, and a Latin file for each weight and style in it. Each one that is missing is named (BV4010). They all count, not only those that the video uses: a browser takes the nearest weight of all that there are, so a missing one could change the picture without a word.
- Without a list of subsets, only `latin` is loaded, and a warning says so (BV4010). A character outside of it is an error, unless another loaded font in the `font-family` of the text has it. Then that font is used, where a browser would still take this family.

There is no command yet that writes the lock file. This prints the size and the SHA-256 of a file:

```sh
node -e 'const b = require("fs").readFileSync(process.argv[1]); console.log(b.length, require("crypto").createHash("sha256").update(b).digest("hex"))' fonts/titanone/400-latin.woff2
```

## Checks

The reader is `readFontLock` in `packages/dev-bundler`. It reports everything it finds, not only the first problem:

- **BV4009:** the lock file breaks one of the rules above, cannot be read, or is a link that leads nowhere. The files are then not checked.
- **BV4010:** a listed file is missing, cannot be read, lies outside the project, or has other contents than the lock file says. `loadFont()` uses the same code for a font that is not listed.

It does not look into the fonts. A file that is no font, or has another weight than the lock file says, is found later or not at all.
