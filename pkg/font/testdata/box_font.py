# Builds box.ttf, box_empty.ttf and box_class.ttf: fonts whose "missing" box (glyph 0) takes part in rules, for capture_boxes.mjs.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/box_font.py      (from the repository root)
#
# box.ttf: "B" has the outline and the width of the box. Every pair of glyphs moves together, by another value in each script, so a width says
# by which rules the browser set each part. "V" and a box make the ligature "X".
# box_empty.ttf: the same without rules, and the box has a width but no outline.
# box_class.ttf: kerning by class. Glyph 0 is in no class, which makes it class 0, and only pairs of class 0 have a value.
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen


def shape(*contours):
    pen = TTGlyphPen(None)
    for first, *rest in contours:
        pen.moveTo(first)
        for point in rest:
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


box = shape([(60, 0), (60, 700), (560, 700), (560, 0)], [(110, 50), (510, 50), (300, 650)])
letter = shape([(50, 0), (50, 500), (450, 500), (450, 0)])
widths = {".notdef": 620, "space": 250, "A": 500, "B": 620, "V": 500, "X": 930, "ya": 500, "one": 430, "left": 300, "right": 310, "narrow": 120}
codes = {0x20: "space", 0x41: "A", 0x42: "B", 0x56: "V", 0x58: "X", 0x44F: "ya", 0x31: "one", 0x28: "left", 0x29: "right", 0x202F: "narrow"}
paired = [n for n in widths if n not in "BX"]


def pairs(value):
    return "".join(f"  pos {a} {b} {value - i};\n" for i, (a, b) in enumerate((a, b) for a in paired for b in paired))


rules = f"""languagesystem DFLT dflt;
languagesystem latn dflt;
languagesystem cyrl dflt;
feature kern {{
  script DFLT; language dflt;
{pairs(-20)}  script latn; language dflt;
{pairs(-110)}  script cyrl; language dflt;
{pairs(110)}}} kern;
feature liga {{ sub V .notdef by X; }} liga;
"""
classes = """languagesystem DFLT dflt;
languagesystem latn dflt;
feature kern { pos [A .notdef] [V] -7; } kern;
"""
for file, family, missing in [("box", "Box", box), ("box_empty", "Box Empty", shape()), ("box_class", "Box Class", box)]:
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(list(widths))
    font.setupCharacterMap(codes)
    font.setupGlyf({n: missing if n == ".notdef" else box if n == "B" else shape() if n in ("space", "narrow") else letter for n in widths})
    font.setupHorizontalMetrics({n: (370 if n == ".notdef" and file == "box_empty" else w, 0) for n, w in widths.items()})
    font.setupHorizontalHeader(ascent=900, descent=-200)
    font.setupNameTable({"familyName": family, "styleName": "Regular"})
    font.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
    font.setupPost(keepGlyphNames=False)
    if file == "box":
        addOpenTypeFeaturesFromString(font.font, rules)
    if file == "box_class":
        addOpenTypeFeaturesFromString(font.font, classes)
        table = font.font["GPOS"].table.LookupList.Lookup[0].SubTable[0]
        assert table.Format == 2 and ".notdef" not in table.ClassDef2.classDefs
        from fontTools.ttLib.tables.otBase import ValueRecord

        for row in table.Class1Record:
            row.Class2Record[0].Value1 = ValueRecord(table.ValueFormat1, None)
            row.Class2Record[0].Value1.XAdvance = -90
    font.font["head"].created = font.font["head"].modified = 0
    font.font.recalcTimestamp = False
    font.save(f"pkg/font/testdata/{file}.ttf")
