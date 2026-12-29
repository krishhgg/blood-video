"""Makes the fonts for capture_features.mjs: one for each OpenType feature and table.

pip install fonttools==4.69.1 uharfbuzz==0.57.0
python pkg/font/testdata/feature_fonts.py fonts.json

In each font, the feature widens the glyph of A and of the digit 1. The file also gets the widths
that HarfBuzz measures.
"""
import base64
import io
import json
import sys

import uharfbuzz as hb
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

# The registered features without most of ss01 to ss20 and cv01 to cv99, then five that are not
# registered but that HarfBuzz knows.
TAGS = """aalt abvf abvm abvs afrc akhn apkn blwf blwm blws calt case ccmp cfar chws cjct clig cpct cpsp
cswh curs c2pc c2sc dcap dist dlig dnom dtls expt falt fin2 fin3 fina flac frac fwid half haln halt hist
hkna hlig hngl hojo hwid init isol ital jalt jp78 jp83 jp90 jp04 kern lfbd liga ljmo lnum locl ltra ltrm
mark med2 medi mgrk mkmk mset nalt nlck nukt numr onum opbd ordn ornm palt pcap pkna pnum pref pres pstf
psts pwid qwid rand rclt rkrf rlig rphf rtbd rtla rtlm ruby rvrn salt sinf size smcp smpl ssty stch subs
sups swsh titl tjmo tnam tnum trad twid unic valt vatu vapk vchw vert vhal vjmo vkna vkrn vpal vrt2 vrtr
zero ss01 ss20 cv01 cv99 trak Harf HARF Buzz BUZZ""".split()
TEXTS = ["AB", "11", "1\u20441"]
GLYPHS = [".notdef", "A", "B", "one", "slash", "wide"]
RULES = {"GSUB": "sub [A one] by [wide wide];", "GPOS": "pos [A one] <0 0 77 0>;"}


def make(tag, table):
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(GLYPHS)
    # Latin, Cyrillic and Greek capitals.
    fb.setupCharacterMap({0x41: "A", 0x411: "A", 0x391: "A", 0x42: "B", 0x31: "one", 0x2044: "slash"})
    fb.setupGlyf({name: TTGlyphPen(None).glyph() for name in GLYPHS})
    fb.setupHorizontalMetrics({name: (177 if name == "wide" else 100, 0) for name in GLYPHS})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({"familyName": "Features", "styleName": "Regular"})
    fb.setupOS2()
    fb.setupPost()
    scripts = "".join(f"languagesystem {s} dflt;" for s in ("DFLT", "latn", "cyrl", "grek"))
    addOpenTypeFeaturesFromString(fb.font, f"{scripts}feature test {{ {RULES[table]} }} test;")
    for record in fb.font[table].table.FeatureList.FeatureRecord:
        record.FeatureTag = tag
    out = io.BytesIO()
    fb.save(out)
    return out.getvalue()


def width(font, text):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf)
    return sum(p.x_advance for p in buf.glyph_positions)


fonts = []
for table in RULES:
    for tag in TAGS:
        data = make(tag, table)
        font = hb.Font(hb.Face(data))
        fonts.append({"tag": tag, "table": table, "font": base64.b64encode(data).decode(), "harfbuzz": [width(font, t) for t in TEXTS]})
with open(sys.argv[1], "w") as f:
    json.dump({"harfbuzz": hb.version_string(), "texts": TEXTS, "fonts": fonts}, f)
