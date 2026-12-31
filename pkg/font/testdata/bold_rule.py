"""Judges the recording of `capture_bold.mjs`. Usage: bold_rule.py OUT

The lines below were fixed before the recording on x86-64.
Bold: weights 500, 600, 700 and 900 give the width and the bytes of 400, in every case. The set counts only if
every picture has colours and the letters of Poppins do change at 700.
`background-clip: text`: the alpha of the picture is the mask, and the picture is drawn over that with the alpha of
the colour of the text. Every pixel of every case is within 3 of 255.
"""
import json
import sys

import numpy as np
from PIL import Image

out = sys.argv[1]
rows = json.load(open(f"{out}/bold.json"))["bold"]
for way in dict.fromkeys(r["way"] for r in rows):
    mine = [r for r in rows if r["way"] == way]
    pairs = [(r, w) for r in mine for w in ("500", "600", "700", "900")]
    same = sum(r["seen"][w] == r["seen"]["400"] for r, w in pairs)
    changed = sum(r["seen"]["700"] != r["seen"]["400"] for r in mine)
    print(f"bold {way}: same width and bytes {same} of {len(pairs)}, changed at 700 {changed} of {len(mine)}, with colours {sum(r['seen']['coloured'] for r in mine)} of {len(mine)}")

cases = json.load(open(f"{out}/clip.json"))
read = lambda n, name: np.asarray(Image.open(f"{out}/{n}-{name}.png").convert("RGB")).astype(float)
for paper in ("flat", "gradient"):
    for colour, strength in (("transparent", 0), ("fill", 0), ("opaque", 1), ("half", 0.5)):
        worst, missed, plain = 0, 0, 0
        for n in range(len(cases)):
            white, black = read(n, "white"), read(n, "black")
            a = 1 - (white - black).mean(2, keepdims=True) / 255
            masked = 255 * (1 - a) + read(n, f"{paper}-box") * a
            expected = masked * (1 - a * strength) + black * strength
            off = np.abs(expected - read(n, f"{paper}-{colour}")).max()
            worst, missed = max(worst, off), missed + (off > 3)
            plain += a.max() < 0.5
        print(f"clip {paper} {colour}: {len(cases) - missed} of {len(cases)} hold, worst {worst:.1f}, cases without a picture {plain}")
