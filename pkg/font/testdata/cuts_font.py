# Builds the fonts for the measurement of characters that cut a text in two.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/cuts_font.py      (from the repository root)
#
# Every glyph is empty and 1000 units wide. Between any two glyphs there is kerning, another amount for each
# script. So the place of a character tells by which rules the one before it was set, and there is no kerning
# where Chromium cuts the text. The fonts differ in the scripts that they have rules for. cuts_brackets.ttf is for
# the measurement of brackets.
#
# The accents_*.ttf are the same for marks after characters without a script. The font calls the marks
# letters, so that they keep their width. Each script has a power of 3, so that a sum of two tells both.
#
# ranges.ttf has pair rules whose lists of ranges overlap, which only a damaged font has. Each letter from 'A' to
# 'f' has lists of its own, and the kerning before 'z' tells which of the ranges was taken.
import struct
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable

KERNING = {'DFLT': 10, 'latn': 20, 'cyrl': 40, 'grek': 80, 'mong': 160, 'copt': 320, 'lisu': 640}
ACCENTS = {'DFLT': 1, 'latn': 3, 'cyrl': 9, 'grek': 27, 'copt': 81, 'cher': 243, 'armn': 729}
OTHERS = ['aghb', 'dupl', 'goth', 'hebr', 'osge', 'perm', 'sunu', 'syrc', 'tale', 'tfng', 'todr']
CHARACTERS = [ord(c) for c in ' 01(),a\u0430\u03b1\u20bd\u20ac\u2013\u00b7\u202f\u02cd\u0375\xa0']
BRACKETS = [ord(c) for c in 'a\u0430\u03b1,()[]{}\u2045\u2046\u207d\u207e\u208d\u208e']


MARKED = [ord(c) for c in ' 1(),a\u0430\u03b1\u20ac\u00b7\u202f\u0300\u0301\u0302\u0304\u0308\u030b\u0327[]']


def build(name, scripts, characters=CHARACTERS, kerning=KERNING, width=1000, kinds=False, pairs=None):
    glyphs = [f'g{i}' for i in range(len(characters))]
    order = ['.notdef', *glyphs]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(dict(zip(characters, glyphs)))
    fb.setupGlyf({g: TTGlyphPen(None).glyph() for g in order})
    fb.setupHorizontalMetrics({g: (width, 0) for g in order})
    fb.setupHorizontalHeader(ascent=900, descent=-300)
    fb.setupNameTable({'familyName': 'Cuts Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=900, usWinAscent=900, usWinDescent=300)
    fb.setupPost(keepGlyphNames=False)
    every = f"[{' '.join(glyphs)}]"
    features = ''.join(f'languagesystem {s} dflt;\n' for s in scripts)
    features += ''.join(f'lookup K_{s} {{ pos {every} {every} -{kerning[s]}; }} K_{s};\n' for s in scripts)
    features += 'feature kern {\n' + ''.join(f'script {s}; language dflt; lookup K_{s};\n' for s in scripts) + '} kern;\n'
    if kinds:
        features = f'table GDEF {{ GlyphClassDef {every},,,; }} GDEF;\n' + features
    if pairs:
        fb.font['GPOS'] = DefaultTable('GPOS')
        fb.font['GPOS'].data = pairs
    else:
        addOpenTypeFeaturesFromString(fb.font, features)
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(f'pkg/font/testdata/{name}.ttf')


build('cuts_usual', ['DFLT', 'latn', 'cyrl', 'grek'])
build('cuts_latin', ['latn', 'cyrl', 'grek'])
build('cuts_mong', ['DFLT', 'latn', 'cyrl', 'grek', 'mong'])
build('cuts_copt', ['DFLT', 'latn', 'cyrl', 'grek', 'copt'])
build('cuts_lisu', ['DFLT', 'latn', 'cyrl', 'grek', 'lisu'])
USUAL = ['DFLT', 'latn', 'cyrl', 'grek']
AMOUNTS = {**ACCENTS, **{s: 1000 + 7 * i for i, s in enumerate(OTHERS)}}
for name, scripts in [('usual', USUAL), ('latin', USUAL[1:]), ('cher', [*USUAL, 'cher']), ('armn', [*USUAL, 'armn']), ('copt', [*USUAL, 'copt']), ('all', [*AMOUNTS])]:
    build(f'accents_{name}', scripts, MARKED, AMOUNTS, 3000, True)

u16 = lambda *v: struct.pack(f'>{len(v)}H', *[x & 0xFFFF for x in v])


def overlapping(count, off, glyph):
    """Ranges with this glyph. The one that a search asks first can lie before the glyph or behind it."""
    ranges = [(glyph, glyph)] * count
    if off:
        ranges[(count - 1) // 2] = (0, 0) if off < 0 else (glyph + 1, glyph + 1)
    return ranges


def pair_rules():
    last = 33
    tables = []
    lists = [(n, 0) for n in range(1, 9)] + [(n, off) for n in range(5, 9) for off in (-1, 1)]
    for i, (count, off) in enumerate(lists):
        # By the class of the second glyph. Range k has class k + 1.
        ranges = u16(2, count) + b''.join(u16(a, b, k + 1) for k, (a, b) in enumerate(overlapping(count, off, last)))
        values = u16(-500, *[-10 * (k + 1) for k in range(count)])
        at = 16 + len(values)
        tables.append(u16(2, at, 4, 0, at + 6, at + 12, 1, count + 1) + values + u16(1, 1, i + 1) + u16(1, 0, 0) + ranges)
    for i, (count, off) in enumerate(lists):
        # By the place of the first glyph in the coverage table. Range k has place k.
        ranges = u16(2, count) + b''.join(u16(a, b, k) for k, (a, b) in enumerate(overlapping(count, off, i + 17)))
        at = 10 + 2 * count
        sets = b''.join(u16(1, last, -10 * (k + 1)) for k in range(count))
        tables.append(u16(1, at + len(sets), 4, 0, count, *[at + 6 * k for k in range(count)]) + sets + ranges)
    lookup, body = u16(2, 0, len(tables)), b''
    for table in tables:
        lookup += u16(6 + 2 * len(tables) + len(body))
        body += table
    script = u16(1) + b'DFLT' + u16(8) + u16(4, 0) + u16(0, 0xFFFF, 1, 0)
    features = u16(1) + b'kern' + u16(8) + u16(0, 1, 0)
    return u16(1, 0, 10, 10 + len(script), 10 + len(script) + len(features)) + script + features + u16(1, 4) + lookup + body


LETTERS = [ord(c) for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefz']
build('ranges', [], LETTERS, pairs=pair_rules())
build('cuts_brackets', ['DFLT', 'latn', 'cyrl', 'grek'], BRACKETS)
