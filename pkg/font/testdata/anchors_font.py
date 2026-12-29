# Builds the fonts for capture_anchors.mjs: marks on letters and on other marks, with 10,000 units per em.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/anchors_font.py      (from the repository root)
#
# With a power of two, a font unit would be exact in 32 bits at every size, and rounding would not show.
# "a" to "h" and U+0304 have no picture. That of U+0301 hangs from its origin, so its upper left corner tells
# where the mark is. A browser stores that corner and the size, so the lower one would be less exact. In anchors_weight.ttf the anchors change with the weight.
import struct
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable

LETTERS = {'a': (3001, 7003), 'b': (-2999, 5501), 'c': (7, -11), 'd': (12007, 9001), 'e': (4999, -3307), 'f': (-8191, 13), 'g': (601, 15013)}
MARKS = {'acute': (0x301, -1009, 5003), 'macron': (0x304, 2003, -4001)}
names = ['.notdef', *LETTERS, 'h', *MARKS]
pen = TTGlyphPen(None)
for i, p in enumerate([(0, -5000), (0, 0), (5000, 0), (5000, -5000)]):
    (pen.lineTo if i else pen.moveTo)(p)
pen.closePath()
box = pen.glyph()


def build(name, axis):
    fb = FontBuilder(10000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({**{ord(n): n for n in [*LETTERS, 'h']}, **{code: n for n, (code, _, _) in MARKS.items()}})
    fb.setupGlyf({n: box if n == 'acute' else TTGlyphPen(None).glyph() for n in names})
    fb.setupHorizontalMetrics({n: (0 if n in MARKS else 5003, 0) for n in names})
    fb.setupHorizontalHeader(ascent=10000, descent=0)
    fb.setupNameTable({'familyName': 'Anchors', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=10000, usWinAscent=10000)
    fb.setupPost(keepGlyphNames=False)
    if axis:
        fb.setupFvar([('wght', 144, 400, 912, 'Weight')], [])
        # The widths do not change.
        store = struct.pack('>HIHIHHhhh', 1, 12, 1, 22, 1, 1, 0, 16384, 16384) + struct.pack('>4H', len(names), 0, 1, 0)
        fb.font['HVAR'] = DefaultTable('HVAR')
        fb.font['HVAR'].data = struct.pack('>HHIIII', 1, 0, 20, 0, 0, 0) + store + bytes(len(names))
    # Each anchor moves by other numbers, also the two that meet.
    move = lambda v, k: f'(wght=144:{v - 13 * k - 7} wght=400:{v} wght=912:{v + 37 * k + 3})' if axis else v
    anchor = lambda x, y, k: f'<anchor {move(x, k)} {move(y, -k - 2)}>'
    x, y = MARKS['acute'][1:]
    rules = f'markClass acute {anchor(x, y, 1)} @TOP; markClass macron {anchor(*MARKS["macron"][1:], 2)} @TOP;\n'
    rules += 'feature mark {' + ''.join(f'pos base {g} {anchor(*at, k + 3)} mark @TOP;' for k, (g, at) in enumerate(LETTERS.items()))
    # On "h" the anchors are the same, so nothing moves.
    rules += f'pos base h {anchor(x, y, 1)} mark @TOP; }} mark;\n'
    rules += f'feature mkmk {{ pos mark macron {anchor(-307, 6007, 5)} mark @TOP; }} mkmk;'
    gdef = f'table GDEF {{ GlyphClassDef [{" ".join([*LETTERS, "h"])}],,[acute macron],; }} GDEF;\n'
    addOpenTypeFeaturesFromString(fb.font, gdef + rules)
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(f'pkg/font/testdata/{name}.ttf')


build('anchors', False)
build('anchors_weight', True)
