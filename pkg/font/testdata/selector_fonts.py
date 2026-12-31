# Builds six fonts for capture_selector_fonts.mjs, which know U+FE0F and U+FE0E in different ways. The files are never committed.
# Usage, with fonttools==4.63.0: selector_fonts.py FOLDER
import sys

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

WIDTHS = {".notdef": 610, "space": 250, "sign": 900, "A": 500, "selector": 300, "other": 1234}
BASES, SELECTORS = (0x2764, 0x1F44B), (0xFE0E, 0xFE0F)


def box(name, width):
    pen = TTGlyphPen(None)
    if name != "space":
        pen.moveTo((40, 0))
        for point in ((40, 600), (width - 40, 600), (width - 40, 0)):
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


for kind in ("none", "glyph", "ligature", "kerning", "same", "own"):
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(list(WIDTHS))
    codes = {0x20: "space", 0x41: "A", **{c: "sign" for c in BASES}}
    if kind in ("glyph", "ligature", "kerning"):
        codes.update({c: "selector" for c in SELECTORS})
    font.setupCharacterMap(codes)
    font.setupGlyf({n: box(n, w) for n, w in WIDTHS.items()})
    font.setupHorizontalMetrics({n: (w, 0) for n, w in WIDTHS.items()})
    font.setupHorizontalHeader(ascent=900, descent=-200)
    font.setupNameTable({"familyName": kind, "styleName": "Regular"})
    font.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
    font.setupPost()
    if kind in ("same", "own"):
        table = CmapSubtable.newSubtable(14)
        table.platformID, table.platEncID, table.language, table.cmap = 0, 5, 0, {}
        table.uvsDict = {s: [(c, None if kind == "same" else "other") for c in BASES] for s in SELECTORS}
        font.font["cmap"].tables.append(table)
    pairs = "pos sign sign -30; pos A sign -110; pos sign A -120;"
    if kind == "kerning":
        pairs += " pos sign selector -200; pos selector sign -210; pos selector A -220;"
    rules = "feature liga { sub sign selector by other; } liga;" if kind == "ligature" else ""
    addOpenTypeFeaturesFromString(font.font, f"{rules} feature kern {{ {pairs} }} kern;")
    font.save(f"{sys.argv[1]}/{kind}.ttf")
