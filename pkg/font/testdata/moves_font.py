# Builds moves.ttf and moves_free.ttf for the measurement of outlines that change with the weight.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/moves_font.py      (from the repository root)
#
# The axis runs from 144 over 400 to 912, so each weight is an exact coordinate. An em has only 16
# units, so that a rounding to whole units shows in the picture. moves.ttf has an HVAR table that
# changes no width; moves_free.ttf has none, so its widths follow from the outlines.
import struct
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable
from fontTools.ttLib.tables.TupleVariation import TupleVariation


def outline(*contours):
    pen = TTGlyphPen(None)
    for c in contours:
        if len(c[0]) == 3:
            pen.qCurveTo(*[p[:2] for p in c], None)     # only control points
        else:
            pen.moveTo(c[0])
            for p in c[1:]:
                pen.lineTo(p)
        pen.closePath()
    return pen.glyph()


def parts(*items):
    pen = TTGlyphPen({name: None for name, *_ in items})
    for name, x, y, scale in items:
        pen.addComponent(name, (scale, 0, 0, scale, x, y))
    return pen.glyph()


def box(x0, y0, x1, y1):
    return [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]


def ring(x0, y0, x1, y1):
    xm, ym = (x0 + x1) // 2, (y0 + y1) // 2
    return [(x, y, 0) for x, y in [(x0, y0), (x0, ym), (x0, y1), (xm, y1), (x1, y1), (x1, ym), (x1, y0), (xm, y0)]]


STILL = [(0, 0)] * 4
GLYPHS = {
    '.notdef': outline(box(4, 0, 8, 8)),
    'A': outline(box(4, 0, 8, 8)),
    'B': outline([(4, 0), (4, 8), (6, 8), (6, 4), (8, 4), (8, 0)]),
    'C': parts(('.notdef', 1, 0, 1)),
    'D': outline(box(4, 0, 8, 8)),
    'E': outline(box(2, 0, 6, 8), box(8, 2, 12, 10)),
    'F': outline(box(2, 0, 6, 8), box(8, 2, 12, 10)),
    'G': outline(box(2, 0, 6, 8), box(8, 2, 12, 10)[::-1]),
    'H': outline(ring(1, 0, 13, 12), ring(4, 3, 10, 9)[::-1]),
    'I': outline([(2, 0), (4, 9), (8, 9), (11, 0)]),
    'J': parts(('A', 1, 2, 0.5), ('.notdef', 6, 0, 1)),
    'K': outline(box(3, 0, 7, 8)),
    'L': parts(('K', 0, 0, 1), ('A', 3, 2, 1)),     # says that it is narrower than K
    'M': parts(('K', 0, 0, 1), ('A', 3, 2, 1)),
    'N': outline(box(4, 0, 8, 8)),
    'O': outline(box(4, 0, 8, 8)),
    'P': outline(box(4, 0, 8, 8)),
    'space': outline(),
}
GLYPHS['F'].flags[0] |= 0x40            # says that contours overlap
GLYPHS['L'].components[0].flags |= 0x200     # takes the width of its first part


def both(up):
    return [({'wght': (0, 1, 1)}, up), ({'wght': (-1, -1, 0)}, [p and (-p[0], -p[1]) for p in up])]


MOVES = {
    'A': both([(0, 0), (0, 0), (2, 0), (2, 0)] + STILL),               # the right edge
    'B': both([(0, 0), None, None, None, (2, 0), (2, 0)] + STILL),     # the middle edge follows
    'C': both([(2, 1)] + STILL),                                       # a part moves
    'D': both([(0, 0)] * 4 + [(2, 0), (0, 0), (0, 0), (0, 0)]),        # only the origin moves
    'E': both([(0, 0), (0, 0), (4, 0), (4, 0)] + [(-1, 0)] * 4 + STILL),    # meet when bold
    'F': both([(0, 0), (0, 0), (4, 0), (4, 0)] + [(-1, 0)] * 4 + STILL),
    'G': both([(0, 0), (0, 0), (4, 0), (4, 0)] + [(-1, 0)] * 4 + STILL),
    'H': both([None] * 8 + [(1, 1), None, None, None, (-1, -1), None, None, None] + STILL),
    # Sets that apply together, one of them only around its peak.
    'I': [({'wght': (0, 1, 1)}, [(0, 0), (0, 0), (1, 0), (1, 0)] + STILL), ({'wght': (0, 1, 1)}, [(0, 0), (1, 0), (0, 1), (0, 0)] + STILL),
          ({'wght': (0.1, 0.45, 0.9)}, [(-1, 0), (0, 3), None, None] + STILL), ({'wght': (-1, -0.5, 0)}, [None, (0, -5), (0, -4), None] + STILL)],
    'J': both([(3, 2), (-3, -1)] + STILL),
    'K': both([(0, 0), (0, 0), (1, 0), (1, 0), (1, 0), (4, 0), (0, 0), (0, 0)]),     # width and origin
    'L': both([(0, 0), (1, 0), (2, 0), (7, 0), (0, 0), (0, 0)]),
    'M': both([(0, 0), (1, 0), (2, 0), (7, 0), (0, 0), (0, 0)]),
    # Regions that the specification says to ignore, for the right edge. The top moves as usual.
    'N': [({'wght': (-0.5, 0.5, 1)}, [(0, 0), (0, 0), (2, 0), (2, 0)] + STILL), ({'wght': (0, 1, 1)}, [(0, 0), (0, 2), (0, 2), (0, 0)] + STILL)],
    'O': [({'wght': (0.6, 0.4, 1)}, [(0, 0), (0, 0), (2, 0), (2, 0)] + STILL), ({'wght': (0, 1, 1)}, [(0, 0), (0, 2), (0, 2), (0, 0)] + STILL)],
    'P': [({'wght': (0.1, 0.8, 0.7)}, [(0, 0), (0, 0), (2, 0), (2, 0)] + STILL), ({'wght': (0, 1, 1)}, [(0, 0), (0, 2), (0, 2), (0, 0)] + STILL)],
    'space': both([(0, 0), (3, 0), (0, 0), (0, 0)]),
}


def build(path, hvar):
    names = list(GLYPHS)
    fb = FontBuilder(16, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({32 if n == 'space' else ord(n): n for n in names[1:]})
    fb.setupGlyf(GLYPHS)
    fb.setupHorizontalMetrics({n: (11 if n == 'L' else 16, getattr(GLYPHS[n], 'xMin', 0)) for n in names})
    fb.setupHorizontalHeader(ascent=14, descent=-2)
    fb.setupNameTable({'familyName': 'Moves Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=14, sTypoDescender=-2, usWinAscent=14, usWinDescent=2)
    fb.setupPost(keepGlyphNames=False)
    fb.setupFvar([('wght', 144, 400, 912, 'Weight')], [])
    fb.setupGvar({n: [TupleVariation(region, moves) for region, moves in MOVES.get(n, [])] for n in names})
    if hvar:
        # One region and one row for each glyph, with no change.
        store = struct.pack('>HIHIHHhhh', 1, 12, 1, 22, 1, 1, 0, 16384, 16384) + struct.pack('>HHHH', len(names), 0, 1, 0) + bytes(len(names))
        fb.font['HVAR'] = DefaultTable('HVAR')
        fb.font['HVAR'].data = struct.pack('>HHIIII', 1, 0, 20, 0, 0, 0) + store
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(path)


HERE = 'pkg/font/testdata/'
build(HERE + 'moves.ttf', True)
build(HERE + 'moves_free.ttf', False)
