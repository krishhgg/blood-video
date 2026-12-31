# Builds emoji_flat.ttf and emoji_bits.ttf: fonts that have emoji, as outlines and as CBDT pictures, for
# pkg/scene/testdata/record_emoji.mjs.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/emoji_fonts.py              (from the repository root)
#   python3 pkg/font/testdata/emoji_fonts.py --check      (compares the files with what would be built, and writes nothing)
#
# Every pair of glyphs moves together, by another value in each script, so a width says by which rules the browser set each part.
# The fonts differ in all widths and in the height of a line. The pictures are squares in one colour. Their tables follow the
# OpenType specification: see pictures_font.py.
import io
import sys
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable

import pictures_font

EMOJI = {"wave": 0x1F44B, "smile": 0x1F604}
CODES = {0x20: "space", 0x31: "one", 0x41: "A", 0x56: "V", 0x44F: "ya", **{c: n for n, c in EMOJI.items()}}
STRIKE = (32, 30, 29, 1, 25, 33)


def shape(width, high):
    pen = TTGlyphPen(None)
    if width:
        pen.moveTo((40, 0))
        for point in ((40, high), (width - 40, high), (width - 40, 0)):
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


def pairs(names, value):
    return "".join(f"  pos {a} {b} {value - i};\n" for i, (a, b) in enumerate((a, b) for a in names for b in names))


def build(file, family, emoji, scale, ascent, descent, strike=None):
    widths = {".notdef": 610, "space": 250, **emoji, "one": 430, "A": 500, "V": 520, "ya": 540}
    widths = {n: w if n in emoji else w * scale // 100 for n, w in widths.items()}
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(list(widths))
    font.setupCharacterMap(CODES)
    font.setupGlyf({n: shape(0 if n == "space" or (strike and n in emoji) else w, 700 if n in emoji else 500) for n, w in widths.items()})
    font.setupHorizontalMetrics({n: (w, 0) for n, w in widths.items()})
    font.setupHorizontalHeader(ascent=ascent, descent=-descent)
    font.setupNameTable({"familyName": family, "styleName": "Regular", "version": "Version 1.0", "licenseDescription": "MIT"})
    font.setupOS2(sTypoAscender=ascent, sTypoDescender=-descent, usWinAscent=ascent, usWinDescent=descent)
    font.setupPost(keepGlyphNames=False)
    names = [n for n in widths if n != ".notdef"]
    addOpenTypeFeaturesFromString(font.font, f"""languagesystem DFLT dflt;
languagesystem latn dflt;
languagesystem cyrl dflt;
feature kern {{
  script DFLT; language dflt;
{pairs(names, -20)}  script latn; language dflt;
{pairs(names, -110)}  script cyrl; language dflt;
{pairs(names, 110)}}} kern;
""")
    if strike:
        _, w, h, *_ = strike
        drawn = {"wave": [[(240, 180, 40, 255)] * w] * h, "smile": [[(40, 120, 220, 255)] * w] * h}
        for tag, content in pictures_font.tables(family, [strike], [drawn]).items():
            table = DefaultTable(tag)
            table.data = content
            font.font[tag] = table
    font.font["head"].created = font.font["head"].modified = 0
    font.font.recalcTimestamp = False
    out, path = io.BytesIO(), Path(__file__).with_name(f"{file}.ttf")
    font.save(out)
    if "--check" not in sys.argv:
        path.write_bytes(out.getvalue())
    elif path.read_bytes() != out.getvalue():
        sys.exit(f"{path.name} is not what this script builds")


build("emoji_flat", "Emoji Flat", {"wave": 1000, "smile": 1100}, 100, 1200, 500)
build("emoji_bits", "Emoji Bits", {"wave": 1300, "smile": 1300}, 90, 800, 300, STRIKE)
