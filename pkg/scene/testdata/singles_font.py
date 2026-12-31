# Builds the fonts in singles/ for record_singles.mjs.
#
#   pip install fonttools==4.63.0
#   python3 pkg/scene/testdata/singles_font.py      (from the repository root)
#
# Every glyph is empty and has a width of its own, so the width of a text tells the file and the glyphs.
# 0.ttf to 7.ttf are for the characters that stand for a single other one, such as U+1F71 for U+03AC. The number says
# what they have for each of them: 1 the character, 2 the other one, and 4 the last pieces, U+03B1 and U+0301 here.
# pieces.ttf has the last pieces of all characters that are a letter and a mark. steps.ttf has only marks and letters
# that have a mark already, such as U+1F00 for U+1F04. all.ttf has everything, and other widths.
# Needs a Python with Unicode 15.0.
import os
import unicodedata

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

assert unicodedata.unidata_version == '15.0.0'
BLOCKS = [(0xC0, 0x24F), (0x374, 0x3E1), (0x3F0, 0x52F), (0x1E00, 0x2001), (0x2100, 0x22FF)]


def step(c): return [ord(m) for m in ''.join(chr(int(x, 16)) for x in unicodedata.decomposition(chr(c)).split())]
def pieces(c): return [ord(m) for m in unicodedata.normalize('NFD', chr(c))]


letters = [c for a, b in BLOCKS for c in range(a, b + 1) if (d := unicodedata.decomposition(chr(c))) and '<' not in d]
singles = [c for c in letters if len(step(c)) == 1]
pairs = [c for c in letters if len(step(c)) == 2]
NEXT = {0x20, 0x78, 0x3B2, 0x436}
every = sorted(NEXT | {p for c in letters for p in [c, *step(c), *pieces(c)]})


def build(name, characters, base):
    glyphs = {c: f'u{c:04X}' for c in sorted(characters)}
    order = ['.notdef', *glyphs.values()]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(glyphs)
    fb.setupGlyf({g: TTGlyphPen(None).glyph() for g in order})
    fb.setupHorizontalMetrics({'.notdef': (base, 0), **{g: (base + every.index(c), 0) for c, g in glyphs.items()}})
    fb.setupHorizontalHeader(ascent=900, descent=-300)
    fb.setupNameTable({'familyName': 'Singles Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=900, usWinAscent=900, usWinDescent=300)
    fb.setupPost(keepGlyphNames=False)
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(f'pkg/scene/testdata/singles/{name}.ttf')


os.makedirs('pkg/scene/testdata/singles', exist_ok=True)
for number in range(8):
    build(number, NEXT | {p for c in singles for bit, role in ((1, [c]), (2, step(c)), (4, pieces(c))) if number & bit for p in role}, 2000)
build('pieces', NEXT | {p for c in pairs for p in pieces(c)}, 2000)
build('steps', NEXT | {p for c in pairs if len(pieces(c)) > 2 for p in step(c)}, 2000)
build('all', every, 5000)
