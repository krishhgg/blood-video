# Builds the fonts for capture_edges.mjs: staircases that show how high a browser draws straight edges.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/edges_font.py      (from the repository root)
#
# Every glyph has 8 steps. Together the steps of edges.ttf end at every height from 60 to 999 units of 1000, those of
# edges_2048.ttf at every second one from 120 to 2038 units of 2048.
import random

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen


def build(file, upm, tops, ascent):
    tops = list(tops)
    random.Random(1).shuffle(tops)
    while len(tops) % 8:
        tops.append(tops[0])
    stairs = [tops[i:i + 8] for i in range(0, len(tops), 8)]
    names = [f'g{i}' for i in range(len(stairs))]
    order = ['.notdef', 'space'] + names
    font = FontBuilder(upm, isTTF=True)
    font.setupGlyphOrder(order)
    font.setupCharacterMap({0x20: 'space', **{0xE000 + i: name for i, name in enumerate(names)}})
    glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}
    width = upm * 16 // 100
    for name, stair in zip(names, stairs):
        points = [(x * width, top) for k, top in enumerate(stair) for x in (k, k + 1)] + [(8 * width, 0), (0, 0)]
        pen = TTGlyphPen(None)
        pen.moveTo(points[0])
        for before, point in zip(points, points[1:]):
            if point != before:
                pen.lineTo(point)
        pen.closePath()
        glyphs[name] = pen.glyph()
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics({name: (upm * 2, 0) for name in order})
    font.setupHorizontalHeader(ascent=ascent, descent=-upm // 4)
    font.setupNameTable({'familyName': file, 'styleName': 'Regular'})
    font.setupOS2(sTypoAscender=ascent, sTypoDescender=-upm // 4, sTypoLineGap=0, usWinAscent=ascent, usWinDescent=upm // 4)
    font.setupPost()
    font.font['head'].created = font.font['head'].modified = 0
    font.font.recalcTimestamp = False
    font.save(f'pkg/font/testdata/{file}.ttf')


build('edges', 1000, range(60, 1000), 1000)
build('edges_2048', 2048, range(120, 2040, 2), 2048)
