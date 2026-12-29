# Builds overlap.ttf: contours that overlap inside pixels, to show how a browser fills them.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/overlap_font.py      (from the repository root)
#
# Drawn at 64 px, 64 units are one pixel. Each shape comes twice: from U+E000 as it is, and from
# U+E800 with the flags by which a font says that its contours overlap.
import random

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables._g_l_y_f import OVERLAP_COMPOUND, flagOverlapSimple

glyphs, cmap = {".notdef": TTGlyphPen(None).glyph()}, {}


def drawn(contours):
    pen = TTGlyphPen(None)
    for points in contours:
        pen.moveTo(points[0])
        for p in points[1:]:
            pen.lineTo(p)
        pen.closePath()
    return pen.glyph()


def joined(names):
    pen = TTGlyphPen(dict.fromkeys(names))
    for name in names:
        pen.addComponent(name, (1, 0, 0, 1, 0, 0))
    return pen.glyph()


def add(index, make):
    for base in (0xE000, 0xE800):
        name = f"u{base + index:X}"
        glyphs[name] = make()
        cmap[base + index] = name
    if glyphs[name].isComposite():
        for part in glyphs[name].components:
            part.flags |= OVERLAP_COMPOUND
    else:
        glyphs[name].flags[0] |= flagOverlapSimple


def triangle(turn):
    while True:
        a, b, c = [(random.randint(0, 640), random.randint(0, 640)) for _ in range(3)]
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) > 30000:
            return [a, b, c] if (area < 0) == turn else [c, b, a]


def box(turn):
    # Heights are on quarter pixels, so rounding has no effect.
    x, y = random.randint(0, 200), random.randint(0, 12) * 16
    w, h = random.randint(8, 200), random.randint(1, 12) * 16
    points = [(x, y), (x, y + h), (x + w, y + h), (x + w, y)]
    return points if turn else points[::-1]


random.seed(5)
for i in range(60):
    pair = [box(True), box(True), box(True)]
    add(i, lambda: drawn(pair))
for i in range(60, 120):
    pair = [box(True), box(False), box(True)]
    add(i, lambda: drawn(pair))
for i in range(120, 180):
    pair = [triangle(True), triangle(True)]
    add(i, lambda: drawn(pair))
for i in range(180, 240):
    pair = [triangle(True), triangle(False)]
    add(i, lambda: drawn(pair))
for i in range(240, 300):
    star = [(random.randint(0, 640), random.randint(0, 640)) for _ in range(5)]
    add(i, lambda: drawn([star]))
for i in range(300, 360):
    names = []
    for k in range(2):
        names.append(f"part{i}.{k}")
        glyphs[names[k]] = drawn([box(True)])
    add(i, lambda: joined(names))

font = FontBuilder(4096, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap(cmap)
font.setupGlyf(glyphs)
table = font.font["glyf"]
font.setupHorizontalMetrics({n: (256, getattr(table[n], "xMin", 0)) for n in glyphs})
font.setupHorizontalHeader(ascent=4096, descent=0)
font.setupNameTable({"familyName": "Overlap", "styleName": "Regular"})
font.setupOS2(sTypoAscender=4096, usWinAscent=4096)
font.setupPost(keepGlyphNames=False)
font.font["head"].created = font.font["head"].modified = 0
font.font.recalcTimestamp = False
font.save("pkg/font/testdata/overlap.ttf")
