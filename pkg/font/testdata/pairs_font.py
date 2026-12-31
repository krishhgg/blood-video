# Builds the fonts for the measurement of kerning, replaced glyphs and line heights that change with
# the weight.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/pairs_font.py      (from the repository root)
#
# The axis runs from 144 over 400 to 912, so each weight is an exact coordinate.
#
# pairs.ttf and pairs_fine.ttf have the same pair rules for 'A' and another letter, with 16 and with
# 1000 units to an em.
# pairs_full.ttf and pairs_ranges.ttf are pairs.ttf with something in all five parts of GDEF, in the first and
# in the second format of each, and with a second list of changes that is not there.
# The swap_*.ttf replace 'A' and 'B' by wider glyphs under different conditions. The lines_*.ttf
# take the height of their lines from different tables, and change all of them with MVAR.
import struct
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable

HERE = 'pkg/font/testdata/'
F = lambda x: round(x * 16384)
u16 = lambda *v: struct.pack(f'>{len(v)}H', *[x & 0xFFFF for x in v])
u32 = lambda v: struct.pack('>I', v)


def build(path, letters, widths, units, tables, line=None):
    """A font whose glyphs are boxes. Glyph 1 is the first letter."""
    names = ['.notdef', *letters]
    fb = FontBuilder(units, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(c): c for c in letters})
    glyphs = {}
    for i, n in enumerate(names):
        pen = TTGlyphPen(None)
        for k, p in enumerate([(2, 0), (2, 8), (6, 8), (6, 0)]):
            (pen.moveTo if k == 0 else pen.lineTo)((p[0] * units // 16, p[1] * units // 16))
        pen.closePath()
        glyphs[n] = pen.glyph()
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (widths.get(n, 8) * units // 16, 2 * units // 16) for n in names})
    hhea, typo, win, flag = line or [(14 * units // 16, -2 * units // 16, 0)] * 2 + [(14 * units // 16, 2 * units // 16), 0]
    fb.setupHorizontalHeader(ascent=hhea[0], descent=hhea[1], lineGap=hhea[2])
    fb.setupNameTable({'familyName': 'Pairs Test', 'styleName': 'Regular'})
    fb.setupOS2(version=4, fsSelection=64 | flag, sTypoAscender=typo[0], sTypoDescender=typo[1], sTypoLineGap=typo[2], usWinAscent=win[0], usWinDescent=win[1])
    fb.setupPost(keepGlyphNames=False)
    fb.setupFvar([('wght', 144, 400, 912, 'Weight')], [])
    # The outlines and widths do not change.
    store = struct.pack('>HIHIHHhhh', 1, 12, 1, 22, 1, 1, 0, 16384, 16384) + u16(len(names), 0, 1, 0) + bytes(len(names))
    tables = {'HVAR': struct.pack('>HHIIII', 1, 0, 20, 0, 0, 0) + store, **tables}
    for tag, data in tables.items():
        fb.font[tag] = DefaultTable(tag)
        fb.font[tag].data = data
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(path)


def layout(features, lookups, required=0xFFFF, variations=None):
    """GSUB or GPOS for script DFLT. features: tag and lookup numbers."""
    language = u16(0, required, len(features), *range(len(features)))
    scripts = u16(1) + b'DFLT' + u16(8) + u16(4, 0) + language
    at = 2 + 6 * len(features)
    head, body = u16(len(features)), b''
    for tag, numbers in features:
        head += tag.encode() + u16(at + len(body))
        body += u16(0, len(numbers), *numbers)
    listing = head + body
    at = 2 + 2 * len(lookups)
    head, body = u16(len(lookups)), b''
    for x in lookups:
        head += u16(at + len(body))
        body += x
    size = 10 if variations is None else 14
    out = u16(1, 0 if variations is None else 1, size, size + len(scripts), size + len(scripts) + len(listing))
    end = size + len(scripts) + len(listing) + len(head + body)
    end += -end % 4
    if variations is not None:
        out += u32(end)
    out += scripts + listing + head + body
    return out + bytes(end - len(out)) + (variations or b'')


# Kerning. Regions of the store: start, peak and end on the axis.
REGIONS = [(0, 1, 1), (-1, -1, 0), (0.1, 0.45, 0.9), (0, 0, 0), (-0.5, 0.5, 1), (0.6, 0.4, 1)]
UP, DOWN, HUMP, ALWAYS, ACROSS, INVERTED = range(6)
ROWS = [
    {UP: 1, DOWN: -1},
    {UP: 3, DOWN: 5},
    {UP: 1, HUMP: 1, DOWN: 1},
    {UP: -2, DOWN: -3},
    {ALWAYS: 3},
    {ACROSS: 3},
    {INVERTED: 3},
    {UP: 100, DOWN: 90},
]
# Second letter: for each of the values the number in the table and its device table, if any. The
# values are x, y and advance of the first glyph, then x and advance of the second.
NONE = (0, None)
PAIRS = {
    'B': (NONE, NONE, (0, (0, 0)), NONE, NONE),
    'C': (NONE, NONE, (3, (0, 1)), NONE, NONE),
    'D': (NONE, NONE, (-2, (0, 2)), NONE, NONE),
    'E': ((0, (0, 1)), (0, (0, 3)), NONE, NONE, NONE),
    'F': (NONE, NONE, NONE, (1, (0, 1)), (0, (0, 3))),
    'G': (NONE, NONE, (1, (0xFFFF, 0xFFFF)), NONE, NONE),
    'H': (NONE, NONE, (1, (0, 50)), NONE, NONE),
    'I': (NONE, NONE, (1, (7, 0)), NONE, NONE),
    'J': (NONE, NONE, (1, (0, 4)), NONE, NONE),
    'K': (NONE, NONE, (1, (0, 5)), NONE, NONE),
    'L': (NONE, NONE, (1, (0, 6)), NONE, NONE),
    'M': (NONE, NONE, (1, 'hinting'), NONE, NONE),
    'N': (NONE, NONE, (1, 'outside'), NONE, NONE),
    'O': (NONE, NONE, (0, (0, 7)), NONE, NONE),
    'P': (NONE, NONE, (-9, (0, 3)), NONE, NONE),
}


def definitions(ranges):
    """The parts of GDEF in the order of its header, and where each starts."""
    cover = lambda first, last: u16(2, 1, first, last, 0) if ranges else u16(1, last - first + 1, *range(first, last + 1))
    classes = lambda first, kinds: u16(2, len(kinds)) + b''.join(u16(first + i, first + i, k) for i, k in enumerate(kinds)) if ranges else u16(1, first, len(kinds), *kinds)
    points = [u16(2, 1, 2), u16(1, 3)]
    attach = u16(8, 2, 8 + len(cover(1, 2)), 8 + len(cover(1, 2)) + len(points[0])) + cover(1, 2) + b''.join(points)
    carets = [u16(1, 3), u16(2, 1), u16(3, 4, 6) + u16(0, 1, 0x8000)]
    ligature = u16(3, 8, 12, 16) + b''.join(carets)
    caret = u16(6, 1, 6 + len(cover(16, 16))) + cover(16, 16) + ligature
    sets = u16(1, 2) + u32(12) + u32(12 + len(cover(0, 0))) + cover(0, 0) + cover(0, 1)
    out, at = [], 18
    for part in [classes(0, [3] + [1] * 14 + [2, 2]), attach, caret, classes(0, [1]), sets]:
        out.append((at, part))
        at += len(part)
    return out


def pairs(units, parts=()):
    grow = 1 if units == 16 else 7
    letters = ['A', *PAIRS]
    row = 2 + 2 * 10
    head = u16(1, 12, 0x77, 0x55, 1, 18)            # coverage at 12, one set at 18
    cover = u16(1, 1, 1)
    records, devices = b'', b''
    base = 2 + row * len(PAIRS)
    for i, values in enumerate(PAIRS.values()):
        record = u16(2 + i)
        offsets = []
        for value, device in values:
            offsets.append(0)
            if device is None:
                continue
            offsets[-1] = base + len(devices)
            if device == 'hinting':
                devices += u16(8, 200, 1, 0x5555) + u16(0x5555) * 30
            elif device == 'outside':
                offsets[-1] = 0xFFF0
            else:
                devices += u16(*device, 0x8000)
        numbers = [v * grow for v, _ in values]
        # Offsets count from the start of the set.
        record += u16(*numbers[:3], *offsets[:3], *numbers[3:], *offsets[3:])
        records += record
    rule = head + cover + u16(len(PAIRS)) + records + devices
    lookup = u16(2, 0, 1, 8) + rule
    regions = u16(1, len(REGIONS)) + b''.join(struct.pack('>hhh', *map(F, r)) for r in REGIONS)
    data = u16(len(ROWS), len(REGIONS), len(REGIONS), *range(len(REGIONS)))
    data += b''.join(u16(*[r.get(k, 0) * grow for k in range(len(REGIONS))]) for r in ROWS)
    if parts:
        store = u16(1) + u32(16) + u16(2) + u32(16 + len(regions)) + u32(0) + regions + data
    else:
        store = u16(1) + u32(12) + u16(1) + u32(12 + len(regions)) + regions + data
    body = b''.join(part for _, part in parts)
    gdef = u16(1, 3, *([at for at, _ in parts] or [0] * 5)) + u32(18 + len(body)) + body + store
    return letters, {'GPOS': layout([('kern', [0])], [lookup]), 'GDEF': gdef}


for name, units in [('pairs', 16), ('pairs_fine', 1000)]:
    letters, tables = pairs(units)
    build(f'{HERE}{name}.ttf', letters, {}, units, tables)
for name, ranges in [('pairs_full', False), ('pairs_ranges', True)]:
    letters, tables = pairs(16, definitions(ranges))
    build(f'{HERE}{name}.ttf', letters, {}, 16, tables)

# Replaced glyphs. 'A' and 'B' are 8 units wide, and P, Q and R 10, 12 and 14.
LETTERS = 'ABPQR'
single = lambda a, b: u16(1, 0, 1, 8) + u16(1, 6, LETTERS.index(b) - LETTERS.index(a)) + u16(1, 1, 1 + LETTERS.index(a))
LOOKUPS = [single('A', 'P'), single('A', 'Q'), single('A', 'R'), single('B', 'P'), single('B', 'Q')]


def conditions(*items):
    head, body = u16(len(items)), b''
    for axis, low, high, *kind in items:
        head += u32(2 + 4 * len(items) + len(body))
        body += u16(kind[0] if kind else 1, axis) + struct.pack('>hh', low if isinstance(low, int) else F(low), high if isinstance(high, int) else F(high))
    return head + body


def variations(*records, version=1):
    """Each record: its conditions or None, and the features with their new lookups."""
    head, body = u16(version, 0) + u32(len(records)), b''
    at = 8 + 8 * len(records)
    for when, features, *kind in records:
        first = 0
        if when is not None:
            first = at + len(body)
            body += when
        second = at + len(body)
        table, tail = u16(kind[0] if kind else 1, 0, len(features)), b''
        for index, numbers in features:
            table += u16(index) + u32(6 + 6 * len(features) + len(tail))
            tail += u16(0, len(numbers), *numbers)
        body += table + tail
        head += u32(first) + u32(second)
    return head + body


RVRN = [('rvrn', []), ('ccmp', [3])]
when = conditions
SWAPS = {
    'range': (RVRN, 0xFFFF, variations((when((0, 0.25, 0.5)), [(0, [0])]))),
    'first': (RVRN, 0xFFFF, variations((when((0, 0.25, 0.5)), [(0, [0])]), (when((0, 0.375, 1.0)), [(0, [1])]))),
    'both': (RVRN, 0xFFFF, variations((when((0, 0.25, 1.0), (0, -1.0, 0.5)), [(0, [0])]))),
    'own': (RVRN, 0xFFFF, variations((when((0, 0, 0)), [(0, [0])]), (when((0, -1.0, 0)), [(0, [1])]))),
    'inverted': (RVRN, 0xFFFF, variations((when((0, 0.5, 0.25)), [(0, [0])]))),
    'empty': (RVRN, 0xFFFF, variations((when(), [(0, [0])]))),
    'null': (RVRN, 0xFFFF, variations((None, [(0, [0])]))),
    'format': (RVRN, 0xFFFF, variations((when((0, -1.0, 1.0, 2)), [(0, [0])]), (when((0, 0.5, 1.0)), [(0, [1])]))),
    'axis': (RVRN, 0xFFFF, variations((when((1, 0.5, 1.0)), [(0, [0])]), (when((1, -1.0, 1.0)), [(0, [1])]))),
    'other': (RVRN, 0xFFFF, variations((when((0, 0.5, 1.0)), [(1, [4])]))),
    'removed': (RVRN, 0xFFFF, variations((when((0, 0.5, 1.0)), [(1, [])]))),
    'required': (RVRN, 0, variations((when((0, 0.5, 1.0)), [(0, [0])]))),
    'version': (RVRN, 0xFFFF, variations((when((0, 0.5, 1.0)), [(0, [0])]), version=2)),
    'table': (RVRN, 0xFFFF, variations((when((0, 0.5, 1.0)), [(0, [0])], 2))),
}
for name, (features, required, table) in SWAPS.items():
    build(f'{HERE}swap_{name}.ttf', LETTERS, {'P': 10, 'Q': 12, 'R': 14}, 16, {'GSUB': layout(features, LOOKUPS, required, table)})

# Line heights. MVAR moves each value by another distance, up to the boldest and up to the lightest.
CHANGES = {'hasc': (101, 7), 'hcla': (211, 13), 'hcld': (97, 17), 'hdsc': (-53, -19), 'hlgp': (37, 23)}
regions = u16(1, 2) + struct.pack('>6h', 0, F(1), F(1), F(-1), F(-1), 0)
data = u16(len(CHANGES), 2, 2, 0, 1) + b''.join(u16(*v) for v in CHANGES.values())
rows = b''.join(tag.encode() + u16(0, i) for i, tag in enumerate(CHANGES))
mvar = u16(1, 0, 0, 8, len(CHANGES), 12 + len(rows)) + rows + u16(1) + u32(12) + u16(1) + u32(12 + len(regions)) + regions + data
# The same with a second list of changes that is not there, which the gap uses.
missing = u16(1, 0, 0, 8, len(CHANGES), 12 + len(rows)) + rows[:-4] + u16(1, 0) + u16(1) + u32(16) + u16(2) + u32(16 + len(regions)) + u32(0) + regions + data
HHEA, TYPO, WIN, NONE = (900, -250, 60), (800, -300, 90), (950, 350), (0, 0, 0)
for name, line in {'hhea': (HHEA, TYPO, WIN, 0), 'flag': (HHEA, TYPO, WIN, 128), 'typo': (NONE, TYPO, WIN, 0), 'win': (NONE, NONE, WIN, 0)}.items():
    build(f'{HERE}lines_{name}.ttf', 'A', {}, 1000, {'MVAR': mvar}, line)
build(f'{HERE}lines_missing.ttf', 'A', {}, 1000, {'MVAR': missing}, (HHEA, TYPO, WIN, 0))
