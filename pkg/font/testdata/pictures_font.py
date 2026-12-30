"""Builds small fonts for `capture_pictures.mjs`, `capture_rows.mjs` and `capture_signs.mjs`: with colour pictures (CBDT and
CBLC), and "plain" with outlines.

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
# For the rows: noise with opaque, clear and partly transparent pixels.
MIXED = [(109, 136, 128, 0, 101, 136)]
CHARACTERS = {"noise": 0x1F600, "face": 0x1F44B}
# Characters that Unicode shows as text unless U+FE0F follows.
SIGNS = {"check": 0x2714, "heart": 0x2764, "sun": 0x2600}
FONTS_OF_SIGNS = {"signs": [(109, 136, 128, 0, 101, 136)]}


def noise(w, h, seed):
    r = random.Random(seed)
    return [[(r.randrange(256), r.randrange(256), r.randrange(256), 255) for _ in range(w)] for _ in range(h)]


def mixed(w, h, seed):
    """Noise in blocks of 9 pixels, each of them opaque, clear, of one alpha, or of any alpha for each pixel."""
    r = random.Random(seed)
    kinds = [[r.choice(["opaque", "opaque", "clear", "even", "any"]) for _ in range(w // 9 + 1)] for _ in range(h // 9 + 1)]
    alpha = {"opaque": lambda: 255, "clear": lambda: 0, "even": lambda: 120, "any": lambda: r.randrange(256)}
    return [[(r.randrange(256), r.randrange(256), r.randrange(256), alpha[kinds[y // 9][x // 9]]()) for x in range(w)] for y in range(h)]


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


def tables(name, strikes, drawn):
    data, sizes, lists = struct.pack(">HH", 3, 0), b"", b""
    for (ppem, w, h, left, top, advance), images in zip(strikes, drawn):
        start, offsets, blob = len(data), [0], b""
        for kind in images:
            file = png(images[kind])
            blob += struct.pack(">BBbbBI", h, w, left, top, advance, len(file)) + file
            offsets.append(len(blob))
        data += blob
        part = struct.pack(">HHI", 1, 17, start) + struct.pack(f">{len(offsets)}I", *offsets)
        entry = struct.pack(">HHI", 2, 1 + len(images), 8) + part
        line = struct.pack(">bbB9b", top, top - h, w, *[0] * 9)
        sizes += struct.pack(">IIII", 8 + 48 * len(strikes) + len(lists), len(entry), 1, 0) + line + line
        sizes += struct.pack(">HHBBBb", 2, 1 + len(images), ppem, ppem, 32, 1)
        lists += entry
    return {"CBLC": struct.pack(">HHI", 3, 0, len(strikes)) + sizes + lists, "CBDT": data}


def box(pen):
    pen.moveTo((200, 0))
    for at in ((200, 1200), (1400, 1200), (1400, 0)):
        pen.lineTo(at)
    pen.closePath()
    return pen.glyph()


def build(name, path, characters, strikes=(), drawn=()):
    """With `strikes` the characters are pictures, and without them they are boxes with an outline."""
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.ttLib.tables.DefaultTable import DefaultTable

    order = [".notdef", "space", *characters]
    b = FontBuilder(UPM, isTTF=True)
    b.setupGlyphOrder(order)
    b.setupCharacterMap({0x20: "space", **{c: n for n, c in characters.items()}})
    b.setupGlyf({n: TTGlyphPen(None).glyph() if strikes or n not in characters else box(TTGlyphPen(None)) for n in order})
    b.setupHorizontalMetrics({n: (2550 if strikes else 1600, 0) for n in order})
    b.setupHorizontalHeader(ascent=ASCENT, descent=-DESCENT)
    b.setupNameTable({"familyName": f"Pictures {name}", "styleName": "Regular"})
    b.setupOS2(sTypoAscender=ASCENT, sTypoDescender=-DESCENT, sTypoLineGap=0, usWinAscent=ASCENT, usWinDescent=DESCENT)
    b.setupPost()
    for tag, content in (tables(name, strikes, drawn) if strikes else {}).items():
        table = DefaultTable(tag)
        table.data = content
        b.font[tag] = table
    b.save(path)


if __name__ == "__main__":
    for font, strikes in FONTS.items():
        build(font, f"{sys.argv[1]}/{font}.ttf", CHARACTERS, strikes, pictures(font))
    # The same pictures for letters. Our painter draws `rows_cases.json` with it, because it does not take emoji yet.
    drawn = [{"noise": mixed(w, h, f"mixed {ppem}"), "face": face(w, h)} for ppem, w, h, *_ in MIXED]
    build("mixed", f"{sys.argv[1]}/mixed.ttf", CHARACTERS, MIXED, drawn)
    build("letters", f"{sys.argv[1]}/letters.ttf", {"noise": ord("X"), "face": ord("Y")}, MIXED, drawn)
    for font, strikes in FONTS_OF_SIGNS.items():
        build(font, f"{sys.argv[1]}/{font}.ttf", SIGNS, strikes, [{kind: noise(w, h, f"{kind} {ppem}") for kind in SIGNS} for ppem, w, h, *_ in strikes])
    build("plain", f"{sys.argv[1]}/plain.ttf", SIGNS)
