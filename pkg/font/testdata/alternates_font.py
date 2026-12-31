# Builds compose_alternates.ttf, for the measurement of `calt`: letters that take another form by their neighbours.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/alternates_font.py      (from the repository root)
#
# All glyphs are the same box, and each has another width, so that the glyph and its place both tell what happened.
# The rules: a letter after another one, before another one, with a space between the two, with three letters between,
# a rule that keeps a letter as it is, a ligature called in context, and one without context.
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

LETTERS = 'abcdefghijklmnopqrstuvwxyzA'
SIGNS = {'acute': 0x301, 'macron': 0x304, 'tilde': 0x303, 'dieresis': 0x308, 'dot': 0x323}
# Glyphs without a character.
OWN = ['dotless', 'acute_flat', 'macron_flat', 'gtilde', 'join', 'triple', *[f'n{i}' for i in range(8)]]
ORDER = ['.notdef', 'space', *LETTERS, *SIGNS, *OWN]

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(ORDER)
fb.setupCharacterMap({0x20: 'space', **{ord(c): c for c in LETTERS}, **{c: n for n, c in SIGNS.items()}})
pen = TTGlyphPen(None)
for i, p in enumerate([(40, 0), (40, 500), (300, 500), (300, 0)]):
    (pen.lineTo if i else pen.moveTo)(p)
pen.closePath()
box, empty = pen.glyph(), TTGlyphPen(None).glyph()
fb.setupGlyf({g: empty if g == 'space' else box for g in ORDER})
fb.setupHorizontalMetrics({g: (400 + 11 * i, 0 if g == 'space' else 40) for i, g in enumerate(ORDER)})
fb.setupHorizontalHeader(ascent=900, descent=-300)
fb.setupNameTable({'familyName': 'Compose Test', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=900, sTypoDescender=-300, usWinAscent=900, usWinDescent=300)
fb.setupPost(keepGlyphNames=False)
addOpenTypeFeaturesFromString(fb.font, """
lookup X { sub x by n0; sub y by n1; sub z by n2; } X;
lookup J { sub a b by join; sub x y by triple; } J;
lookup K { sub c d by n3; } K;
lookup C {
  ignore sub b x' c;
  sub b x' lookup X;
  sub x' lookup X space y;
  sub y space y' lookup X;
  sub y' lookup X c;
  sub z' lookup X a a a;
  sub a' lookup J b' x;
} C;
feature calt { lookup C; lookup K; } calt;
""")
fb.font['head'].created = fb.font['head'].modified = 0
fb.font.recalcTimestamp = False
fb.save('pkg/font/testdata/compose_alternates.ttf')
