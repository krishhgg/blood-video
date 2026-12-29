"""Writes the pictures in files/. Needs Python with Pillow, NumPy and simplejpeg.

    python3 pkg/picture/testdata/make_files.py

Then record how Chromium shows them with capture_files.mjs.
"""

import io
import pathlib
import struct
import zlib

import numpy as np
import simplejpeg
from PIL import Image, ImageCms

OUT = pathlib.Path(__file__).parent / "files"
OUT.mkdir(exist_ok=True)
for old in OUT.iterdir():
    old.unlink()
random = np.random.default_rng(5)


def scene(w, h):
    """Slopes, hard edges, thin lines and noise."""
    y, x = np.mgrid[0:h, 0:w].astype(float)
    a = np.zeros((h, w, 3))
    a[..., 0], a[..., 1], a[..., 2] = 255 * x / w, 128 + 100 * np.sin(x / 9) * np.cos(y / 13), 255 * y / h
    a[(x - w * 0.35) ** 2 + (y - h * 0.5) ** 2 < (h * 0.3) ** 2] = [230, 40, 30]
    a[(x > w * 0.6) & (x < w * 0.85) & (y > h * 0.2) & (y < h * 0.7)] = [20, 60, 220]
    a[(x + y) % 17 < 2] = [250, 250, 240]
    a[int(h * 0.8):] += random.normal(0, 25, (h - int(h * 0.8), w, 1))
    return np.clip(a, 0, 255).astype(np.uint8)


# Profiles: sRGB, and the same with red and blue exchanged, which no reader can overlook.
SRGB = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
SRGB = SRGB[:24] + struct.pack(">6H", 2026, 1, 1, 0, 0, 0) + SRGB[36:]  # not the time of today


def tag(name):
    for i in range(struct.unpack(">I", SRGB[128:132])[0]):
        found, at, size = struct.unpack(">4sII", SRGB[132 + 12 * i:144 + 12 * i])
        if found == name:
            return at, size


def with_colors(red, blue):
    p = bytearray(SRGB)
    (a, n), (b, _) = tag(b"rXYZ"), tag(b"bXYZ")
    p[a:a + n], p[b:b + n] = red, blue
    return bytes(p)


(RED, N), (BLUE, _) = tag(b"rXYZ"), tag(b"bXYZ")
SWAPPED = with_colors(SRGB[BLUE:BLUE + N], SRGB[RED:RED + N])


def with_tables():
    """sRGB as most programs write it: each curve is a table of 1,024 numbers."""
    v = np.arange(1024) / 1023
    light = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    curve = struct.pack(">4sII", b"curv", 0, 1024) + np.round(light * 65535).astype(">u2").tobytes()
    p = bytearray(SRGB)
    for i in range(struct.unpack(">I", SRGB[128:132])[0]):
        if SRGB[132 + 12 * i:136 + 12 * i] in (b"rTRC", b"gTRC", b"bTRC"):
            p[136 + 12 * i:144 + 12 * i] = struct.pack(">II", len(SRGB), len(curve))
    p[0:4] = struct.pack(">I", len(p) + len(curve))
    return bytes(p) + curve


def exif(turn, order=b"MM"):
    e = ">" if order == b"MM" else "<"
    return order + struct.pack(e + "HIHHHIHHI", 42, 8, 1, 0x112, 3, 1, turn, 0, 0)


# JPEG
FULL, ODD = Image.fromarray(scene(64, 48)), Image.fromarray(scene(57, 43))


def sampling(b):
    """What the file's frame header says: across and down for each channel."""
    at = 2
    while b[at + 1] not in (0xC0, 0xC2):
        at += 2 + struct.unpack(">H", b[at + 2:at + 4])[0]
    return [(b[at + 11 + 3 * i] >> 4, b[at + 11 + 3 * i] & 15) for i in range(b[at + 9])]


SAMPLING = {"444": (1, 1), "422": (2, 1), "420": (2, 2), "440": (1, 2), "411": (4, 1)}


def write_jpeg(name, b):
    # Some encoders write another kind than the one asked for.
    for kind, first in SAMPLING.items():
        assert not name.startswith(kind) or sampling(b) == [first, (1, 1), (1, 1)], name
    (OUT / f"{name}.jpg").write_bytes(b)


def jpeg(name, picture, *segments, **options):
    b = io.BytesIO()
    picture.save(b, "JPEG", **({"quality": 85} | options))
    b = b.getvalue()
    parts = b"".join(b"\xff" + bytes([code]) + struct.pack(">H", len(data) + 2) + data for code, data in segments)
    write_jpeg(name, b[:2] + parts + b[2:])


for s, name in ((0, "444"), (1, "422"), (2, "420")):
    jpeg(name, FULL, subsampling=s)
    jpeg(f"{name}-odd", ODD, subsampling=s)
    jpeg(f"{name}-progressive", ODD, subsampling=s, progressive=True)
jpeg("420-low", ODD, subsampling=2, quality=30)
jpeg("420-tiny", ODD.crop((20, 10, 21, 11)), subsampling=2)
jpeg("420-flat", ODD.crop((10, 10, 27, 13)), subsampling=2)
jpeg("restart", ODD, subsampling=2, restart_marker_blocks=3)
jpeg("grey", ODD.convert("L"))
jpeg("grey-progressive", ODD.convert("L"), progressive=True)
jpeg("rgb", ODD, subsampling=0, keep_rgb=True)
for s in ("440", "411"):
    for name, picture in ((s, FULL), (f"{s}-odd", ODD)):
        write_jpeg(name, simplejpeg.encode_jpeg(np.ascontiguousarray(picture), quality=85, colorsubsampling=s, fastdct=False))


def with_black(picture):
    """Four channels: those of the picture, and black ink from almost none to a lot."""
    y, x = np.mgrid[0:43, 0:57]
    return Image.fromarray(np.dstack([np.asarray(picture), 40 + 215 * y // 42 - x % 7 * 3]).astype(np.uint8), "CMYK")


jpeg("cmyk", ODD.convert("CMYK"))
jpeg("cmyk-black", with_black(ODD))
# YCCK is CMYK stored as luma and chroma. The last byte of the Adobe segment says which it is.
jpeg("ycck", with_black(ODD.convert("YCbCr")))
b = bytearray((OUT / "ycck.jpg").read_bytes())
b[b.find(b"Adobe") + 11] = 2
write_jpeg("ycck", bytes(b))
# FF 01 stands alone, without a length.
jpeg("tem", ODD, (0xE1, b"Exif\0\0" + exif(6)))
b = (OUT / "tem.jpg").read_bytes()
write_jpeg("tem", b[:2] + b"\xff\x01" + b[2:])
for turn in range(1, 10):
    jpeg(f"exif-{turn}", ODD, (0xE1, b"Exif\0\0" + exif(turn, b"II" if turn % 2 else b"MM")))
jpeg("exif-twice", ODD, (0xE1, b"Exif\0\0" + exif(6)), (0xE1, b"Exif\0\0" + exif(3)))
jpeg("exif-after-xmp", ODD, (0xE1, b"http://ns.adobe.com/xap/1.0/\0<x/>"), (0xE1, b"Exif\0\0" + exif(6)))
jpeg("exif-broken", ODD, (0xE1, b"Exif\0\0MM\0*\xff\xff\xff\xff"))


def icc(i, n, data):
    return 0xE2, b"ICC_PROFILE\0" + bytes([i, n]) + data


HALF = len(SRGB) // 2
jpeg("icc-srgb", ODD, icc(1, 1, SRGB))
jpeg("icc-srgb-in-two", ODD, icc(2, 2, SRGB[HALF:]), icc(1, 2, SRGB[:HALF]))
jpeg("icc-other", ODD, icc(1, 1, SWAPPED))
jpeg("icc-other-in-two", ODD, icc(2, 2, SWAPPED[HALF:]), icc(1, 2, SWAPPED[:HALF]))


# PNG, written by hand to reach every form.
def chunk(name, data):
    return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))


def rows(a, depth):
    for row in a:
        if depth == 16:
            yield row.astype(">u2").tobytes()
        elif depth == 8:
            yield row.astype("u1").tobytes()
        else:
            bits = (row.reshape(-1)[:, None] >> np.arange(depth - 1, -1, -1)) & 1
            yield np.packbits(bits.reshape(-1).astype("u1")).tobytes()


PASSES = ((0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2))


def png(name, a, kind, depth, before=(), after=(), interlaced=False, tail=b"", wrong=None):
    """`wrong` is the number of the chunk that gets a wrong checksum."""
    parts = [a[y::dy, x::dx] for x, y, dx, dy in PASSES] if interlaced else [a]
    raw = b"".join(b"\0" + r for p in parts if p.size for r in rows(p, depth))
    head = struct.pack(">IIBBBBB", a.shape[1], a.shape[0], depth, kind, 0, 0, interlaced)
    chunks = [(b"IHDR", head), *before, (b"IDAT", zlib.compress(raw)), *after, (b"IEND", b"")]
    written = [chunk(*c) for c in chunks]
    if wrong is not None:
        written[wrong] = written[wrong][:-1] + bytes([written[wrong][-1] ^ 1])
    (OUT / f"{name}.png").write_bytes(b"\x89PNG\r\n\x1a\n" + b"".join(written) + tail)


RGB = scene(41, 27)
GREY = RGB[..., :1]
ALPHA = (np.mgrid[0:27, 0:41][1] * 255 // 40)[..., None]
RGB16 = np.clip(RGB.astype(int) * 257 + random.integers(-200, 200, RGB.shape), 0, 65535)
ALPHA16 = np.clip(ALPHA * 257 + random.integers(-90, 90, ALPHA.shape), 0, 65535)
both = lambda a, b: np.concatenate([a, b], 2)
COLORS = random.integers(0, 256, (256, 3)).astype("u1")

png("rgb", RGB, 2, 8)
png("rgb-interlaced", RGB, 2, 8, interlaced=True)
png("rgb-interlaced-tiny", RGB[:2, :3], 2, 8, interlaced=True)
png("rgb-then-junk", RGB, 2, 8, tail=b"junk")
png("rgb-key", RGB, 2, 8, [(b"tRNS", struct.pack(">HHH", *map(int, RGB[13, 14])))])
png("rgba", both(RGB, ALPHA), 6, 8)
png("rgba-all-opaque", both(RGB, ALPHA * 0 + 255), 6, 8)
png("grey", GREY, 0, 8)
png("grey-key", GREY, 0, 8, [(b"tRNS", struct.pack(">H", int(GREY[13, 14, 0])))])
png("grey-alpha", both(GREY, ALPHA), 4, 8)
png("rgb16", RGB16, 2, 16)
png("rgb16-key", RGB16, 2, 16, [(b"tRNS", struct.pack(">HHH", *map(int, RGB16[13, 14])))])
png("rgba16", both(RGB16, ALPHA16), 6, 16)
png("rgba16-interlaced", both(RGB16, ALPHA16), 6, 16, interlaced=True)
png("grey16", RGB16[..., :1], 0, 16)
png("grey-alpha16", both(RGB16[..., :1], ALPHA16), 4, 16)
for depth in (1, 2, 4, 8):
    places = GREY.astype(int) >> (8 - depth)
    palette = (b"PLTE", COLORS[: 1 << depth].tobytes())
    png(f"palette{depth}", places, 3, depth, [palette])
    png(f"palette{depth}-interlaced", places, 3, depth, [palette], interlaced=True)
    png(f"palette{depth}-alpha", places, 3, depth, [palette, (b"tRNS", bytes([0, 128, 255, 60][: 1 << depth]))])
    if depth < 8:
        png(f"grey{depth}", places, 0, depth)
SIXTEEN = (b"PLTE", COLORS[:16].tobytes())
png("palette-all-opaque", GREY >> 4, 3, 8, [SIXTEEN, (b"tRNS", b"\xff" * 16)])
png("palette-short", GREY >> 4, 3, 8, [(b"PLTE", COLORS[:9].tobytes())])
png("palette-short4", GREY >> 4, 3, 4, [(b"PLTE", COLORS[:9].tobytes())])
png("palette-short-alpha", GREY >> 4, 3, 8, [(b"PLTE", COLORS[:9].tobytes()), (b"tRNS", bytes([100, 255, 0]))])
png("palette-short-alpha-last", GREY >> 4, 3, 8, [(b"PLTE", COLORS[:9].tobytes()), (b"tRNS", bytes([255] * 8 + [90]))])

for turn in range(1, 10):
    png(f"exif-{turn}", RGB, 2, 8, [(b"eXIf", exif(turn))])
png("exif-6-alpha", both(RGB, ALPHA), 6, 8, [(b"eXIf", exif(6))])
png("exif-6-after", RGB, 2, 8, after=[(b"eXIf", exif(6))])

gamma = lambda v: (b"gAMA", struct.pack(">I", v))
WHITE_AND_SRGB = (b"cHRM", struct.pack(">8I", 31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000))
WIDE = (b"cHRM", struct.pack(">8I", 31270, 32900, 68000, 32000, 26500, 69000, 15000, 6000))
MARK = (b"sRGB", b"\0")
profile = lambda p: (b"iCCP", b"x\0\0" + zlib.compress(p))
for v in (45000, 45455, 45500, 100000):
    png(f"gamma-{v}", RGB, 2, 8, [gamma(v)])
png("gamma-after", RGB, 2, 8, after=[gamma(100000)])
png("srgb", RGB, 2, 8, [MARK])
png("srgb-over-gamma", RGB, 2, 8, [gamma(100000), WIDE, MARK])
png("primaries", RGB, 2, 8, [WIDE])
png("primaries-gamma", RGB, 2, 8, [gamma(45455), WHITE_AND_SRGB])
png("icc-srgb", RGB, 2, 8, [profile(SRGB)])
png("icc-srgb-tables", RGB, 2, 8, [profile(with_tables())])
png("icc-srgb-over-gamma", RGB, 2, 8, [gamma(100000), profile(SRGB)])
png("icc-other", RGB, 2, 8, [profile(SWAPPED)])
png("icc-other-over-srgb", RGB, 2, 8, [MARK, profile(SWAPPED)])
png("cicp-srgb-over-icc", RGB, 2, 8, [(b"cICP", bytes([1, 13, 0, 1])), profile(SWAPPED)])
png("cicp-other", RGB, 2, 8, [(b"cICP", bytes([12, 13, 0, 1]))])

frame = lambda i: (b"fcTL", struct.pack(">IIIIIHHBB", i, 41, 27, 0, 0, 1, 10, 0, 0))
second = struct.pack(">I", 2) + zlib.compress(b"".join(b"\0" + r for r in rows(255 - RGB, 8)))
png("animated", RGB, 2, 8, [(b"acTL", struct.pack(">II", 2, 0)), frame(0)], [frame(1), (b"fdAT", second)])

# Chunks that Chromium leaves out: with a wrong checksum, of a wrong length, with an unknown value,
# or the second of its kind.
OTHER, SIX, THREE = gamma(100000), (b"eXIf", exif(6)), (b"eXIf", exif(3))
png("wrong-exif", RGB, 2, 8, [SIX], wrong=1)
png("wrong-exif-then-exif", RGB, 2, 8, [SIX, THREE], wrong=1)
png("exif-twice", RGB, 2, 8, [SIX, THREE])
png("exif-broken-then-exif", RGB, 2, 8, [(b"eXIf", b"MM\0*\xff\xff\xff\xff"), SIX])
png("wrong-icc", RGB, 2, 8, [profile(SWAPPED)], wrong=1)
png("wrong-icc-then-gamma", RGB, 2, 8, [profile(SWAPPED), OTHER], wrong=1)
png("icc-twice", RGB, 2, 8, [profile(SRGB), profile(SWAPPED)])
png("icc-other-first", RGB, 2, 8, [profile(SWAPPED), profile(SRGB)])
png("wrong-cicp", RGB, 2, 8, [(b"cICP", bytes([12, 13, 0, 1]))], wrong=1)
png("cicp-long", RGB, 2, 8, [(b"cICP", bytes([12, 13, 0, 1, 0]))])
png("cicp-twice", RGB, 2, 8, [(b"cICP", bytes([1, 13, 0, 1])), (b"cICP", bytes([12, 13, 0, 1]))])
png("wrong-gamma", RGB, 2, 8, [OTHER], wrong=1)
png("gamma-long", RGB, 2, 8, [(b"gAMA", OTHER[1] + b"\0")])
png("gamma-twice", RGB, 2, 8, [gamma(45455), OTHER])
png("gamma-other-first", RGB, 2, 8, [OTHER, gamma(45455)])
png("wrong-primaries", RGB, 2, 8, [gamma(45455), WIDE], wrong=2)
png("primaries-long", RGB, 2, 8, [gamma(45455), (b"cHRM", WIDE[1] + b"\0")])
png("srgb-3-over-gamma", RGB, 2, 8, [(b"sRGB", b"\3"), OTHER])
png("wrong-srgb-over-gamma", RGB, 2, 8, [MARK, OTHER], wrong=1)
png("srgb-4-over-gamma", RGB, 2, 8, [(b"sRGB", b"\4"), OTHER])
png("srgb-empty-over-gamma", RGB, 2, 8, [(b"sRGB", b""), OTHER])
png("srgb-long-over-gamma", RGB, 2, 8, [(b"sRGB", b"\0\0"), OTHER])
png("wrong-animation", RGB, 2, 8, [(b"acTL", struct.pack(">II", 2, 0)), frame(0)], [frame(1), (b"fdAT", second)], wrong=1)
png("wrong-text", RGB, 2, 8, [(b"tEXt", b"a\0b")], wrong=1)

FULL.save(OUT / "webp.webp")
FULL.convert("P").save(OUT / "gif.gif")
