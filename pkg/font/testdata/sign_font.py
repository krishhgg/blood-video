# Builds the font for capture_signs.mjs: every sign has the same glyph as the arrow U+2192, and every pair of glyphs is kerned by another
# value in each script. So a text with a sign is as wide as the same text with the arrow only if the browser sets both by the same rules.
# The file is never committed. Usage, with fonttools==4.63.0: sign_font.py FILE SIGNS
import sys

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

path, signs = sys.argv[1:]
widths = {".notdef": 610, "space": 250, "sign": 900, "A": 500, "V": 520, "ya": 540, "one": 430}
codes = {0x20: "space", 0x31: "one", 0x41: "A", 0x56: "V", 0x44F: "ya", **{ord(c): "sign" for c in signs}}


def box(width):
    pen = TTGlyphPen(None)
    if width:
        pen.moveTo((40, 0))
        for point in ((40, 600), (width - 40, 600), (width - 40, 0)):
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


def pairs(value):
    names = [n for n in widths if n != ".notdef"]
    return "".join(f"  pos {a} {b} {value - i};\n" for i, (a, b) in enumerate((a, b) for a in names for b in names))


font = FontBuilder(1000, isTTF=True)
font.setupGlyphOrder(list(widths))
font.setupCharacterMap(codes)
font.setupGlyf({n: box(0 if n == "space" else w) for n, w in widths.items()})
font.setupHorizontalMetrics({n: (w, 0) for n, w in widths.items()})
font.setupHorizontalHeader(ascent=900, descent=-200)
font.setupNameTable({"familyName": "Sign", "styleName": "Regular"})
font.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
font.setupPost()
addOpenTypeFeaturesFromString(font.font, f"""languagesystem DFLT dflt;
languagesystem latn dflt;
languagesystem cyrl dflt;
feature kern {{
  script DFLT; language dflt;
{pairs(-20)}  script latn; language dflt;
{pairs(-110)}  script cyrl; language dflt;
{pairs(110)}}} kern;
""")
font.save(path)
