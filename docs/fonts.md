# Fonts

`pkg/font` reads TrueType fonts in pure Blood. It uses integer arithmetic only, so the same input gives the same result on every CPU.

## Use

```blood
let f = font.parse(std.sys.Fs.read("Poppins-Regular.ttf")?)?
let id = f.glyph_id('A')?      // 0 if the font has no such character
let shape = f.outline(id)?     // quadratic contours, in 1/1024 font unit, y up
let em = f.units_per_em()      // font units in one em
```

`font.parse` takes over the bytes. Everything that can fail returns one of two failures:

- `font.Malformed`: the file is damaged. It names the table and the byte offset.
- `font.Unsupported`: browsers handle this and we do not yet. `feature` names it and `message()` describes it.

## Supported

- Tables: head, hhea, maxp, hmtx, OS/2, name, cmap formats 4 and 12, loca, and glyf with simple and composite glyphs.
- Family and style come from names 16 and 17 if present, else 1 and 2.

## Reported as unsupported

CFF outlines, variable fonts, font collections, WOFF and WOFF2 files, colour and bitmap glyphs, fonts that only have Apple's layout tables, and fonts without a Unicode character map in format 4 or 12.

## Untrusted files

Every read is checked against the length of its table. Composite glyphs may nest 8 deep and use at most 512 parts and 65,536 points, and at most 1 MB of names is read, so a small file cannot ask for unbounded work or memory.
