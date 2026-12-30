# Builds the fonts for the measurement of characters that cut a text in two.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/cuts_font.py      (from the repository root)
#
# Every glyph is empty and 1000 units wide. Between any two glyphs there is kerning, another amount for each
# script. So the place of a character tells by which rules the one before it was set, and there is no kerning
# where Chromium cuts the text. The fonts differ in the scripts that they have rules for. cuts_brackets.ttf is for
# the measurement of brackets.
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

KERNING = {'DFLT': 10, 'latn': 20, 'cyrl': 40, 'grek': 80, 'mong': 160, 'copt': 320, 'lisu': 640}
CHARACTERS = [ord(c) for c in ' 01(),a\u0430\u03b1\u20bd\u20ac\u2013\u00b7\u202f\u02cd\u0375\xa0']
BRACKETS = [ord(c) for c in 'a\u0430\u03b1,()[]{}\u2045\u2046\u207d\u207e\u208d\u208e']


def build(name, scripts, characters=CHARACTERS):
    glyphs = [f'g{i}' for i in range(len(characters))]
    order = ['.notdef', *glyphs]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(dict(zip(characters, glyphs)))
    fb.setupGlyf({g: TTGlyphPen(None).glyph() for g in order})
    fb.setupHorizontalMetrics({g: (1000, 0) for g in order})
    fb.setupHorizontalHeader(ascent=900, descent=-300)
    fb.setupNameTable({'familyName': 'Cuts Test', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=900, usWinAscent=900, usWinDescent=300)
    fb.setupPost(keepGlyphNames=False)
    every = f"[{' '.join(glyphs)}]"
    features = ''.join(f'languagesystem {s} dflt;\n' for s in scripts)
    features += ''.join(f'lookup K_{s} {{ pos {every} {every} -{KERNING[s]}; }} K_{s};\n' for s in scripts)
    features += 'feature kern {\n' + ''.join(f'script {s}; language dflt; lookup K_{s};\n' for s in scripts) + '} kern;\n'
    addOpenTypeFeaturesFromString(fb.font, features)
    fb.font['head'].created = fb.font['head'].modified = 0
    fb.font.recalcTimestamp = False
    fb.save(f'pkg/font/testdata/cuts_{name}.ttf')


build('usual', ['DFLT', 'latn', 'cyrl', 'grek'])
build('latin', ['latn', 'cyrl', 'grek'])
build('mong', ['DFLT', 'latn', 'cyrl', 'grek', 'mong'])
build('copt', ['DFLT', 'latn', 'cyrl', 'grek', 'copt'])
build('lisu', ['DFLT', 'latn', 'cyrl', 'grek', 'lisu'])
build('brackets', ['DFLT', 'latn', 'cyrl', 'grek'], BRACKETS)
