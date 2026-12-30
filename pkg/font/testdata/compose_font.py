# Builds the fonts for the measurement of `ccmp`, the rules that a font uses to take letters and marks apart and
# to put them together.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/compose_font.py      (from the repository root)
#
# All glyphs are boxes, and each has another width, so that the glyph and its place both tell what happened. The
# order_*.ttf have the same two or three rules in lookups with other numbers. The others have rules in context, marks
# on changed letters, and letters joined with their marks.
import struct
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables.DefaultTable import DefaultTable

HERE = 'pkg/font/testdata/compose_'
LETTERS = 'abcdefghijklmnopqrstuvwxyzA'
MARKS = {'acute': 0x301, 'macron': 0x304, 'tilde': 0x303, 'dieresis': 0x308, 'dot': 0x323}
# Glyphs without a character.
OWN = ['dotless', 'acute_flat', 'macron_flat', 'gtilde', 'join', 'triple', *[f'n{i}' for i in range(8)]]
ORDER = ['.notdef', 'space', *LETTERS, *MARKS, *OWN]


def build(name, features, axis=False, ORDER=ORDER, more={}):
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(ORDER)
    fb.setupCharacterMap({0x20: 'space', **{ord(c): c for c in LETTERS}, **{c: n for n, c in MARKS.items()}, **more})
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
    if axis:
        fb.setupFvar([('wght', 144, 400, 912, 'Weight')], [])
        # Each glyph gets wider by its own number.
        store = struct.pack('>HIHIHHhhh', 1, 12, 1, 22, 1, 1, 0, 16384, 16384)
        store += struct.pack('>4H', len(ORDER), 1, 1, 0) + struct.pack(f'>{len(ORDER)}h', *[3 * i - 40 for i in range(len(ORDER))])
        fb.font['HVAR'] = DefaultTable('HVAR')
        fb.font['HVAR'].data = struct.pack('>HHIIII', 1, 0, 20, 0, 0, 0) + store
    if isinstance(features, bytes):
        fb.font['GSUB'] = DefaultTable('GSUB')
        fb.font['GSUB'].data = features
    else:
        addOpenTypeFeaturesFromString(fb.font, features)
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(f'{HERE}{name}.ttf')


use = lambda tag, *names: f'feature {tag} {{ ' + ' '.join(f'lookup {n};' for n in names) + f' }} {tag};\n'
one = lambda name, *rules: f'lookup {name} {{ ' + ' '.join(f'sub {r};' for r in rules) + f' }} {name};\n'

# Who comes first? `ccmp` makes 'a' an 'n0'. The other feature makes 'n0' an 'n1', and 'a' an 'n2'. It also joins
# 'n0' with 'b', and 'c' with 'd' before `ccmp` makes 'd' an 'n3'.
for tag in ['locl', 'rlig', 'liga', 'clig', 'calt', 'rclt']:
    mine = one('M', 'a by n0', 'd by n3')
    single, joined = one('S', 'n0 by n1', 'a by n2'), one('J', 'n1 b by n4', 'n2 b by n5', 'n0 b by n6', 'c d by join', 'c n3 by triple')
    build(f'order_{tag}_low', mine + single + joined + use('ccmp', 'M') + use(tag, 'S', 'J'))
    build(f'order_{tag}_high', single + joined + mine + use('ccmp', 'M') + use(tag, 'S', 'J'))
# The same with a lookup of `ccmp` on each side.
build('order_both', one('M', 'a by n0') + one('S', 'n0 by n1', 'n2 by n5') + one('N', 'n1 by n2', 'n0 by n3') + use('ccmp', 'M', 'N') + use('liga', 'S'))
# One lookup in two features.
build('order_shared', one('M', 'a by n0', 'n0 by n1', 'n1 by n2') + use('ccmp', 'M') + use('liga', 'M'))

ONES = one('X', 'x by n0', 'y by n1', 'z by n2') + one('J', 'a b by join', 'x y by triple')
rule = lambda name, *rules: f'lookup {name} {{ ' + ' '.join(rules) + f' }} {name};\n'
CONTEXTS = {
    # Is the glyph behind seen as it was, or as it is after its own change?
    'behind': rule('C', "sub x x' lookup X;", "sub n0 y' lookup X;"),
    'ahead': rule('C', "sub x' lookup X x;", "sub x' lookup X y;", "sub y' lookup X x;"),
    # Two glyphs in the middle, and a change of the first or the second one. Where does the lookup go on?
    'first': rule('C', "sub x' lookup X x';", "sub x' y' lookup X;"),
    'second': rule('C', "sub x' x' lookup X;", "sub y' lookup X x';"),
    # Rules that match and change nothing.
    'keeps': rule('C', "ignore sub a x', x' b;", "sub x' lookup X;"),
    'misses': rule('C', "sub a' lookup X b;", "sub a' lookup J b' c;", "sub x' lookup X;") + '',
    # A called rule that joins two glyphs, and one that needs more glyphs than there are in the middle.
    'joins': rule('C', "sub a' lookup J b';", "sub x' lookup X;"),
    'reaches': rule('C', "sub a' lookup J b;", "sub x' lookup X y;"),
    'long': rule('C', "sub a b a b x' lookup X;", "sub y' lookup X a b a;"),
}
for name, rules in CONTEXTS.items():
    build(f'context_{name}', ONES + rules + use('ccmp', 'C'))

# Marks on changed letters.
at = lambda x, y: f'<anchor {x} {y}>'
TOP = {'acute': (-100, 560), 'macron': (-105, 563), 'tilde': (-110, 566), 'dieresis': (-115, 569), 'acute_flat': (-120, 480), 'macron_flat': (-125, 483)}
BASES = {'a': (200, 540), 'g': (213, 547), 'i': (120, 730), 'dotless': (117, 533), 'A': (307, 711), 'gtilde': (219, 803)}
def places(kinds, moving=False, TOP=TOP):
    v = (lambda x, y, k: f'<anchor (wght=144:{x - 13 - k} wght=400:{x} wght=912:{x + 37 + k}) (wght=144:{y + 7} wght=400:{y} wght=912:{y + 25 - k})>') if moving else (lambda x, y, k: at(x, y))
    out = ''.join(f'markClass {m} {v(*p, i)} @TOP;\n' for i, (m, p) in enumerate(TOP.items())) + f'markClass dot {at(-90, -20)} @LOW;\n'
    on = {**BASES}
    ligature = ''
    if kinds == 'ligature':
        del on['gtilde']
        ligature = f'lookup L {{ pos ligature gtilde {at(101, 807)} mark @TOP {at(91, -41)} mark @LOW ligComponent {at(333, 859)} mark @TOP {at(323, -47)} mark @LOW; }} L; '
    out += 'feature mark { lookup B { ' + ''.join(f'pos base {g} {v(*p, i)} mark @TOP {at(p[0] - 10, -30 - i)} mark @LOW;' for i, (g, p) in enumerate(on.items())) + f' }} B; {ligature}}} mark;\n'
    out += 'feature mkmk { ' + ''.join(f'pos mark {m} {v(p[0] + 5, p[1] + 141 + i, i)} mark @TOP;' for i, (m, p) in enumerate(TOP.items())) + ' } mkmk;\n'
    bases = [*LETTERS, 'space', 'dotless'] + (['gtilde'] if kinds == 'base' else [])
    marks = [*TOP, 'dot'] + (['gtilde'] if kinds == 'mark' else [])
    return f'table GDEF {{ GlyphClassDef [{" ".join(bases)}],{"[gtilde]" if kinds == "ligature" else ""},[{" ".join(marks)}],; }} GDEF;\n' + out
ABOVE = '[acute macron tilde dieresis]'
FILTER = f'lookupflag UseMarkFilteringSet {ABOVE};'
# Real fonts give a lookup the flags of the one that calls it.
swaps = f'lookup I {{ {FILTER} sub i by dotless; }} I;\n' + one('F', 'acute by acute_flat', 'macron by macron_flat') + one('G', 'g tilde by gtilde')
rules = swaps + f"lookup DOT {{ {FILTER} sub i' lookup I {ABOVE}; }} DOT;\n" + rule('CAP', "sub A [acute macron]' lookup F;", "sub [acute_flat macron_flat] [acute macron]' lookup F;")
for kinds in ['base', 'ligature', 'mark', 'none']:
    build(f'marks_{kinds}', places(kinds) + rules + use('ccmp', 'DOT', 'CAP', 'G') + 'feature kern { pos a b -50; pos gtilde a -31; pos dotless b -17; pos g a 23; } kern;\n')
build('marks_weight', places('base', True) + rules + use('ccmp', 'DOT', 'CAP', 'G'), axis=True)

# What the first recording left open: a rule with two glyphs in the middle that calls nothing, and a called ligature
# that reaches beyond the middle and can start a rule itself.
build('context_rests', ONES + rule('C', "ignore sub x' y';", "ignore sub y' y' a;", "sub [x y]' lookup X;") + use('ccmp', 'C'))
build('context_again', ONES + one('K', 'join by n3', 'triple by n4') + rule('C', "sub a' lookup J b;", "sub x' lookup J y' a;", "sub [join triple]' lookup K;") + use('ccmp', 'C'))
# Two marks that become one mark: before and after "g" is joined with its tilde.
MORE = [*ORDER, 'pair', 'twin']
PAIRS = {**TOP, 'pair': (-130, 505), 'twin': (-135, 511)}
P = one('P', 'acute macron by pair', 'macron tilde by twin', 'pair dieresis by twin')
G = one('G', 'g tilde by gtilde')
for name, kinds, rules in [('low', 'base', P + G), ('high', 'base', G + P), ('ligature', 'ligature', G + P)]:
    build(f'double_{name}', places(kinds, TOP=PAIRS) + rules + use('ccmp', 'P', 'G'), ORDER=MORE)
build('double_weight', places('base', True, PAIRS) + G + P + use('ccmp', 'P', 'G'), axis=True, ORDER=MORE)
# A called ligature that passes over the marks below.
build('marks_filter', places('base') + f"lookup J {{ {FILTER} sub g tilde by gtilde; }} J;\nlookup C {{ {FILTER} sub g' lookup J tilde'; sub [acute macron tilde dieresis] g' lookup J tilde; }} C;\n" + use('ccmp', 'C'))


# The same rules in every format that kinds 5 and 6 have, which the feature compiler does not write. Each rule: the
# glyphs before it, the nearest first, its middle, the glyphs after it, and the place and the lookup that it calls.
RULES = [('x', 'x', '', (0, 1)), ('', 'yx', '', (1, 1)), ('', 'ab', '', (0, 2)), ('xa', 'y', 'ab', (0, 1)), ('', 'xyy', '', None), ('', 'x', 'yb', (0, 1))]
number = {g: i for i, g in enumerate(ORDER)}
shorts = lambda *v: struct.pack(f'>{len(v)}H', *v)


def packed(head, bodies, tail=b''):
    """Numbers, then the offset of each body, then `tail` and the bodies."""
    at, offsets = len(head) + 2 * len(bodies) + len(tail), []
    for b in bodies:
        offsets.append(at if b else 0)
        at += len(b)
    return head + shorts(*offsets) + tail + b''.join(bodies)


covers = lambda glyphs: shorts(1, len(glyphs), *sorted(number[g] for g in glyphs))
classes = lambda groups: shorts(2, len(groups), *[v for g, c in sorted((number[g], c) for g, c in groups.items()) for v in (g, g, c)])


def context(kind, form):
    chained = kind == 6
    rules = [r for r in RULES if chained or not (r[0] or r[2])]
    calls = lambda r: shorts(*r[3]) if r[3] else b''
    n = lambda r: 1 if r[3] else 0
    if form == 3:
        out = []
        for r in rules:
            if not chained:
                out.append(packed(shorts(3, len(r[1]), n(r)), [covers(g) for g in r[1]], calls(r)))
                continue
            at, head, tables = 2 + 8 + 2 * len(r[0] + r[1] + r[2]) + len(calls(r)), shorts(3), b''
            for part in r[:3]:
                head += shorts(len(part))
                for g in part:
                    head += shorts(at + len(tables))
                    tables += covers(g)
            out.append(head + shorts(n(r)) + calls(r) + tables)
        return out
    # Each kind of place has its own numbers for the classes.
    maps = [number] * 3 if form == 1 else [{'x': 3, 'a': 1, 'b': 2, 'y': 4}, {'a': 1, 'x': 2, 'b': 3, 'y': 4}, {'y': 1, 'b': 2, 'a': 3, 'x': 5}]
    starts = sorted({r[1][0] for r in rules}, key=number.get)
    groups = starts if form == 1 else [next((g for g, c in maps[1].items() if c == i), '') for i in range(5)]
    sets = []
    for g in groups:
        own = []
        for r in rules:
            if r[1][0] != g: continue
            before, middle, after = [[m[c] for c in part] for m, part in zip(maps, r)]
            if chained:
                own.append(shorts(len(before), *before, len(middle), *middle[1:], len(after), *after, n(r)) + calls(r))
            else:
                own.append(shorts(len(middle), n(r), *middle[1:]) + calls(r))
        sets.append(packed(shorts(len(own)), own) if own else b'')
    tables = [covers(starts)] + ([classes(m) for m in (maps if chained else maps[1:2])] if form == 2 else [])
    # The offsets of the sets come after those of the tables and their own number.
    at = 2 + 2 * len(tables) + 2 + 2 * len(sets)
    head = shorts(form)
    for body in tables:
        head += shorts(at)
        at += len(body)
    head += shorts(len(sets))
    for body in sets:
        head += shorts(at if body else 0)
        at += len(body)
    return [head + b''.join(tables + sets)]


for kind, form in [(5, 1), (5, 2), (5, 3), (6, 1), (6, 2), (6, 3)]:
    single = shorts(2, 12, 3, number['n0'], number['n1'], number['n2']) + covers('xyz')
    ligature = shorts(1, 8, 1, 14) + covers('a') + shorts(1, 4, number['join'], 2, number['b'])
    lookups = [packed(shorts(k, 0, len(b)), b) for k, b in [(kind, context(kind, form)), (1, [single]), (4, [ligature])]]
    scripts = shorts(1) + b'DFLT' + shorts(8, 4, 0, 0, 0xFFFF, 1, 0)
    features = shorts(1) + b'ccmp' + shorts(8, 0, 1, 0)
    lists = packed(shorts(len(lookups)), lookups)
    build(f'format_{kind}{form}', shorts(1, 0, 10, 10 + len(scripts), 10 + len(scripts) + len(features)) + scripts + features + lists)


# Rules that take a glyph apart. The font has "é", "ê" and "ị" in one piece, and "ı".
OWNED = {0x2D: 'hyphen', 0xE9: 'eacute', 0xEA: 'ecirc', 0x1ECB: 'idot', 0x131: 'dotless', 0x302: 'circ'}
WIDE = [*ORDER, 'hyphen', 'eacute', 'ecirc', 'idot', 'circ', 'pair', 'twin']
OVER = {**TOP, 'circ': (-140, 517), 'pair': (-145, 523), 'twin': (-150, 529)}
HOLD = {**BASES, 'b': (203, 551), 'c': (207, 557), 'e': (211, 563), 'x': (223, 571), 'y': (227, 577), 'eacute': (229, 583), 'ecirc': (233, 587), 'idot': (239, 593), 'n0': (241, 599), 'n1': (251, 601), 'n2': (257, 607), 'join': (263, 613)}


def spots(moving=False):
    v = (lambda x, y, k: f'<anchor (wght=144:{x - 13 - k} wght=400:{x} wght=912:{x + 37 + k}) (wght=144:{y + 7} wght=400:{y} wght=912:{y + 25 - k})>') if moving else (lambda x, y, k: at(x, y))
    out = ''.join(f'markClass {m} {v(*p, i)} @TOP;\n' for i, (m, p) in enumerate(OVER.items())) + f'markClass dot {at(-90, -20)} @LOW;\n'
    out += 'feature mark { ' + ''.join(f'pos base {g} {v(*p, i)} mark @TOP {at(p[0] - 10, -30 - i)} mark @LOW;' for i, (g, p) in enumerate(HOLD.items())) + ' } mark;\n'
    out += 'feature mkmk { ' + ''.join(f'pos mark {m} {v(p[0] + 5, p[1] + 141 + i, i)} mark @TOP;' for i, (m, p) in enumerate(OVER.items())) + ' } mkmk;\n'
    # Pairs of letters across their marks, and one of a mark with a letter.
    out += 'feature kern { lookup K { lookupflag IgnoreMarks; pos b e -50; pos e b -37; pos b eacute -90; pos eacute b -97; pos b i -21; pos b dotless -23; pos dotless b -17; pos c b -29; pos b a -31; pos c e -41; } K; lookup L { pos acute b -11; } L; } kern;\n'
    marks = [*OVER, 'dot']
    return f'table GDEF {{ GlyphClassDef [{" ".join(g for g in WIDE[1:] if g not in marks)}],,[{" ".join(marks)}],; }} GDEF;\n' + out


D = one('D', 'eacute by e acute', 'ecirc by e circ', 'idot by i dot', 'q by a b c', 'w by a', 'x by x y')
AGAIN = one('E', 'a by b c', 'y by y y', 'e by e circ', 'circ by circ acute')
JOIN = one('J', 'e acute by n0', 'circ acute by pair', 'b c by n1', 'c e by n2')
FLAT = one('F', 'acute by acute_flat', 'b by n2', 'c by n3') + one('I', 'i by dotless')
LATER = FLAT + rule('N', "sub e acute' lookup F;", "sub a b' lookup F;", "sub i' lookup I dot;", "sub c' lookup F [a e];")
ABOVES = '[acute macron tilde dieresis circ]'
split = lambda name, rules, *used, axis=False: build(f'split_{name}', spots(axis) + rules + use('ccmp', *used), axis=axis, ORDER=WIDE, more=OWNED)
split('plain', D, 'D')
split('weight', D, 'D', axis=True)
split('again', D + AGAIN, 'D', 'E')
split('before', AGAIN + D, 'E', 'D')
split('join_low', D + JOIN, 'D', 'J')
split('join_high', JOIN + D, 'J', 'D')
split('rule_low', D + LATER, 'D', 'N')
split('rule_high', LATER + D, 'N', 'D')
split('called', D + rule('C', "sub ecirc' lookup D acute;", "sub b eacute' lookup D;", "sub q' lookup D q;", "sub eacute' eacute' lookup D;", "sub x' lookup D y';"), 'C')
# Joined, and taken apart again.
split('undo', one('G', 'g tilde by gtilde', 'a b by join') + one('U', 'gtilde by g tilde', 'join by a b'), 'G', 'U')
# "i" before an accent, once with a filter for the marks above.
split('dotted', one('S', 'i by dotless circ').replace('{ sub', f'{{ lookupflag UseMarkFilteringSet {ABOVES}; sub') + f"lookup C {{ lookupflag UseMarkFilteringSet {ABOVES}; sub i' lookup S {ABOVES}; }} C;\n", 'C')
split('gone', 'lookup Z { sub z by NULL; sub q by a b; } Z;\n', 'Z')
# Lookups that make glyphs which they pass over themselves. Which ones do rules see behind them?
for name, flag in [('some', 'UseMarkFilteringSet [acute tilde]'), ('letters', 'IgnoreMarks')]:
    mine = lambda text: text.replace(' { sub', f' {{ lookupflag {flag}; sub').replace(' { pos', f' {{ lookupflag {flag}; pos')
    parts = mine(one('S', 'eacute by e dot', 'ecirc by e acute', 'idot by i circ acute', 'q by a dot b', 'x by x circ', 'acute by acute_flat', 'tilde by acute'))
    parts += mine(one('V', 'b by n2')) + mine(one('W', 'b by n3')) + mine(one('X', 'b by n4')) + mine(one('Y', 'b by n5'))
    calls = [f"sub {g}' lookup S;" for g in ['eacute', 'ecirc', 'idot', 'q', 'x', *(['acute', 'tilde'] if name == 'some' else [])]]
    behind = [f"sub {g} b' lookup {v};" for g, v in [('i circ acute', 'Y'), ('e e', 'W'), ('a b', 'X'), ('e', 'V'), ('dot', 'Y'), ('acute_flat', 'Y'), ('acute', 'W'), ('a', 'X'), ('x', 'V'), ('i', 'W')] if name == 'some' or g[-1] in 'eabxi' and ' c' not in g]
    split(f'hidden_{name}', parts + mine(rule('C', *calls, *behind)), 'C')
