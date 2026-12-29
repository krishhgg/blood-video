# Builds kerning.ttf: rules that move letters, in a font with 10,000 units per em, for capture_kerning.mjs.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/kerning_font.py      (from the repository root)
#
# With a power of two, a font unit would be exact in 32 bits at every size, and rounding would not show.
# "a" to "h" have no picture. Before "x", each of "a" to "g" moves it, and "h" does not.
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

moves = {"a": -550, "b": 7, "c": -2001, "d": 3003, "e": -4999, "f": 5901, "g": 7001}
names = [".notdef", *"abcdefgh", "x"]
pen = TTGlyphPen(None)
pen.moveTo((0, 0))
pen.lineTo((0, 5000))
pen.lineTo((5000, 5000))
pen.lineTo((5000, 0))
pen.closePath()

font = FontBuilder(10000, isTTF=True)
font.setupGlyphOrder(names)
font.setupCharacterMap({ord(n): n for n in names[1:]})
font.setupGlyf({n: pen.glyph() if n == "x" else TTGlyphPen(None).glyph() for n in names})
font.setupHorizontalMetrics({n: (5000, 0) for n in names})
font.setupHorizontalHeader(ascent=10000, descent=0)
font.setupNameTable({"familyName": "Kerning", "styleName": "Regular"})
font.setupOS2(sTypoAscender=10000, usWinAscent=10000)
font.setupPost(keepGlyphNames=False)
rules = "".join(f"pos {n} <0 0 {v} 0> x <{v} {-v} 0 0>;\n" for n, v in moves.items())
addOpenTypeFeaturesFromString(font.font, f"languagesystem DFLT dflt;\nlanguagesystem latn dflt;\nfeature kern {{\n{rules}}} kern;")
font.font["head"].created = font.font["head"].modified = 0
font.font.recalcTimestamp = False
font.save("pkg/font/testdata/kerning.ttf")
