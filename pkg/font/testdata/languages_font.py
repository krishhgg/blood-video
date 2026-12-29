# Builds fonts for capture_languages.mjs, which explains how to run this.
#
# One font has rules for every registered language system, the others for one each. Each rule turns
# "A" into a glyph with a width of its own.
import base64
import html
import io
import json
import re
import sys

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

systems = []
for row in re.findall(r"<tr>(.*?)</tr>", open(sys.argv[1]).read(), re.S):
    cells = [html.unescape(re.sub("<[^>]+>", "", c)) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
    tag = re.search(r"[A-Z][A-Z0-9]{1,3}", cells[1]) if len(cells) >= 3 else None
    if tag and tag[0] not in systems and tag[0] != "DFLT":
        systems.append(tag[0])


def build(tags):
    names = [".notdef", "A"] + [f"g{i}" for i in range(len(tags))]
    pen = TTGlyphPen(None)
    pen.moveTo((0, 0))
    pen.lineTo((0, 9))
    pen.lineTo((9, 9))
    pen.closePath()
    glyph = pen.glyph()
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(names)
    font.setupCharacterMap({65: "A"})
    font.setupGlyf({n: glyph for n in names})
    font.setupHorizontalMetrics({n: (10 * max(i, 1), 0) for i, n in enumerate(names)})
    font.setupHorizontalHeader(ascent=800, descent=-200)
    font.setupNameTable({"familyName": "Languages", "styleName": "Regular"})
    font.setupOS2()
    font.setupPost()
    rules = "".join(f"language {t} exclude_dflt; lookup L{i} {{ sub A by g{i}; }} L{i};\n" for i, t in enumerate(tags))
    uses = "".join(f"languagesystem latn {t};\n" for t in tags)
    addOpenTypeFeaturesFromString(font.font, f"languagesystem DFLT dflt;\nlanguagesystem latn dflt;\n{uses}feature locl {{ script latn;\n{rules}}} locl;")
    data = io.BytesIO()
    font.font.save(data)
    return base64.b64encode(data.getvalue()).decode()


json.dump({"systems": systems, "all": build(systems), "single": [build([t]) for t in systems]}, open(sys.argv[2], "w"))
