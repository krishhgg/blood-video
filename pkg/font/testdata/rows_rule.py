"""Compares rows of colour pictures with what our painter draws.

  rows_rule.py pages FOLDER            writes one page for each case of rows_cases.json, with X and Y for the two emoji
  rows_rule.py sums FOLDER             writes rows_expected.tsv: the SHA-256 of our frames N.rgba, before the recording
  rows_rule.py judge FOLDER RECORDING  compares them

The rule for the place of a picture: its origin on the surface goes to quarters of a pixel as for letters, and what is then left
below a whole pixel goes through the transform again, without the part that only scales the text (`origin_of` in
pkg/draw/src/glyph_picture.blood). It comes from a first recording of 64 rows on Linux x86-64. There, without that second step, 48
of 48 rows that were moved, scaled or spaced met the line, and only 7 of 16 turned rows did. The step was found in the 16 turned
rows, `rotate(12deg)` and `rotate(-35deg)`, by fitting the place of each picture, first in the four with a single one. Nobody read
any source for it. So those rows are no evidence for the rule, and only the cases here are: new ones, with another picture, which turn
around places that mostly are not whole pixels.

The line, fixed before the second recording:
- "scaled", "mirrored" and "quarter" (turned by 90, 180 and 270 degrees): SSIM of at least 0.99 around the row, no coloured pixel more than 24 of 255 off, and
  80% of the coloured pixels at most 1 off. 24 is a little more than the 21 of the largest tie that the recording of single
  pictures has (docs/fonts.md). Letters between the pictures are black. For them the SSIM counts, and docs/fonts.md has their numbers.
- "turned" and "stretched" are drawn with a warning and only need an SSIM of at least 0.985.
- "height" are transforms that change nothing but the height. There Chromium begins the text at a quarter of a pixel, and our
  painter at a whole one. The same line, but a miss is expected.
- The width of every row is within 1/32 px of ours.
In each group 95% of the rows have to meet the line. A group that misses becomes an error by
name, and does not change what the others say.
"""
import hashlib
import json
import pathlib
import sys

import numpy as np

HERE = pathlib.Path(__file__).parent
CASES = json.loads((HERE / "rows_cases.json").read_text())
SIDE = 640


def html(c):
    text = c["text"].replace("\U0001F600", "X").replace("\U0001F44B", "Y")
    return f"<div style=\"position: absolute; left: {c['x']}px; top: {c['y']}px; white-space: nowrap; font-family: one, Poppins; font-size: {c['size']}px; line-height: {c['line']}px; transform-origin: 0 0; {c['css']}\">{text}</div>"


def frame(folder, n):
    raw = (pathlib.Path(folder) / f"{n}.rgba").read_bytes()
    listed = (HERE / "rows_expected.tsv").read_text().splitlines()[n + 1].split("\t")
    assert listed[1] == hashlib.sha256(raw).hexdigest(), n
    return np.frombuffer(raw, np.uint8).reshape(SIDE, SIDE, 4)[..., :3].astype(float), float(listed[2])


def judge(folder, recording):
    from PIL import Image

    from pictures_rule import ssim, window

    recorded = json.loads((pathlib.Path(recording) / "rows.json").read_text())
    print({k: recorded["environment"][k] for k in ("arch", "browser", "linux")})
    groups = {}
    for n, c in enumerate(CASES):
        ours, width = frame(folder, n)
        real = np.asarray(Image.open(f"{recording}/{n}.png").convert("RGB")).astype(float)
        area = window((ours.min(2) < 255) | (real.min(2) < 255))
        off = abs(ours - real).max(2)[area]
        like = ssim(ours[area], real[area])
        # Pictures have colours. Letters and the paper are grey.
        drawn = ((np.ptp(ours, 2) > 8) | (np.ptp(real, 2) > 8))[area]
        worst, near = off[drawn].max(), (off[drawn] <= 1).mean()
        good = abs(recorded["widths"][n] - width) <= 1 / 32 and (like >= 0.985 if c["group"] in ("turned", "stretched", "height") else like >= 0.99 and worst <= 24 and near >= 0.8)
        groups.setdefault(c["group"], []).append((good, like, worst, near, recorded["widths"][n] - width, n))
    for group, rows in groups.items():
        met = sum(r[0] for r in rows)
        print(f"{group}: {'HOLDS' if met >= 0.95 * len(rows) else 'MISSES'}, {met} of {len(rows)}; lowest SSIM {min(r[1] for r in rows):.4f}, worst pixel {max(r[2] for r in rows):.0f}, lowest share at most 1 off {min(r[3] for r in rows):.3f}, width off by at most {max(abs(r[4]) for r in rows):.4f}")
        for good, like, worst, near, wide, n in rows:
            if not good:
                print(f"   {n} {CASES[n]['row']} {CASES[n]['size']} {CASES[n]['css']}: ssim {like:.4f} worst {worst:.0f} near {near:.3f} width {wide:+.4f}")


if __name__ == "__main__":
    folder = pathlib.Path(sys.argv[2])
    if sys.argv[1] == "pages":
        for n, c in enumerate(CASES):
            (folder / f"{n}.html").write_text(html(c))
    elif sys.argv[1] == "sums":
        lines = ["case\tsha256\twidth"]
        for n in range(len(CASES)):
            lines.append(f"{n}\t{hashlib.sha256((folder / f'{n}.rgba').read_bytes()).hexdigest()}\t{(folder / f'{n}.width').read_text()}")
        (HERE / "rows_expected.tsv").write_text("\n".join(lines) + "\n")
    else:
        judge(sys.argv[2], sys.argv[3])
