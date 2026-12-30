"""Builds three small fonts with colour pictures (CBDT and CBLC) for `capture_pictures.mjs`.

The pictures are made here: noise from a seed, and a drawn face. The tables follow the OpenType
specification, chapters CBLC, CBDT and EBLC. The font files are never committed. Usage: pictures_font.py FOLDER
"""
import random
import struct
import sys
import zlib

UPM, ASCENT, DESCENT = 2048, 1900, 500
# ppem, width, height, left, top, advance of every strike.
FONTS = {
    "one": [(109, 136, 128, 0, 101, 136)],
    "off": [(100, 118, 107, 5, 88, 127)],
    "two": [(32, 38, 36, 1, 28, 40), (109, 136, 128, 0, 101, 136)],
}
CHARACTERS = {"noise": 0x1F600, "face": 0x1F44B}


def noise(w, h, seed):
    r = random.Random(seed)
    return [[(r.randrange(256), r.randrange(256), r.randrange(256), 255) for _ in range(w)] for _ in range(h)]


def face(w, h):
    """A yellow ball with a shade, two eyes and a mouth, on nothing."""
    rows = []
    for y in range(h):
        row = []
        for x in range(w):
            u, v = (x + 0.5) / w * 2 - 1, (y + 0.5) / h * 2 - 1
            d = (u * u + v * v) ** 0.5
            alpha = max(0.0, min(1.0, (0.94 - d) * w / 2 + 0.5))
            shade = max(0.0, min(1.0, 0.5 + 0.5 * (u * 0.4 + v * 0.8)))
            colour = [255 - 20 * shade, 214 - 90 * shade, 70 - 50 * shade]
            eye = min(((u - s * 0.33) / 0.11) ** 2 + ((v + 0.2) / 0.17) ** 2 for s in (-1, 1)) ** 0.5
            mouth = max(abs((u * u + (v - 0.05) ** 2) ** 0.5 - 0.52) / 0.07, (0.25 - v) / 0.1)
            for part, tint in ((eye, (80, 50, 20)), (mouth, (150, 40, 40))):
                k = max(0.0, min(1.0, (1 - part) * 4 + 0.5))
                colour = [c * (1 - k) + t * k for c, t in zip(colour, tint)]
            row.append((*(int(c + 0.5) for c in colour), int(alpha * 255 + 0.5)))
        rows.append(row)
    return rows


def pictures(name):
    """For each strike the two pictures as rows of RGBA."""
    return [{"noise": noise(w, h, f"second {name} {ppem}"), "face": face(w, h)} for ppem, w, h, *_ in FONTS[name]]


def png(rows):
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    raw = b"".join(b"\0" + bytes(v for p in row for v in p) for row in rows)
    head = struct.pack(">IIBBBBB", len(rows[0]), len(rows), 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def tables(name):
    strikes = FONTS[name]
    data, sizes, lists = struct.pack(">HH", 3, 0), b"", b""
    for (ppem, w, h, left, top, advance), images in zip(strikes, pictures(name)):
        start, offsets, blob = len(data), [0], b""
        for kind in CHARACTERS:
            file = png(images[kind])
            blob += struct.pack(">BBbbBI", h, w, left, top, advance, len(file)) + file
            offsets.append(len(blob))
        data += blob
        part = struct.pack(">HHI", 1, 17, start) + struct.pack(f">{len(offsets)}I", *offsets)
        entry = struct.pack(">HHI", 2, 3, 8) + part
        line = struct.pack(">bbB9b", top, top - h, w, *[0] * 9)
        sizes += struct.pack(">IIII", 8 + 48 * len(strikes) + len(lists), len(entry), 1, 0) + line + line
        sizes += struct.pack(">HHBBBb", 2, 3, ppem, ppem, 32, 1)
        lists += entry
    return {"CBLC": struct.pack(">HHI", 3, 0, len(strikes)) + sizes + lists, "CBDT": data}


def build(name, path):
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.ttLib.tables.DefaultTable import DefaultTable

    order = [".notdef", "space", *CHARACTERS]
    b = FontBuilder(UPM, isTTF=True)
    b.setupGlyphOrder(order)
    b.setupCharacterMap({0x20: "space", **{c: n for n, c in CHARACTERS.items()}})
    b.setupGlyf({n: TTGlyphPen(None).glyph() for n in order})
    b.setupHorizontalMetrics({n: (2550, 0) for n in order})
    b.setupHorizontalHeader(ascent=ASCENT, descent=-DESCENT)
    b.setupNameTable({"familyName": f"Pictures {name}", "styleName": "Regular"})
    b.setupOS2(sTypoAscender=ASCENT, sTypoDescender=-DESCENT, sTypoLineGap=0, usWinAscent=ASCENT, usWinDescent=DESCENT)
    b.setupPost()
    for tag, content in tables(name).items():
        table = DefaultTable(tag)
        table.data = content
        b.font[tag] = table
    b.save(path)


if __name__ == "__main__":
    for font in FONTS:
        build(font, f"{sys.argv[1]}/{font}.ttf")
