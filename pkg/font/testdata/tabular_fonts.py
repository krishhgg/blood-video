"""Makes the fonts for capture_tabular.mjs, which show what `font-variant-numeric: tabular-nums` does.

pip install fonttools==4.69.1
python pkg/font/testdata/tabular_fonts.py fonts.json

Each font has the digits 1 to 3, the letters a to d, and other glyphs for the digits. No two sums of a few widths are
equal, so the places of the letters tell the glyphs.
"""
import base64
import io
import json
import sys

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables import otTables

GLYPHS = [".notdef", "space", "one", "two", "three", "a", "b", "c", "d", "wone", "wtwo", "wthree", "vone", "vtwo", "vthree"]
WIDTHS = {name: 40 * (i * i + 3) for i, name in enumerate(GLYPHS)}
ALL = "languagesystem DFLT dflt; languagesystem latn dflt; languagesystem cyrl dflt;"
WIDE = "sub [one two three] by [wone wtwo wthree];"
TNUM = f"feature tnum {{ {WIDE} }} tnum;"


def make(rules, kinds=None):
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(GLYPHS)
    letters = {0x20: "space", 0x31: "one", 0x32: "two", 0x33: "three", 0x430: "a", **{ord(c): c for c in "abcd"}}
    fb.setupCharacterMap(letters)
    fb.setupGlyf({name: TTGlyphPen(None).glyph() for name in GLYPHS})
    fb.setupHorizontalMetrics({name: (width, 0) for name, width in WIDTHS.items()})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({"familyName": "Tabular", "styleName": "Regular"})
    fb.setupOS2()
    fb.setupPost(keepGlyphNames=False)
    if rules:
        addOpenTypeFeaturesFromString(fb.font, rules)
    if "GDEF" in fb.font:
        del fb.font["GDEF"]
    if kinds is not None:
        gdef = newTable("GDEF")
        gdef.table = otTables.GDEF()
        gdef.table.Version = 0x10000
        gdef.table.AttachList = gdef.table.LigCaretList = gdef.table.MarkAttachClassDef = None
        gdef.table.GlyphClassDef = otTables.GlyphClassDef()
        gdef.table.GlyphClassDef.classDefs = kinds
        fb.font["GDEF"] = gdef
    out = io.BytesIO()
    fb.save(out)
    return out.getvalue()


fonts = []


def add(name, rules, texts=("a12 3b",), kinds=None, systems=ALL, langs=("en",)):
    data = base64.b64encode(make(systems + rules if rules else "", kinds)).decode()
    fonts.append({"name": name, "font": data, "texts": list(texts), "langs": list(langs)})


def two(first, second):
    """Two lookups in this order. Each is a feature and its rules."""
    (x, a), (y, b) = first, second
    return f"lookup X {{ {a} }} X; lookup Y {{ {b} }} Y; feature {x} {{ lookup X; }} {x};" + (
        f"feature {y} {{ lookup Y; }} {y};" if x != y else f"feature {x} {{ lookup Y; }} {x};")


VERY = "sub [wone wtwo wthree] by [vone vtwo vthree];"
OTHER = "sub [one two three] by [vone vtwo vthree];"
add("no rules", "")
add("other features only", f"feature lnum {{ {WIDE} }} lnum; feature pnum {{ {OTHER} }} pnum;")
add("by a list", TNUM, ("a12 3b", "123", "1", "а1", "1а b2"))
add("by a distance", "feature tnum { sub [one two three] by [a b c]; } tnum;")
add("also letters and spaces", "feature tnum { sub [space a one] by [b wtwo wone]; } tnum;")
add("far away", f"lookup T useExtension {{ {WIDE} }} T; feature tnum {{ lookup T; }} tnum;")
add("twice", two(("tnum", WIDE), ("tnum", VERY)))
add("twice, second first", two(("tnum", VERY), ("tnum", WIDE)))
for tag in ("calt", "ccmp", "rlig", "locl"):
    add(f"before {tag} of the new", two(("tnum", WIDE), (tag, VERY)))
    add(f"before {tag} of the old", two(("tnum", WIDE), (tag, OTHER)))
    add(f"after {tag} of the new", two((tag, VERY), ("tnum", WIDE)))
    add(f"after {tag} of the old", two((tag, OTHER), ("tnum", WIDE)))
add("shared with calt", f"lookup T {{ {WIDE} }} T; feature calt {{ lookup T; }} calt; feature tnum {{ lookup T; }} tnum;")
add("kerning of the new", TNUM + "feature kern { pos wone wtwo -133; } kern;")
add("kerning of the old", TNUM + "feature kern { pos one two -133; } kern;")
add("only for DFLT", TNUM.replace("tnum {", "tnum { script DFLT;", 1) + f"feature lnum {{ script latn; {OTHER} }} lnum;", ("a12 3b", "123"), systems="languagesystem DFLT dflt;")
add("only DFLT is there", TNUM, ("a12 3b", "123", "а12"), systems="languagesystem DFLT dflt;")
add("only for latn", TNUM, ("a12 3b", "123", "а12"), systems="languagesystem latn dflt;")
add("only for Turkish", f"feature tnum {{ script latn; language TRK exclude_dflt; {WIDE} }} tnum;", systems="languagesystem DFLT dflt; languagesystem latn dflt;", langs=("en", "tr"))
add("in GPOS", "feature tnum { pos [one two three] <0 0 77 0>; } tnum;")
add("pairs in GPOS", "feature tnum { pos one two -133; } tnum;")
add("two for one", "feature tnum { sub one by wone wtwo; sub two by wtwo wthree; } tnum;")
add("one for two", "feature tnum { sub one two by wone; } tnum;", ("a12 3b", "3b"))
add("a choice", "feature tnum { sub one from [wone vone]; } tnum;")
add("in a context", "feature tnum { sub one' two by wone; } tnum;", ("a12 3b", "a1 2"))
add("a mark", TNUM, kinds={"one": 1, "two": 1, "three": 1, "wone": 3})
add("without bases, none known", f"feature tnum {{ lookupflag IgnoreBaseGlyphs; {WIDE} }} tnum;", kinds={"a": 2})
add("without bases", f"feature tnum {{ lookupflag IgnoreBaseGlyphs; {WIDE} }} tnum;", kinds={"one": 1, "two": 2})
with open(sys.argv[1], "w") as f:
    json.dump(fonts, f)
