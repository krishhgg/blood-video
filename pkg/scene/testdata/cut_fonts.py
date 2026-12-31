# Makes the two small fonts in pkg/scene/testdata/ranges/ that lack characters, with fontTools 4.63.0:
#
#   python3 pkg/scene/testdata/cut_fonts.py      (from the repository root)
#
# marks_cut.ttf is cut from Bebas Neue: the space, A to Z, a to z, the capital letters from U+00C0 to U+00DE, and
# five combining marks. So a browser can make other letters with these marks. cyrillic_cut.ttf is cut from PT Serif:
# the spaces U+0020 and U+00A0, the Cyrillic letters from U+0400 to U+045F and the acute accent, but no Latin letter.
from fontTools import subset
from fontTools.ttLib import TTFont

letters = [0x20, *range(0x41, 0x5B), *range(0x61, 0x7B), *range(0xC0, 0xDF)]
for source, out, name, characters in [
    ('pkg/scene/testdata/ranges/BebasNeue-Regular.ttf', 'marks_cut', 'Marks Cut', [*letters, 0x300, 0x301, 0x303, 0x304, 0x308]),
    ('fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf', 'cyrillic_cut', 'Cyrillic Cut', [0x20, 0xA0, 0x301, *range(0x400, 0x460)]),
]:
    options = subset.Options(hinting=False, layout_features=['kern', 'mark', 'mkmk'], name_IDs=[0, 1, 2, 3, 4, 6, 13, 14], notdef_outline=True)
    font = TTFont(source, recalcTimestamp=False)
    cut = subset.Subsetter(options)
    cut.populate(unicodes=characters)
    cut.subset(font)
    # The licence reserves some names of fonts, so a changed font gets one of its own. It keeps its copyright.
    for record in font['name'].names:
        if record.nameID in (1, 3, 4, 6):
            record.string = name.replace(' ', '') if record.nameID == 6 else name
    font.save(f'pkg/scene/testdata/ranges/{out}.ttf')
