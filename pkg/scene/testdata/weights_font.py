# Builds weights.ttf, the font for the measurement of text whose weight the page chooses.
#
#   pip install fonttools==4.63.0
#   python3 pkg/scene/testdata/weights_font.py      (from the repository root)
#
# The shapes are made of boxes, slanted bars and ovals, and were drawn for this file. Everything that a variable font can
# change does change: outlines, widths, kerning, the height of a line and the height of "x". The axis runs from 200 over
# 400 to 900 and is bent, so that a mistake in any step shows. The bars overlap, as in most variable fonts.
import sys
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables import otTables
from fontTools.ttLib.tables._g_l_y_f import flagOverlapSimple
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.varLib import builder

LEAST, NORMAL, MOST = 200, 400, 900
TALL, DEEP = 720, -200
# Of the lightest, the normal and the boldest weight: how thick a bar is, how high "x" is, how wide letters are, ascent
# and descent of a line.
MASTERS = [dict(bar=30, x=480, wide=440, up=900, down=230), dict(bar=84, x=500, wide=480, up=930, down=240), dict(bar=190, x=548, wide=610, up=1010, down=300)]


def box(a, b, c, d): return [('line', [(a, b), (a, d), (c, d), (c, b)])]


def bar(x, y, to_x, to_y, w):
    """A slanted bar that is `w` wide along the line."""
    return [('line', [(x, y), (to_x, to_y), (to_x + w, to_y), (x + w, y)])]


def oval(a, b, c, d, turn=False):
    """Four bows, each with two control points."""
    k = lambda p, q: p + (q - p) * 0.2071
    x, y = (a + c) / 2, (b + d) / 2
    points = [(a, y), (a, k(d, b)), (k(a, c), d), (x, d), (k(c, a), d), (c, k(d, b)), (c, y), (c, k(b, d)), (k(c, a), b), (x, b), (k(a, c), b), (a, k(b, d))]
    return [('bow', points[:1] + points[:0:-1] if turn else points)]


def shapes(m):
    s, x, w = m['bar'], m['x'], m['wide']
    t = s * 0.8                                    # Bars that lie are thinner.
    left, right = 50, w - 50
    ring = lambda low, high: oval(left, low, right, high) + oval(left + s, low + t, right - s, high - t, True)
    stem = lambda a, low, high: box(a, low, a + s, high)
    flat = lambda y, a=left, b=right: box(a, y, b, y + t)
    l, r = left, right - s
    half = (w - s) / 2
    out = {
        'space': (w * 0.55, []),
        'a': (w, ring(0, x) + stem(r, 0, x)),
        'b': (w, ring(0, x) + stem(l, 0, TALL)),
        'c': (w - 40, flat(0) + flat(x - t) + stem(l, 0, x)),
        'd': (w, ring(0, x) + stem(r, 0, TALL)),
        'e': (w, flat(0) + flat(x - t) + flat(x / 2 - t / 2) + stem(l, 0, x) + stem(r, x / 2, x)),
        'f': (w - 130, stem(l + 50, 0, TALL) + flat(TALL - t, l + 50, right - 90) + flat(x - t, l, right - 110)),
        'g': (w, ring(0, x) + stem(r, DEEP, x) + flat(DEEP)),
        'h': (w, stem(l, 0, TALL) + stem(r, 0, x) + flat(x - t)),
        'i': (100 + s, stem(l, 0, x) + stem(l, x + 80, x + 80 + s)),
        'k': (w, stem(l, 0, TALL) + bar(l, x / 2, r, x, s) + bar(r, 0, l, x / 2, s)),
        'l': (100 + s, stem(l, 0, TALL)),
        'm': (w + 250, stem(l, 0, x) + stem((w + 250 - s) / 2, 0, x) + stem(r + 250, 0, x) + flat(x - t, l, right + 250)),
        'n': (w, stem(l, 0, x) + stem(r, 0, x) + flat(x - t)),
        'o': (w, ring(0, x)),
        'p': (w, ring(0, x) + stem(l, DEEP, x)),
        'r': (w - 120, stem(l, 0, x) + flat(x - t, l, right - 100)),
        's': (w - 40, flat(0, l, right - 40) + flat(x / 2 - t / 2, l, right - 40) + flat(x - t, l, right - 40) + stem(l, x / 2, x) + stem(r - 40, 0, x / 2)),
        't': (w - 130, stem(l + 60, 0, x + 140) + flat(x - t, l, right - 100) + flat(0, l + 60, right - 100)),
        'u': (w, stem(l, 0, x) + stem(r, 0, x) + flat(0)),
        'v': (w, bar(half, 0, 20, x, s) + bar(half, 0, w - 20 - s, x, s)),
        'w': (w + 220, bar(130, 0, 20, x, s) + bar(130, 0, (w + 220 - s) / 2, x, s) + bar(w + 90 - s, 0, (w + 220 - s) / 2, x, s) + bar(w + 90 - s, 0, w + 200 - s, x, s)),
        'x': (w, bar(20, 0, w - 20 - s, x, s) + bar(w - 20 - s, 0, 20, x, s)),
        'y': (w, bar(half, 0, 20, x, s) + bar(half - 100, DEEP, w - 20 - s, x, s)),
        'z': (w, flat(0) + flat(x - t) + bar(l, 0, r, x, s)),
        'A': (w + 100, bar(20, 0, half + 50, TALL, s) + bar(w + 80 - s, 0, half + 50, TALL, s) + flat(180, 120, w - 20)),
        'T': (w + 60, stem(half + 30, 0, TALL) + flat(TALL - t, 20, w + 40)),
        'V': (w + 100, bar(half + 50, 0, 20, TALL, s) + bar(half + 50, 0, w + 80 - s, TALL, s)),
        'O': (w + 160, oval(l, 0, right + 160, TALL) + oval(l + s, t, right + 160 - s, TALL - t, True)),
        'period': (100 + s, stem(l, 0, s)),
        'hyphen': (w - 100, flat(x / 2 - t / 2, l, right - 100)),
        '.notdef': (w, box(l, 0, right, TALL)),
    }
    return {n: (round(width), [(kind, [(round(a), round(b)) for a, b in points]) for kind, points in parts]) for n, (width, parts) in out.items()}


def glyph(parts):
    pen = TTGlyphPen(None)
    for kind, p in parts:
        pen.moveTo(p[0])
        if kind == 'line':
            for q in p[1:]:
                pen.lineTo(q)
        else:
            for i in range(1, len(p), 3):
                pen.qCurveTo(p[i], p[i + 1], p[(i + 2) % len(p)])
        pen.closePath()
    out = pen.glyph()
    if out.numberOfContours > 1:
        out.flags[0] |= flagOverlapSimple
    return out


def main(path):
    drawn = [shapes(m) for m in MASTERS]
    names = ['.notdef', 'space'] + sorted(set(drawn[1]) - {'.notdef', 'space'})
    sets = [{n: glyph(d[n][1]) for n in names} for d in drawn]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({{'space': 32, 'period': 46, 'hyphen': 45}.get(n) or ord(n): n for n in names if n != '.notdef'})
    fb.setupGlyf(sets[1])
    fb.setupHorizontalMetrics({n: (drawn[1][n][0], getattr(sets[1][n], 'xMin', 0) if sets[1][n].numberOfContours else 0) for n in names})
    normal = MASTERS[1]
    fb.setupHorizontalHeader(ascent=normal['up'], descent=-normal['down'], lineGap=0)
    fb.setupNameTable({'familyName': 'Weights Test', 'styleName': 'Regular'})
    fb.setupOS2(version=4, fsSelection=64 | 128, sTypoAscender=normal['up'], sTypoDescender=-normal['down'], sTypoLineGap=0, usWinAscent=1100, usWinDescent=320, sxHeight=normal['x'], sCapHeight=TALL)
    fb.setupPost(keepGlyphNames=False)
    fb.setupFvar([('wght', LEAST, NORMAL, MOST, 'Weight')], [])
    fb.font['avar'] = newTable('avar')
    fb.font['avar'].segments = {'wght': {-1.0: -1.0, 0.0: 0.0, 0.4: 0.55, 1.0: 1.0}}

    ends = [(0, {'wght': (-1.0, -1.0, 0.0)}), (2, {'wght': (0.0, 1.0, 1.0)})]
    changes = {}
    for n in names:
        points = lambda k: (list(sets[k][n].coordinates) if sets[k][n].numberOfContours else []) + [(0, 0), (drawn[k][n][0], 0), (0, 0), (0, 0)]
        changes[n] = [TupleVariation(axes, [(a - c, b - d) for (a, b), (c, d) in zip(points(k), points(1), strict=True)]) for k, axes in ends]
    fb.setupGvar(changes)

    # The widths, and what MVAR changes: the ends of the axis are the two regions of each list.
    regions = builder.buildVarRegionList([axes for _, axes in ends], ['wght'])
    store = lambda rows: builder.buildVarStore(regions, [builder.buildVarData([0, 1], rows, optimize=False)])
    width = lambda k, n: drawn[k][n][0] - drawn[1][n][0]
    fb.font['HVAR'] = newTable('HVAR')
    table = fb.font['HVAR'].table = otTables.HVAR()
    table.Version, table.LsbMap, table.RsbMap = 0x00010000, None, None
    table.VarStore = store([[width(0, n), width(2, n)] for n in names])
    table.AdvWidthMap = builder.buildVarIdxMap(list(range(len(names))), names)
    change = lambda key, sign=1: [sign * (MASTERS[k][key] - normal[key]) for k in (0, 2)]
    rows = {'hasc': change('up'), 'hdsc': change('down', -1), 'xhgt': change('x')}
    fb.font['MVAR'] = newTable('MVAR')
    table = fb.font['MVAR'].table = otTables.MVAR()
    table.Version, table.Reserved, table.ValueRecordSize = 0x00010000, 0, 8
    table.VarStore = store(list(rows.values()))
    table.ValueRecord = []
    for i, tag in enumerate(rows):
        record = otTables.MetricsValueRecord()
        record.ValueTag, record.VarIdx = tag, i
        table.ValueRecord.append(record)
    table.ValueRecordCount = len(rows)
    addOpenTypeFeaturesFromString(fb.font, f'''
        languagesystem DFLT dflt;
        languagesystem latn dflt;
        feature kern {{
            pos A V (wght={LEAST}:-60 wght={NORMAL}:-90 wght={MOST}:-150);
            pos V A (wght={LEAST}:-60 wght={NORMAL}:-90 wght={MOST}:-150);
            pos T o (wght={LEAST}:-50 wght={NORMAL}:-80 wght={MOST}:-40);
            pos r space (wght={LEAST}:-10 wght={NORMAL}:-20 wght={MOST}:-45);
        }} kern;
    ''')
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(path)


main(sys.argv[1] if len(sys.argv) > 1 else 'pkg/scene/testdata/weights.ttf')
