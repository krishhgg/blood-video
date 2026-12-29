# Builds the fonts for the measurement of combining marks.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/marks_font.py      (from the repository root)
#
# All of them have boxes for glyphs: 'a', 'b', 'x' (which no mark goes on), U+0192 (which the font calls a
# ligature) and seven marks, with the same places for marks. Some marks are wide, so that it shows that
# they take no room. The fonts differ in what GDEF says, in the flags of their lookups and in what else
# they have.
import struct
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables._k_e_r_n import KernTable_format_0
from fontTools.ttLib.tables.DefaultTable import DefaultTable

HERE = 'pkg/font/testdata/'
LETTERS = {'space': (0x20, 250), 'a': (0x61, 500), 'b': (0x62, 640), 'x': (0x78, 450), 'fi': (0x192, 640)}
ABOVE = {'acute': (0x301, 120), 'macron': (0x304, 0), 'dieresis': (0x308, 260), 'comma': (0x315, 70)}
BELOW = {'dot': (0x323, 90), 'cedilla': (0x327, 0)}
MARKS = {**ABOVE, **BELOW, 'tilde': (0x334, 0)}
WHOLE = {'adieresis': (0xE4, 505), 'adot': (0x1EA1, 515), 'amacron': (0x101, 510), 'aacute': (0xE1, 525), 'both': (0x1DF, 507)}
ALL = {**LETTERS, **MARKS, **WHOLE}


def build(name, glyphs, features, drop=(), pairs=None, axis=False):
    order = ['.notdef', *glyphs]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap({ALL[g][0]: g for g in glyphs})
    pen = TTGlyphPen(None)
    for k, p in enumerate([(40, 0), (40, 500), (300, 500), (300, 0)]):
        (pen.moveTo if k == 0 else pen.lineTo)(p)
    pen.closePath()
    box = pen.glyph()
    empty = TTGlyphPen(None).glyph()
    fb.setupGlyf({g: empty if g == 'space' else box for g in order})
    fb.setupHorizontalMetrics({g: (ALL[g][1] if g in ALL else 500, 0 if g == 'space' else 40) for g in order})
    fb.setupHorizontalHeader(ascent=900, descent=-300)
    fb.setupNameTable({'familyName': 'Marks Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=900, sTypoDescender=-300, usWinAscent=900, usWinDescent=300)
    fb.setupPost(keepGlyphNames=False)
    if axis:
        fb.setupFvar([('wght', 144, 400, 912, 'Weight')], [])
        # The widths do not change.
        store = struct.pack('>HIHIHHhhh', 1, 12, 1, 22, 1, 1, 0, 16384, 16384) + struct.pack('>4H', len(order), 0, 1, 0)
        fb.font['HVAR'] = DefaultTable('HVAR')
        fb.font['HVAR'].data = struct.pack('>HHIIII', 1, 0, 20, 0, 0, 0) + store + bytes(len(order))
    addOpenTypeFeaturesFromString(fb.font, features)
    for tag in drop:
        del fb.font[tag]
    if pairs:
        table = KernTable_format_0(False)
        table.version, table.coverage, table.tupleIndex, table.kernTable = 0, 1, None, pairs
        fb.font['kern'] = newTable('kern')
        fb.font['kern'].version, fb.font['kern'].kernTables = 0, [table]
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(f'{HERE}marks_{name}.ttf')


names = lambda x: '[' + ' '.join(x) + ']'
gdef = lambda bases, marks: f'table GDEF {{ GlyphClassDef {names(bases)},[fi],{names(marks)},; }} GDEF;\n'
BASES = ['space', 'a', 'b', 'x']
KINDS = gdef(BASES, MARKS)
# Where marks go. `v` turns the numbers of an anchor into its text.
fixed = lambda x, y: f'<anchor {x} {y}>'


def places(flags='', stack_flags='', v=fixed, ligature=True, own=None):
    own = own or v
    out = ''.join(f'markClass {m} {own(-100 - 5 * i, 560 + 3 * i)} @TOP;\n' for i, m in enumerate(ABOVE))
    out += ''.join(f'markClass {m} {own(-90 - 5 * i, -20 - 3 * i)} @LOW;\n' for i, m in enumerate(BELOW))
    on = f'pos base a {v(200, 540)} mark @TOP {v(190, -30)} mark @LOW; pos base b {v(217, 549)} mark @TOP {v(203, -32)} mark @LOW;'
    out += f'feature mark {{ lookup L1 {{ {flags} {on} }} L1; '
    if ligature:
        out += f'lookup L2 {{ pos ligature fi {v(100, 700)} mark @TOP {v(90, -30)} mark @LOW ligComponent {v(450, 730)} mark @TOP; }} L2; '
    out += '} mark;\n'
    stack = ''.join(f'pos mark {m} {v(-95 - 4 * i, 700 + 5 * i)} mark @TOP;' for i, m in enumerate(ABOVE) if m != 'comma')
    return out + f'feature mkmk {{ lookup S1 {{ {stack_flags} {stack} }} S1; lookup S2 {{ pos mark dot {v(-85, -200)} mark @LOW; }} S2; }} mkmk;\n'


pairs = lambda flags='': f'feature kern {{ lookup K {{ {flags} pos a b -50; pos b a 31; pos a a -20; pos b macron 40; }} K; }} kern;\n'
STACK = 'lookupflag UseMarkFilteringSet [macron comma acute];'
glyphs = [*LETTERS, *MARKS]

build('plain', glyphs, KINDS + places() + pairs())
build('skip', glyphs, KINDS + places('lookupflag IgnoreBaseGlyphs;', STACK) + pairs('lookupflag IgnoreMarks;'))
build('set', glyphs, KINDS + places('lookupflag UseMarkFilteringSet [acute dot];') + pairs('lookupflag UseMarkFilteringSet [macron dot];'))
build('class', glyphs, KINDS + places() + pairs(f'lookupflag MarkAttachmentType {names(ABOVE)};'))
# The font says nothing about its glyphs, or calls 'x' a mark and two marks letters.
build('silent', glyphs, places(ligature=False) + pairs('lookupflag IgnoreBaseGlyphs;'), drop=['GDEF'])
build('mixed', glyphs, gdef(['space', 'a', 'b', 'comma', 'cedilla'], ['x', 'acute', 'macron', 'dieresis', 'dot', 'tilde']) + places() + pairs())
# The font says nothing about its glyphs, has a rule for marks on marks that names a letter, and pairs that pass
# over marks of other classes.
build('odd', glyphs, places(ligature=False) + 'feature mkmk { lookup S3 { pos mark a <anchor 20 90> mark @TOP <anchor 30 80> mark @LOW; } S3; } mkmk;\n' + pairs(f'lookupflag MarkAttachmentType {names(ABOVE)};'), drop=['GDEF'])
# No rules for marks, the old table for pairs, and anchors that are left out.
build('none', glyphs, KINDS + pairs())
build('old', glyphs, KINDS + places(), pairs={('a', 'b'): -51, ('b', 'a'): 31, ('a', 'a'): -20, ('b', 'macron'): 40, ('macron', 'a'): 17, ('dot', 'a'): 21})
build('empty', glyphs, KINDS + places().split('feature mark')[0] + '''feature mark { lookup L {
  pos base a <anchor 300 500> mark @TOP <anchor NULL> mark @LOW; pos base b <anchor NULL> mark @TOP <anchor 111 -22> mark @LOW; subtable;
  pos base [a b] <anchor 222 444> mark @TOP <anchor 99 -33> mark @LOW; } L; } mark;
feature mkmk { lookup M { pos mark acute <anchor NULL> mark @TOP <anchor 10 -111> mark @LOW; subtable; pos mark acute <anchor 60 461> mark @TOP <anchor 20 -121> mark @LOW; } M; } mkmk;
''')
# Anchors that change with the weight, by numbers that do not divide, and those of the marks by others.
moving = lambda a, b, c, d: lambda x, y: f'<anchor (wght=144:{x + a} wght=400:{x} wght=912:{x + b}) (wght=144:{y + c} wght=400:{y} wght=912:{y + d})>'
build('weight', glyphs, KINDS + places(v=moving(-13, 37, 7, 25), own=moving(5, -11, -17, 3)), axis=True)
# Fonts that have letters with marks as one glyph, but not always the letters in between.
basic = ['space', 'a', 'b', 'acute', 'macron', 'dieresis', 'dot']
for name, whole, without in [('all', [*WHOLE], []), ('some', ['adot', 'both'], []), ('few', ['adieresis', 'both'], ['dieresis'])]:
    build(name, [g for g in basic if g not in without] + whole, 'feature dist { pos b 0; } dist;')
