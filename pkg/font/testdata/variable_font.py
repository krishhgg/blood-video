# Builds variable.ttf and variable_map.ttf for the measurement of variable widths.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/variable_font.py      (from the repository root)
#
# Both have one axis, wght, and glyphs whose widths tell how a browser computes them. An em has 16384
# units, so at 256 px a unit is 1/64 px. The outlines are plain boxes and do not vary.
#
# variable.ttf runs from 144 over 400 to 912, so each weight is an exact coordinate and many widths
# end in one half. variable_map.ttf runs from 100 over 400 to 900 and has an avar table, so
# coordinates have to be rounded. Its HVAR has an index map that ends before the last glyphs.
import struct
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable

F = lambda x: round(x * 16384)
# Start, peak and end on the axis.
REGIONS = [(0, 1, 1), (-1, -1, 0), (0, 0.5, 1), (0.5, 1, 1), (-1, -0.5, 0), (0, 0.3, 0.7), (0.1, 0.45, 0.9),
           (-1, -0.7, -0.2), (0.6, 0.4, 1), (-0.5, 0.5, 1), (0, 0, 0)]
# Character: advance, then the change in each of the first regions.
WIDTHS = {
    'A': (20000, [32000, -16384]),              # shows the coordinate itself
    'B': (1000, [1, -1]),
    'C': (1000, [3, -3]),
    'D': (1000, [-5, 5]),
    'E': (1000, [0, 0, 5, -7, 9]),
    'F': (1000, [11, -13, 17, 19, -23, 29, -31, 37]),
    'G': (1000, [0, 0, 0, 0, 0, 101, 103, 107]),
    'H': (1000, [0] * 8 + [500, 700, 900]),     # regions that the specification says to ignore
    'I': (100, [-5000, -5000]),                 # would get a negative width
    'J': (1000, [40000, 70000]),                # needs 32-bit deltas
    'K': (1000, [7, -7]),
}
LONG = 'J'


def regions():
    return struct.pack('>HH', 1, len(REGIONS)) + b''.join(struct.pack('>hhh', *map(F, r)) for r in REGIONS)


def rows(items, words, long):
    big, small = ('>i', '>h') if long else ('>h', '>b')
    head = struct.pack('>HHH', len(items), words | (0x8000 if long else 0), len(REGIONS)) + struct.pack(f'>{len(REGIONS)}H', *range(len(REGIONS)))
    return head + b''.join(b''.join(struct.pack(big if i < words else small, d) for i, d in enumerate(r + [0] * (len(REGIONS) - len(r)))) for r in items)


def store(*datas):
    r = regions()
    at = 8 + 4 * len(datas) + len(r)
    out = struct.pack('>HIH', 1, 8 + 4 * len(datas), len(datas))
    for d in datas:
        out += struct.pack('>I', at)
        at += len(d)
    return out + r + b''.join(datas)


def hvar(mapped):
    names = list(WIDTHS)
    if not mapped:
        # Without a map glyph g is row g of the first list. 32-bit rows are needed for one of them.
        # The last glyph, L, has no row.
        s = store(rows([[0]] + [WIDTHS[c][1] for c in names] + [[0]], 3, True))
        return struct.pack('>HHIIII', 1, 0, 20, 0, 0, 0) + s
    short = [c for c in names if c != LONG]
    s = store(rows([WIDTHS[c][1] for c in short], 11, False), rows([[0], WIDTHS[LONG][1]], 2, True))
    # .notdef has no entry in the store. The map ends at K, so the space and L use the entry of K.
    entries = [(0xFFFF, 0xFFFF)] + [(1, 1) if c == LONG else (0, short.index(c)) for c in names]
    m = struct.pack('>BBH', 0, 0x3F, len(entries)) + b''.join(struct.pack('>HH', *e) for e in entries)
    return struct.pack('>HHIIII', 1, 0, 20, 20 + len(s), 0, 0) + s + m


def raw(tag, data):
    t = DefaultTable(tag)
    t.data = data
    return t


def build(path, axis, avar):
    names = ['.notdef', *WIDTHS, 'space', 'L']
    fb = FontBuilder(16384, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({32 if n == 'space' else ord(n): n for n in names[1:]})
    glyphs = {}
    for n in names:
        pen = TTGlyphPen(None)
        if n != 'space':
            for i, p in enumerate([(100, 0), (100, 9000), (900, 9000), (900, 0)]):
                (pen.moveTo if i == 0 else pen.lineTo)(p)
            pen.closePath()
        glyphs[n] = pen.glyph()
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (WIDTHS[n][0] if n in WIDTHS else 1000, 0 if n == 'space' else 100) for n in names})
    fb.setupHorizontalHeader(ascent=13000, descent=-3384)
    fb.setupNameTable({'familyName': 'Variable Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=13000, sTypoDescender=-3384, usWinAscent=13000, usWinDescent=3384)
    fb.setupPost(keepGlyphNames=False)
    fb.setupFvar([('wght', *axis, 'Weight')], [])
    fb.font['HVAR'] = raw('HVAR', hvar(avar is not None))
    if avar is not None:
        fb.font['avar'] = raw('avar', struct.pack('>HHHHH', 1, 0, 0, 1, len(avar)) + b''.join(struct.pack('>hh', F(a), F(b)) for a, b in avar))
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(path)


HERE = 'pkg/font/testdata/'
build(HERE + 'variable.ttf', (144, 400, 912), None)
build(HERE + 'variable_map.ttf', (100, 400, 900), [(-1, -1), (-0.667, -0.72), (-0.3, -0.21), (0, 0), (0.2, 0.17), (0.41, 0.53), (0.8, 0.77), (1, 1)])
