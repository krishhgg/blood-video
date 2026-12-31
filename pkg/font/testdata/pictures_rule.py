"""The rule for colour pictures of glyphs, and the comparison with a recording.

  pictures_rule.py ties            writes pictures_ties.tsv, from arithmetic alone
  pictures_rule.py judge FOLDER    compares the recording of capture_pictures.mjs in FOLDER
  pictures_rule.py sheet FOLDER    writes the files glyph-picture* of pkg/draw/testdata from that recording

Origin of the rule: the numbers of letters in docs/fonts.md (matrix, size, origin) and of images in
docs/contracts/display-list.md, "Scaling images", and our own recordings for the rest. A first recording on
Linux x86-64 refuted an earlier version (100 of 147 pictures met the line) and was used to correct it:
- exact weights for turned and slanted pictures: "Scaling images", step 7, "All others", and that recording;
- the size, cut to two decimals in 32 bits and not to 1/64 px: `page_size`, docs/fonts.md, and that recording;
- the level from sides that are not rounded, for a stretch from the mean scale: that recording alone;
- whole pixels for the origin of a box with a transform: that recording and one on arm64.

The line, fixed before the second recording. A picture meets it with an SSIM of at least 0.99, and outside of
the ties no pixel more than 8 of 255 off and 99% at most 1 off. Turned and stretched pictures, which would be
drawn with a warning, only need an SSIM of at least 0.985. In each group of GROUPS 95% of the pictures have to
meet it, and none may have an SSIM below 0.985 once the ties are left out. A group that misses becomes an error
by name. If "upright" misses, the whole rule does.
"""
import json
import math
import pathlib
import sys

import numpy as np

import pictures_font

HERE = pathlib.Path(__file__).parent
CASES = json.loads((HERE / "pictures_cases.json").read_text())
SIDE = 640
WHITE = 255.0
# A place this near to a sixteenth counts as on it, in sixteenths. The same for an edge, in pixels.
ON = 0.002
GROUPS = {
    "upright": "upright", "scaled": "scaled", "quarter": "mirrored and quarter turns", "italic": "italic",
    "opacity": "effects", "colour": "effects", "bold": "effects", "shadow": "effects", "turned": "turned", "stretched": "stretched",
}
PICTURES = {name: pictures_font.pictures(name) for name in pictures_font.FONTS}


def halves_up(v):
    return np.floor(v + 0.5)


def f32(v):
    return np.asarray(v, dtype=np.float32).astype(float)


def page_size(size):
    """As `page_size` in shape.blood: cut to two decimals, in 32 bits."""
    return float(f32(math.floor(f32(f32(size) * 100)) / 100))


def halve(a):
    """Both sides become floor(n / 2), and 1 stays 1. Weights 1, 1 or, for an odd side, 1, 2, 1; rounded down once."""
    total = 1
    for axis in (0, 1):
        a = np.moveaxis(a, axis, 0)
        n = len(a)
        if n > 1 and n % 2 == 0:
            a, total = a[0::2] + a[1::2], total * 2
        elif n > 1:
            a, total = a[0:-2:2] + 2 * a[1:-1:2] + a[2::2], total * 4
        a = np.moveaxis(a, 0, axis)
    return a // total


def matrix(css):
    m = np.eye(2)
    if "italic" in css:
        return np.array([[1, -0.25], [0, 1]])
    if "transform:" in css:
        name, rest = css.split("transform:")[1].split("(")
        n = [float(v.replace("deg", "")) for v in rest.rstrip(")").split(",")]
        t = math.radians(n[0])
        m = np.array({
            "scale": [[n[0], 0], [0, n[-1]]], "scaleX": [[n[0], 0], [0, 1]], "scaleY": [[1, 0], [0, n[0]]],
            "rotate": [[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]],
            "skewX": [[1, math.tan(t)], [0, 1]], "skewY": [[1, 0], [math.tan(t), 1]],
        }[name])
    return np.floor(m * 1024 + 0.5) / 1024


def draw(case, picture=None, moved=(0, 0)):
    """Premultiplied colour and alpha of the page, and the pixels that lie on a step."""
    m = matrix(case["css"])
    # The size alone picks the strike, and the transform makes it larger or smaller.
    up = abs(np.linalg.det(m)) / math.hypot(m[0, 0], m[1, 0])
    size = page_size(case["size"]) * up
    strikes = pictures_font.FONTS[case["font"]]
    n = next((i for i, s in enumerate(strikes) if s[0] >= size), len(strikes) - 1)
    ppem, w, h, left, top, _ = strikes[n]
    a = np.array(PICTURES[case["font"]][n][picture or case["picture"]], dtype=int)
    a[..., :3] = (a[..., :3] * a[..., 3:] + 127) // 255
    scale = size / ppem
    mean = page_size(case["size"]) * math.sqrt(abs(np.linalg.det(m))) / ppem
    want = w * mean, h * mean
    level = 0
    while level < 7 and -(-w // 2 ** (level + 1)) >= want[0] and -(-h // 2 ** (level + 1)) >= want[1]:
        level += 1
        a = halve(a)
    ch, cw = a.shape[:2]
    # A box with a transform begins on whole pixels, before the transform. Else, or if the transform only
    # changes the height, the text begins on a quarter pixel across and on a whole pixel down.
    fine = 1 if "transform:" in case["css"] and (m[0, 0] != 1 or m[0, 1] != 0 or m[1, 0] != 0) else 4
    ox, oy = halves_up((case["x"] + moved[0]) * fine) / fine, halves_up(case["y"] + moved[1])
    back = np.linalg.inv(m / up * scale)
    y, x = np.mgrid[0:SIDE, 0:SIDE] + 0.5
    u = back[0, 0] * (x - ox) + back[0, 1] * (y - oy) - left
    v = back[1, 0] * (x - ox) + back[1, 1] * (y - oy) + top
    inside = (u >= 0) & (u < w) & (v >= 0) & (v < h)
    if m[0, 1] == 0 and m[1, 0] == 0:
        # The box of an upright picture goes to whole pixels, halves up.
        across, down = m[0, 0] / up * scale, m[1, 1] / up * scale
        x0, x1 = sorted((ox + left * across, ox + (left + w) * across))
        y0, y1 = sorted((oy - top * down, oy - (top - h) * down))
        inside = (x > halves_up(x0)) & (x < halves_up(x1)) & (y > halves_up(y0)) & (y < halves_up(y1))
    edge = np.zeros_like(inside)
    for place, side in ((u, w), (v, h)):
        for end in (0, side):
            edge |= abs(place - end) * scale < ON
    near = (u > -1) & (u < w + 1) & (v > -1) & (v < h + 1)
    u16, v16 = (np.clip(p * c / side - 0.5, 0, c - 1) * 16 for p, c, side in ((u, cw, w), (v, ch, h)))
    held = lambda p, c, side: (p * c / side - 0.5 < 0) | (p * c / side - 0.5 > c - 1)
    ties = edge & near
    for sixteenths, stays in ((u16, held(u, cw, w)), (v16, held(v, ch, h))):
        ties |= inside & ~stays & (abs(sixteenths - halves_up(sixteenths)) < ON)
    upright = m[0, 1] == 0 and m[1, 0] == 0
    if upright:
        # Weights in sixteenths, rounded down, and the sum is rounded down. The places are those of step 7 of
        # "Scaling images" in docs/contracts/display-list.md, in 32 bits.
        across, down = m[0, 0] / up * scale, m[1, 1] / up * scale
        p, q = f32(f32(1 / across) * (cw / w)), f32(f32(1 / down) * (ch / h))
        eu = f32(f32(-(ox + left * across) * f32(1 / across)) * (cw / w))
        ev = f32(f32(-(oy - top * down) * f32(1 / down)) * (ch / h))
        first = np.where(inside.any(0))[0][0]
        columns = f32(f32(p * (first + 0.5)) + eu) + p * (np.arange(SIDE) - first) - 0.5
        lines = f32(f32(q * (np.arange(SIDE) + 0.5)) + ev) - 0.5
        u16 = np.floor(np.clip(columns, 0, cw - 1) * 16)[None, :] + np.zeros_like(u)
        v16 = np.floor(np.clip(lines, 0, ch - 1) * 16)[:, None] + np.zeros_like(v)
    else:
        # Exact weights, and the sum is rounded to the nearest number.
        ties = edge & near
    x0, y0 = (u16 // 16).astype(int), (v16 // 16).astype(int)
    p, q = (u16 % 16)[..., None], (v16 % 16)[..., None]
    x1, y1 = np.minimum(x0 + 1, cw - 1), np.minimum(y0 + 1, ch - 1)
    mix = (16 - p) * (16 - q) * a[y0, x0] + p * (16 - q) * a[y0, x1] + (16 - p) * q * a[y1, x0] + p * q * a[y1, x1]
    mix = np.floor(mix / 256 + (0 if upright else 0.5))
    return np.where(inside[..., None], mix, 0), ties, inside


def page(case):
    glyph, ties, inside = draw(case)
    css, alpha = case["css"], 1.0
    back = np.full((SIDE, SIDE, 3), WHITE)
    if "text-shadow" in css:
        shadow, more, _ = draw(case, moved=(7, 4))
        part = shadow[..., 3:] / 255
        back = halves_up(back * (1 - part) + np.array([200, 0, 90]) * part)
        ties = ties | more
        inside = inside | (shadow[..., 3] > 0)
    if "opacity" in css:
        alpha = 153 / 255
    if "rgba" in css:
        alpha = 102 / 255
    return halves_up(back * (1 - glyph[..., 3:] / 255 * alpha) + glyph[..., :3] * alpha), ties, inside


def window(inside):
    ys, xs = np.where(inside)
    return slice(max(ys.min() - 6, 0), ys.max() + 7), slice(max(xs.min() - 6, 0), xs.max() + 7)


def ssim(a, b):
    """The usual formula on grey, Gaussian window of 11 pixels with sigma 1.5, mean over the window."""
    grey = lambda i: i @ np.array([0.299, 0.587, 0.114])
    k = np.exp(-np.arange(-5, 6) ** 2 / 4.5)
    k /= k.sum()
    soft = lambda i: np.apply_along_axis(np.convolve, 0, np.apply_along_axis(np.convolve, 1, i, k, "valid"), k, "valid")
    a, b = grey(a), grey(b)
    ma, mb = soft(a), soft(b)
    va, vb, both = soft(a * a) - ma * ma, soft(b * b) - mb * mb, soft(a * b) - ma * mb
    c1, c2 = 6.5025, 58.5225
    return float((((2 * ma * mb + c1) * (2 * both + c2)) / ((ma * ma + mb * mb + c1) * (va + vb + c2))).mean())


def tie_rows():
    for n, case in enumerate(CASES):
        if case["group"] != "judged":
            continue
        _, ties, inside = page(case)
        columns = [int(i) for i in np.where((ties & inside).sum(0) >= 0.9 * np.maximum(inside.sum(0), 1))[0] if inside[:, i].any()]
        rows = [int(i) for i in np.where((ties & inside).sum(1) >= 0.9 * np.maximum(inside.sum(1), 1))[0] if inside[i].any()]
        yield n, int(ties.sum()), int(inside.sum()), columns, rows


def judge(folder):
    from PIL import Image

    recorded = json.loads((pathlib.Path(folder) / "rows.json").read_text())
    print({k: recorded["environment"][k] for k in ("arch", "browser", "linux")})
    listed = {int(r[0]): (int(r[1]), int(r[2])) for r in (line.split("\t") for line in (HERE / "pictures_ties.tsv").read_text().splitlines()[1:])}
    kinds = {}
    for n, case in enumerate(CASES):
        left, base, _ = recorded["rows"][n]
        assert abs(left - case["x"]) < 0.02 and abs(base - case["y"]) < 0.02, (n, left, base, case["x"], case["y"])
        real = np.asarray(Image.open(f"{folder}/{n}.png").convert("RGB")).astype(float)
        ours, ties, inside = page(case)
        off = abs(ours - real).max(2)
        assert listed[n] == (int(ties.sum()), int(inside.sum())), n
        area = window(inside)
        without = np.where(ties[..., None], real, ours)
        free = off[~ties & (inside | (off > 0))]
        k = kinds.setdefault(GROUPS[case["kind"]], [])
        k.append(dict(
            n=n, size=case["size"], css=case["css"], picture=case["picture"], font=case["font"], kind=case["kind"], ssim=ssim(ours[area], real[area]), free_ssim=ssim(without[area], real[area]),
            worst=free.max(initial=0), near=float((free <= 1).mean()) if len(free) else 1.0,
            tied=float(ties.sum() / inside.sum()), tie_worst=off[ties].max(initial=0), tie_4=float((off[ties] >= 4).sum() / inside.sum()),
        ))
    for group, rows in kinds.items():
        # Turned and stretched pictures are drawn with a warning, and only have to be alike.
        alike = group in ("turned", "stretched")
        good = [r for r in rows if r["ssim"] >= (0.985 if alike else 0.99) and (alike or (r["worst"] <= 8 and r["near"] >= 0.99))]
        lowest = min(r["free_ssim"] for r in rows)
        holds = len(good) >= 0.95 * len(rows) and lowest >= 0.985
        print(f"{group}: {'HOLDS' if holds else 'MISSES'}, {len(good)} of {len(rows)} meet the line; lowest SSIM {min(r['ssim'] for r in rows):.4f}, without ties {lowest:.4f}; worst pixel {max(r['worst'] for r in rows):.0f}; ties: share {sum(r['tied'] for r in rows) / len(rows):.3f}, worst {max(r['tie_worst'] for r in rows):.0f}")
        for r in rows:
            if r not in good or r["tie_worst"] > 8:
                print("  ", r["n"], r["picture"], r["font"], r["size"], r["css"], f"ssim {r['ssim']:.4f} worst {r['worst']:.0f} near {r['near']:.4f} ties {r['tied']:.3f} worst {r['tie_worst']:.0f} above 4: {r['tie_4']:.4f}")


# Cases for the test of pkg/draw. The font "two" draws all of them: its larger strike has the face of "one".
SHEET = [84, 87, 88, 50, 95, 111, 117, 143, 144, 157, 196, 208]


def sheet(folder):
    from PIL import Image

    out = HERE.parent.parent / "draw" / "testdata"
    for (ppem, *_), images in zip(pictures_font.FONTS["two"], pictures_font.pictures("two")):
        for kind, rows in images.items():
            (out / f"glyph-picture-{ppem}-{kind}.png").write_bytes(pictures_font.png(rows))
    parts, lines, row = [], ["# glyph\tsize\ta\tb\tc\td\tx\ty\topacity\talpha\tleft\ttop\twidth\theight\trow"], 0
    for n in SHEET:
        case = CASES[n]
        down, across = window(draw(case)[2])
        part = Image.open(f"{folder}/{n}.png").convert("RGB").crop((across.start, down.start, across.stop, down.stop))
        css, m = case["css"], matrix(case["css"])
        fine = 1 if "transform:" in css and (m[0, 0] != 1 or m[0, 1] != 0 or m[1, 0] != 0) else 4
        x = case["x"] if fine == 4 else math.floor(case["x"] + 0.5)
        numbers = [m[0, 0], m[1, 0], m[0, 1], m[1, 1], x, math.floor(case["y"] + 0.5), 0.6 if "opacity" in css else 1, 0.4 if "rgba" in css else 1]
        lines.append("\t".join(str(v) for v in [2 if case["picture"] == "noise" else 3, page_size(case["size"]), *map(float, numbers), across.start, down.start, *part.size, row]))
        parts.append((part, row))
        row += part.size[1]
    whole = Image.new("RGB", (max(p.size[0] for p, _ in parts), row), "white")
    for part, at in parts:
        whole.paste(part, (0, at))
    whole.save(out / "glyph-pictures.png", optimize=True)
    (out / "glyph-pictures.tsv").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    if sys.argv[1] == "ties":
        lines = ["case\ttied pixels\tpixels\tcolumns\trows"]
        lines += ["\t".join([str(n), str(t), str(a), ",".join(map(str, c)), ",".join(map(str, r))]) for n, t, a, c, r in tie_rows()]
        (HERE / "pictures_ties.tsv").write_text("\n".join(lines) + "\n")
        print(len(lines) - 1, "cases")
    else:
        {"judge": judge, "sheet": sheet}[sys.argv[1]](sys.argv[2])
