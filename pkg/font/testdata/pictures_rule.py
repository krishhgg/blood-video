"""The rule for colour pictures of glyphs, and the comparison with a recording.

  pictures_rule.py ties            writes pictures_ties.tsv, from arithmetic alone
  pictures_rule.py judge FOLDER    compares the recording of capture_pictures.mjs in FOLDER

Origin of the rule: the numbers of letters in docs/fonts.md (matrix, size, origin) and of images in
docs/contracts/display-list.md, "Scaling images", and our own recordings on Linux arm64 for the rest.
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
PICTURES = {name: pictures_font.pictures(name) for name in pictures_font.FONTS}


def halves_up(v):
    return np.floor(v + 0.5)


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
    up = abs(np.linalg.det(m)) / math.hypot(m[0, 0], m[1, 0])
    size = math.floor(case["size"] * up * 64) / 64
    strikes = pictures_font.FONTS[case["font"]]
    n = next((i for i, s in enumerate(strikes) if s[0] >= size), len(strikes) - 1)
    ppem, w, h, left, top, _ = strikes[n]
    a = np.array(PICTURES[case["font"]][n][picture or case["picture"]], dtype=int)
    a[..., :3] = (a[..., :3] * a[..., 3:] + 127) // 255
    scale = size / ppem
    want = halves_up(w * scale), halves_up(h * scale)
    level = 0
    while level < 7 and -(-w // 2 ** (level + 1)) >= want[0] and -(-h // 2 ** (level + 1)) >= want[1]:
        level += 1
        a = halve(a)
    ch, cw = a.shape[:2]
    # The origin goes to whole pixels. Across it goes to quarters if the text still runs straight to the right
    # and the size alone says how wide it is.
    left_over = m / up
    fine = 4 if abs(left_over[0, 0] - 1) < 1e-9 and left_over[1, 0] == 0 else 1
    ox, oy = halves_up((case["x"] + moved[0]) * fine) / fine, halves_up(case["y"] + moved[1])
    back = np.linalg.inv(m / up * scale)
    y, x = np.mgrid[0:SIDE, 0:SIDE] + 0.5
    u = back[0, 0] * (x - ox) + back[0, 1] * (y - oy) - left
    v = back[1, 0] * (x - ox) + back[1, 1] * (y - oy) + top
    inside = (u > 0) & (u < w) & (v > 0) & (v < h)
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
    u16, v16 = np.floor(u16 + 1e-9).astype(int), np.floor(v16 + 1e-9).astype(int)
    x0, y0, p, q = u16 // 16, v16 // 16, (u16 % 16)[..., None], (v16 % 16)[..., None]
    x1, y1 = np.minimum(x0 + 1, cw - 1), np.minimum(y0 + 1, ch - 1)
    mix = (16 - p) * (16 - q) * a[y0, x0] + p * (16 - q) * a[y0, x1] + (16 - p) * q * a[y1, x0] + p * q * a[y1, x1]
    return np.where(inside[..., None], mix // 256, 0).astype(float), ties, inside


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
    kinds = {}
    for n, case in enumerate(CASES):
        left, base, _ = recorded["rows"][n]
        assert abs(left - case["x"]) < 0.02 and abs(base - case["y"]) < 0.02, (n, left, base, case["x"], case["y"])
        real = np.asarray(Image.open(f"{folder}/{n}.png").convert("RGB")).astype(float)
        ours, ties, inside = page(case)
        off = abs(ours - real).max(2)
        area = window(inside)
        free = off[~ties & (inside | (off > 0))]
        k = kinds.setdefault((case["group"], case["kind"]), [])
        k.append(dict(
            n=n, size=case["size"], css=case["css"], picture=case["picture"], font=case["font"], ssim=ssim(ours[area], real[area]),
            worst=free.max(initial=0), near=float((free <= 1).mean()) if len(free) else 1.0,
            tied=float(ties.sum() / inside.sum()), tie_worst=off[ties].max(initial=0), tie_4=float((off[ties] >= 4).sum() / inside.sum()),
        ))
    for (group, kind), rows in kinds.items():
        good = [r for r in rows if r["ssim"] >= 0.99 and r["worst"] <= 8 and r["near"] >= 0.99]
        print(f"{group} {kind}: {len(good)} of {len(rows)} meet the line; lowest SSIM {min(r['ssim'] for r in rows):.4f}; worst pixel {max(r['worst'] for r in rows):.0f}; ties worst {max(r['tie_worst'] for r in rows):.0f}")
        for r in rows:
            if r not in good or r["tie_worst"] > 8:
                print("  ", r["n"], r["picture"], r["font"], r["size"], r["css"], f"ssim {r['ssim']:.4f} worst {r['worst']:.0f} near {r['near']:.4f} ties {r['tied']:.3f} worst {r['tie_worst']:.0f} above 4: {r['tie_4']:.4f}")


if __name__ == "__main__":
    if sys.argv[1] == "ties":
        lines = ["case\ttied pixels\tpixels\tcolumns\trows"]
        lines += ["\t".join([str(n), str(t), str(a), ",".join(map(str, c)), ",".join(map(str, r))]) for n, t, a, c, r in tie_rows()]
        (HERE / "pictures_ties.tsv").write_text("\n".join(lines) + "\n")
        print(len(lines) - 1, "cases")
    else:
        judge(sys.argv[2])
