# Builds overlap_letters.ttf: 17 letters of a real font whose contours overlap.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/overlap_letters_font.py GentiumPlus-Regular.ttf      (from the repository root)
#
# The input is ofl/gentiumplus/GentiumPlus-Regular.ttf from google/fonts at commit
# d50d12f162efc7bde4ce60f64b03949c56c9f317. Its licence reserves the names "Gentium" and "SIL", so the
# result has another name. The licence is in overlap_letters_OFL.txt.
import hashlib
import sys

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

SHA256 = "845e06bb4673a908a5f3b3b4ac9f38841750a07faa9aa45bfcb5796893346f0b"
with open(sys.argv[1], "rb") as f:
    assert hashlib.sha256(f.read()).hexdigest() == SHA256

font = TTFont(sys.argv[1], recalcTimestamp=False)
options = Options()
options.hinting = False
options.layout_features = []
options.name_IDs = [0, 1, 2, 4, 6, 13, 14]
options.notdef_outline = True
options.drop_tables += ["GSUB", "GPOS", "GDEF", "Feat", "Glat", "Gloc", "Silf", "Sill", "Silt", "FFTM", "DSIG"]
subsetter = Subsetter(options)
subsetter.populate(text="BPRØøđħþμБВЖКФЫкф")
subsetter.subset(font)
for record in font["name"].names:
    new = {1: "Overlap Letters", 4: "Overlap Letters", 6: "OverlapLetters-Regular"}.get(record.nameID)
    if new:
        record.string = new
# An ascent of one em and nothing else, so that the baseline is easy to place.
em = font["head"].unitsPerEm
font["hhea"].ascent, font["hhea"].descent, font["hhea"].lineGap = em, 0, 0
os2 = font["OS/2"]
os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap, os2.usWinAscent, os2.usWinDescent = em, 0, 0, em, 0
font.save("pkg/font/testdata/overlap_letters.ttf")
