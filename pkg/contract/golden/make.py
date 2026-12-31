"""Writes the golden files from the documents in docs/contracts, without using the Blood code.

Run it from any folder: python3 make.py. It needs only the Python standard library.
The Blood tests build the same values and compare the bytes.
"""

import hashlib
import json
import pathlib
import struct

HERE = pathlib.Path(__file__).parent


def u8(x): return struct.pack("<B", x)
def u16(x): return struct.pack("<H", x)
def u32(x): return struct.pack("<I", x)
def f32(*xs): return b"".join(struct.pack("<f", x) for x in xs)
def f64(x): return struct.pack("<d", x)
def text(s): return u32(len(s.encode())) + s.encode()
def records(items): return u32(len(items)) + b"".join(items)


def message(magic, body):
    return magic + u16(0) + u16(0) + u32(12 + len(body)) + body


def scene():
    def create(node, tag, line, column):
        return u16(1) + u32(node) + text(tag) + u8(1) + text("src/Title.tsx") + u32(line) + u32(column)

    def insert(node, parent, before): return u16(3) + u32(node) + u32(parent) + u32(before)
    def style(node, name, value): return u16(34) + u32(node) + text(name) + text(value)

    ops = [
        create(1, "div", 8, 5),
        u16(33) + u32(1) + text("card"),
        style(1, "opacity", "0.5"),
        style(1, "transform", "translateY(12px)"),
        create(2, "h1", 9, 7),
        u16(2) + u32(3) + text("Héllo 👋"),
        insert(3, 2, 0),
        insert(2, 1, 0),
        u16(1) + u32(4) + text("img") + u8(0),
        u16(36) + u32(4) + text("src") + text("public/logo.png"),
        u16(36) + u32(4) + text("alt") + text(""),
        insert(4, 1, 2),
        insert(1, 0, 0),
        u16(32) + u32(3) + text("Hello"),
        u16(35) + u32(1) + text("transform"),
        u16(37) + u32(4) + text("alt"),
        insert(2, 1, 4),
        u16(38) + u32(2) + u8(1) + text("src/Title.tsx") + u32(11) + u32(7),
        u16(4) + u32(4),
    ]
    audio = [
        text("music") + text("public/music.wav") + u32(30) + f64(0.8) + f64(1.0) + u8(0) + u8(1) + u32(15) + u8(1) + u32(315),
        text("click") + text("public/click.wav") + u32(0) + f64(1.0) + f64(1.5) + u8(1) + u8(0) + u32(0) + u8(0),
    ]
    return message(b"BVSO", u32(30) + records(ops) + records(audio))


def color(r, g, b, a=1.0):
    return f32(r / 255 * a, g / 255 * a, b / 255 * a, a)


def display():
    def shape(x, y, w, h, radius): return f32(x, y, w, h) + f32(*[radius] * 8)
    resources = [
        u8(1) + u32(0) + hashlib.sha256(b"logo").digest(),
        u8(2) + u32(0) + hashlib.sha256(b"font").digest(),
    ]
    stops = [f32(0) + color(30, 41, 59), f32(1) + color(15, 23, 42)]
    glyphs = [u32(43) + f32(0, 0), u32(72) + f32(46.25, 0)]
    # A square with a hole, then every kind of segment, and one that is not closed.
    badge = [
        u8(1) + f32(864, 212), u8(2) + f32(928, 212), u8(2) + f32(928, 276), u8(2) + f32(864, 276), u8(6),
        u8(1) + f32(880, 228), u8(3) + f32(896, 220, 912, 228), u8(4) + f32(920, 240, 920, 248, 912, 260),
        u8(5) + f32(880, 260, 880, 244, 0.75),
    ]
    solid = u8(1) + color(56, 189, 248)
    card = shape(320, 180, 640, 360, 24)
    commands = [
        u16(32) + f32(0, 0, 1280, 720) + color(15, 23, 42),
        u16(5) + f32(0.5),
        u16(1) + f32(1, 0, 0, 1, 0, 12) + u8(0),
        u16(35) + card + f32(0, 20) + f32(60) + f32(-4) + color(0, 0, 0, 0.5) + u8(1),
        u16(34) + card + f32(320, 180) + f32(320, 540) + records(stops),
        u16(3) + card,
        u16(128) + records([u8(3) + f32(0.5), u8(1) + f32(1.25), u8(2) + f32(0.75),
            u8(4) + f32(2.5), u8(5) + f32(-1.5, 4, 3) + color(0, 0, 0, 0.5)]),
        u16(64) + u32(0) + f32(0, 0, 256, 256) + f32(352, 212, 64, 64),
        u16(129),
        u16(65) + u32(0) + f32(340, 460, 24, 24) + f32(352, 460, 576, 24) + u8(1) + u8(0),
        u16(4),
        u16(130),
        u16(32) + f32(352, 500, 288, 8) + color(0, 0, 0, 0.5),
        u16(131),
        u16(33) + shape(352, 500, 576, 8, 4) + color(56, 189, 248),
        u16(132),
        u16(133) + shape(700, 420, 200, 80, 12) + records([u8(4) + f32(8), u8(3) + f32(1.5)]) + f32(0.75),
        u16(33) + shape(700, 420, 200, 80, 12) + color(255, 255, 255, 0.25),
        u16(134),
        u16(66) + f32(352, 516, 12, 8.5) + f32(352, 516, 288, 17),
        u16(32) + f32(352, 516, 6, 8.5) + color(56, 189, 248),
        u16(67),
        u16(9) + shape(700.5, 520.25, 199.5, 40.25, 20),
        u16(32) + f32(700, 520, 200, 80) + color(255, 255, 255, 0.25),
        u16(10),
        u16(13) + records(badge) + u8(2),
        u16(32) + f32(864, 212, 64, 64) + color(255, 255, 255, 0.25),
        u16(10),
        u16(11) + f32(960, 520, 120, 40) + u8(1),
        u16(12),
        u16(11) + f32(960, 570, 120.5, 40) + u8(2),
        u16(11) + f32(960, 580, 20, 0) + u8(3),
        u16(12),
        u16(12),
        u16(14) + u8(1) + f32(0.75),
        u16(14) + u8(2) + f32(1),
        u16(32) + f32(960, 520, 120, 40) + color(255, 255, 255, 0.25),
        u16(15),
        u16(15),
        u16(36) + card + shape(322, 182, 636, 356, 22) + color(56, 189, 248, 0.5),
        u16(37) + records(badge) + u8(2) + u8(1) + u8(2) + f32(864, 212, 928, 276) + u8(2) + u8(1)
        + records([f32(0.25, 1, 0.5, 0, 0.5), f32(1, 0, 0.25, 1, 1)]),
        u16(37) + records(badge) + u8(1) + u8(1) + u8(3) + f32(880, 228, 2, 896, 244, 32)
        + f32(1, 0.25, -0.5, 1.5, 6, -7) + u8(3) + u8(2) + records([f32(0, 1, 1, 1, 0), f32(0.75, 0, 0, 0, 1)]),
        u16(38) + records([u8(1) + f32(352, 300), u8(2) + f32(400, 300)]) + f32(4) + u8(2) + u8(1) + f32(10)
        + records([f32(8), f32(4.5)]) + f32(2) + u8(0) + solid,
        # Colours outside of sRGB, mixed in oklab as in CSS and as in SVG.
        u16(39) + card + u8(2) + f32(320, 180, 960, 180) + u8(1) + u8(3)
        + records([f32(0, 0.5, -0.25, 0.125, 1), f32(1, 1.25, 0, 0, 0.5)]),
        u16(39) + shape(352, 500, 576, 8, 4) + u8(2) + f32(352, 500, 352, 508) + u8(1) + u8(4)
        + records([f32(0, 0, 0, 0, 1), f32(0.5, 1, 0.25, -0.5, 0)]),
        # Dots in a grid that begins above and left of the box, in a group.
        u16(8),
        u16(40) + f32(320, 180, 640, 360) + f32(312, 176, 24, 16) + u8(1) + u8(1) + u8(3) + f32(324, 184, 0, 324, 184, 2)
        + f32(1, 0, 0, 1, 0, 0) + u8(1) + u8(2) + records([f32(0, 1, 1, 1, 1), f32(1, 1, 1, 1, 1), f32(1, 0, 0, 0, 0)]),
        u16(6),
        u16(1) + f32(1.25, 0, 0, 1.25, 352, 400) + u8(1),
        u16(96) + u32(1) + f32(64) + color(255, 255, 255) + records(glyphs),
        u16(2),
        u16(2),
        u16(6),
    ]
    head = u32(1280) + u32(720) + u8(1) + u8(1) + u16(0)
    return message(b"BVDL", head + records(resources) + records(commands))


DIAGNOSTICS = [
    {
        "code": "BV2001",
        "severity": "error",
        "feature": "mix-blend-mode",
        "message": "this CSS property is not supported",
        "source": {"file": "src/Title.tsx", "line": 12, "column": 5},
        "fix": "Remove it, or blend the layers in an image.",
    },
    {
        "code": "BV2001",
        "severity": "warning",
        "feature": "cursor",
        "message": "this CSS property is not supported",
        "source": None,
        "fix": "",
    },
    {
        "code": "BV9000",
        "severity": "error",
        "feature": "h\u00e9 \U0001f44b",
        "message": "\"quotes\" \\ / \b\t\n\f\r\x00\x1f\x7f\u2028",
        "source": None,
        "fix": "",
    },
]


def write_json(name, value):
    line = json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    (HERE / name).write_bytes(line.encode())


def bundle():
    def file(path, data):
        return {"path": path, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}

    return {
        "version": 0,
        "script": file("bundle.js", b"script"),
        "source_map": file("bundle.js.map", b"map"),
        "stylesheets": [{"file": file("styles/0.css", b"css"), "source_map": file("styles/0.css.map", b"css map")}],
        "assets": [
            {"url": "public/logo.png", "file": file("assets/logo.png", b"logo")},
            {"url": "public/t\u00eftle.woff2", "file": file("assets/title.woff2", b"font")},
        ],
    }


def main():
    (HERE / "scene.bin").write_bytes(scene())
    (HERE / "display.bin").write_bytes(display())
    write_json("bundle.json", bundle())
    write_json("diagnostics.json", {"version": 0, "diagnostics": DIAGNOSTICS})
    (HERE / "diagnostics.txt").write_bytes((
        "src/Title.tsx:12:5: error[BV2001]: mix-blend-mode: this CSS property is not supported\n"
        "  fix: Remove it, or blend the layers in an image.\n"
        "warning[BV2001]: cursor: this CSS property is not supported\n"
        "error[BV9000]: h\u00e9 \U0001f44b: \"quotes\" \\ / " + " " * 8 + "\u2028\n"
    ).encode())


if __name__ == "__main__":
    main()
