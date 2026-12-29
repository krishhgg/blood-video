# Builds look.ttf: shapes that show how a browser rounds outlines and changes coverage.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/look_font.py      (from the repository root)
#
# Drawn at 64 px, 64 units are one pixel. The shapes are random or on a grid, never letters.
import random

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

glyphs, cmap = {".notdef": TTGlyphPen(None).glyph()}, {}


def add(code, contours):
    pen = TTGlyphPen(None)
    for kind, points in contours:
        pen.moveTo(points[0])
        if kind == "curve":
            pen.qCurveTo(points[1], points[2])
        else:
            for p in points[1:]:
                pen.lineTo(p)
        pen.closePath()
    glyphs[f"u{code:X}"] = pen.glyph()
    cmap[code] = f"u{code:X}"


def box(x0, y0, x1, y1):
    return "line", [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]


# U+E000 on: k/256 of one pixel, with heights on quarter pixels, so rounding has no effect.
for k in range(257):
    full, rest = divmod(k, 4)
    parts = [box(0, 128, full, 192)] if full else []
    if rest:
        parts.append(box(full, 128, full + 1, 128 + 16 * rest))
    add(0xE000 + k, parts)

# U+E200 on: 120 triangles, then 120 with one curved side.
random.seed(11)
for i in range(240):
    while True:
        a, b, c = [(random.randint(0, 640), random.randint(0, 640)) for _ in range(3)]
        turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(turn) > 30000:
            break
    add(0xE200 + i, [("line" if i < 120 else "curve", [a, b, c] if turn < 0 else [c, b, a])])

# U+E400 on: upright rectangles of many widths, at three offsets.
i = 0
for left in (0, 19, 45):
    for width in (64, 96, 115, 128, 141, 160, 192, 205, 640, 1920, 1933, 1952, 1984, 2003, 2016, 2048, 2061, 2112):
        add(0xE400 + i, [box(left, 87, left + width, 241)])
        i += 1

font = FontBuilder(4096, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap(cmap)
font.setupGlyf(glyphs)
table = font.font["glyf"]
font.setupHorizontalMetrics({n: (256, getattr(table[n], "xMin", 0)) for n in glyphs})
font.setupHorizontalHeader(ascent=4096, descent=0)
font.setupNameTable({"familyName": "Look", "styleName": "Regular"})
font.setupOS2(sTypoAscender=4096, usWinAscent=4096)
font.setupPost(keepGlyphNames=False)
font.font["head"].created = font.font["head"].modified = 0
font.font.recalcTimestamp = False
font.save("pkg/font/testdata/look.ttf")
