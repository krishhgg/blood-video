# Builds curves.ttf: curves that show how a browser turns them into straight pieces.
#
#   pip install fonttools==4.63.0
#   python3 pkg/font/testdata/curves_font.py      (from the repository root)
#
# Drawn at 64 px, 64 units are one pixel. First random curves that never turn up or down, each closed
# by a straight line, that bend by almost as much as the limits where pieces are added. 60 bend by 3.75 px, 40 by 15.75 and 10 by 63.75, all
# within 7%. The last one bends by 63.8 to 63.95, which tells a limit of 63.75 from one of 64. How far a curve from a over c to b bends is |a - 2c + b|, the longer of x and y plus half
# of the shorter.
#
# Then 40 random curves of any bend, of which every second one turns up or down. Then 100 bars of 3 px
# with a very flat curve as upper or lower edge, so that few heights lie between its ends. The last two
# are bars with an inner point that lies above the lower end of its curve before rounding, but already
# slightly below the rounded one.
import math
import random

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

glyphs, cmap = {".notdef": TTGlyphPen(None).glyph()}, {}
random.seed(4)


def curve(limit, low=0.93, high=1.07):
    while True:
        bend = 64 * limit * random.uniform(low, high)
        turn, start = random.uniform(0, 2 * math.pi), random.uniform(0, 2 * math.pi)
        x, y = math.cos(turn), math.sin(turn)
        length = max(abs(x), abs(y)) + min(abs(x), abs(y)) / 2
        first = [round(bend * random.uniform(0.2, 1.2) * v) for v in (math.cos(start), math.sin(start))]
        second = [first[0] + round(bend * x / length), first[1] + round(bend * y / length)]
        area = first[0] * second[1] - first[1] * second[0]
        points = [(0, 0), tuple(first), (first[0] + second[0], first[1] + second[1])]
        xs, ys = zip(*points)
        # Not flat, no turn up or down, and small enough for its picture.
        if first[1] * second[1] <= 0 or abs(area) < bend * bend / 6 or max(max(xs) - min(xs), max(ys) - min(ys)) > 180 * 64:
            continue
        dx, dy = random.randint(0, 63) - min(xs), random.randint(0, 63) - min(ys)
        moved = [(px + dx, py + dy) for px, py in points]
        return moved if area < 0 else moved[::-1]


curves = [curve(limit) for limit in [3.75] * 60 + [15.75] * 40 + [63.75] * 10]
curves.append(curve(1, 63.8, 63.95))


def free(turns):
    while True:
        a, c, b = [(random.randint(0, 3840), random.randint(0, 3840)) for _ in range(3)]
        area = (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])
        if ((c[1] - a[1]) * (b[1] - c[1]) < 0) == turns and abs(area) > 64 * 64 * 20:
            return (a, c, b) if area < 0 else (b, c, a)


def bar(turns, above):
    width = random.randint(64, 1280)
    height = round(64 * math.exp(random.uniform(math.log(0.1), math.log(1.5))))
    a, b = (random.randint(0, 63), 256), (width, 256 + height * random.choice((-1, 1)))
    low, high = min(a[1], b[1]), max(a[1], b[1])
    c = (random.randint(a[0], width), random.randint(low, high))
    if turns:
        c = (c[0], random.choice((low - random.randint(1, 96), high + random.randint(1, 96))))
    if above:
        return a, c, b, (b[0], 64), (a[0], 64)
    return b, c, a, (a[0], 448), (b[0], 448)


curves += [free(i % 2 == 1) for i in range(40)]
curves += [bar(i % 2 == 1, i % 4 < 2) for i in range(100)]
curves += [
    ((0, 248), (0, 153), (896, 153), (896, 64), (0, 64)),
    ((0, 121), (299, 123), (1485, 216), (1485, 64), (0, 64)),
]
for i, (a, c, b, *rest) in enumerate(curves):
    pen = TTGlyphPen(None)
    pen.moveTo(a)
    pen.qCurveTo(c, b)
    for p in rest:
        pen.lineTo(p)
    pen.closePath()
    glyphs[f"u{0xE000 + i:X}"] = pen.glyph()
    cmap[0xE000 + i] = f"u{0xE000 + i:X}"

font = FontBuilder(4096, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap(cmap)
font.setupGlyf(glyphs)
table = font.font["glyf"]
font.setupHorizontalMetrics({n: (1024, getattr(table[n], "xMin", 0)) for n in glyphs})
font.setupHorizontalHeader(ascent=4096, descent=0)
font.setupNameTable({"familyName": "Curves", "styleName": "Regular"})
font.setupOS2(sTypoAscender=4096, usWinAscent=4096)
font.setupPost()
font.font["head"].created = font.font["head"].modified = 0
font.font.recalcTimestamp = False
font.save("pkg/font/testdata/curves.ttf")
