"""Compares rows of colour pictures with what our painter draws.

  rows_rule.py pages FOLDER            writes one page for each case of rows_cases.json, with X and Y for the two emoji
  rows_rule.py sums FOLDER             writes rows_expected.tsv: the SHA-256 of our frames N.rgba, before the recording
  rows_rule.py judge FOLDER RECORDING  compares them

The line, fixed before the recording. "still", "scaled" and "spaced": SSIM of at least 0.99 around the row, no pixel more than 24
of 255 off, and 80% of its pixels at most 1 off. 24 is a little more than the 21 of the largest tie that the recording of single
pictures has (docs/fonts.md), and 80% leaves room for their share. "turned" is drawn with a warning and only needs an SSIM of at
least 0.985. The width of every row is within 1/32 px of ours. In each group 95% of the rows have to meet the line. A group that
misses becomes an error by name for more than one picture in a row.

Changed once, after a trial of the scripts on arm64 and before the recording on x86-64: the two limits for single pixels hold for
the coloured pixels only. Letters between the pictures are black, and three scaled rows had up to 19 pixels of letters more than
24 off. For letters the SSIM counts, and docs/fonts.md has their own numbers. In the same trial 9 of 16 turned rows missed the
line. Their expectation stays as it was.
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
        good = abs(recorded["widths"][n] - width) <= 1 / 32 and (like >= 0.985 if c["group"] == "turned" else like >= 0.99 and worst <= 24 and near >= 0.8)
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
