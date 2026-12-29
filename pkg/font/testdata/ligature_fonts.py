"""Makes the fonts for capture_ligatures.mjs, which show what the specification leaves open.

pip install fonttools==4.69.1 uharfbuzz==0.57.0
python pkg/font/testdata/ligature_fonts.py fonts.json

The first fonts have two features that both join "ab", one in lookup 0 and the other in lookup 1. The
others make "c" of "ab" and then have a lookup that passes over ligatures or bases, with several tables
of glyph kinds. The file also gets the glyphs that HarfBuzz gives.
"""
import base64
import io
import itertools
import json
import sys

import uharfbuzz as hb
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables import otTables

# The default features of layout_table.blood.
TAGS = """abvm blwm calt ccmp chws clig curs dist kern liga locl ltra ltrm mark mkmk rand rclt rlig rvrn
Harf HARF Buzz BUZZ""".split()
GLYPHS = [".notdef", "space", *"abcdefgh"]
# Each sum of a few of these widths has only one meaning.
WIDTHS = {name: 40 * (i * i + 3) for i, name in enumerate(GLYPHS)}
# Without a table, with a table that has no kinds, and with "c" not listed, a base, a ligature or a mark.
KINDS = {"no table": None, "no kinds": {}, "not listed": {"a": 1, "b": 1}, "base": {"a": 1, "b": 1, "c": 1},
         "ligature": {"a": 1, "b": 1, "c": 2}, "mark": {"a": 1, "b": 1, "c": 3}}


def make(rules, kinds=None):
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(GLYPHS)
    fb.setupCharacterMap({32: "space", **{ord(c): c for c in GLYPHS[2:]}})
    fb.setupGlyf({name: TTGlyphPen(None).glyph() for name in GLYPHS})
    fb.setupHorizontalMetrics({name: (width, 0) for name, width in WIDTHS.items()})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({"familyName": "Ligatures", "styleName": "Regular"})
    fb.setupOS2()
    fb.setupPost()
    addOpenTypeFeaturesFromString(fb.font, "languagesystem DFLT dflt; languagesystem latn dflt;" + rules)
    if "GDEF" in fb.font:
        del fb.font["GDEF"]
    if kinds is not None:
        gdef = newTable("GDEF")
        gdef.table = otTables.GDEF()
        gdef.table.Version = 0x10000
        gdef.table.AttachList = gdef.table.LigCaretList = gdef.table.MarkAttachClassDef = gdef.table.GlyphClassDef = None
        if kinds:
            gdef.table.GlyphClassDef = otTables.GlyphClassDef()
            gdef.table.GlyphClassDef.classDefs = kinds
        fb.font["GDEF"] = gdef
    out = io.BytesIO()
    fb.save(out)
    return out.getvalue()


def shape(data, text):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hb.Font(hb.Face(data)), buf)
    return "".join(GLYPHS[i.codepoint].replace("space", " ") for i in buf.glyph_infos), sum(p.x_advance for p in buf.glyph_positions)


fonts = []


def add(name, text, rules, kinds=None):
    data = make(rules, kinds)
    glyphs, width = shape(data, text)
    fonts.append({"name": name, "text": text, "font": base64.b64encode(data).decode(), "glyphs": glyphs, "harfbuzz": width})


for x, y in itertools.permutations(TAGS, 2):
    add(f"{x} {y}", "ab", f"lookup X {{ sub a b by c; }} X; lookup Y {{ sub a b by d; }} Y; feature {x} {{ lookup X; }} {x}; feature {y} {{ lookup Y; }} {y};")
JOIN = "lookup L { sub a b by c; } L;"
for kinds, flag in itertools.product(KINDS, ["IgnoreLigatures", "IgnoreBaseGlyphs"]):
    name = f"{flag}, {kinds}"
    add(f"start, {name}", "abd", f"{JOIN} lookup M {{ lookupflag {flag}; sub c d by h; }} M; feature liga {{ lookup L; lookup M; }} liga;", KINDS[kinds])
    add(f"between, {name}", "eabf", f"{JOIN} lookup M {{ lookupflag {flag}; sub e f by h; }} M; feature liga {{ lookup L; lookup M; }} liga;", KINDS[kinds])
    add(f"kerning, {name}", "abd", f"{JOIN} feature liga {{ lookup L; }} liga; feature kern {{ lookupflag {flag}; pos c d -11; }} kern;", KINDS[kinds])
with open(sys.argv[1], "w") as f:
    json.dump({"harfbuzz": hb.version_string(), "fonts": fonts}, f)
