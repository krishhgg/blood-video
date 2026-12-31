"""Writes rows_cases.json: colour pictures in a row, and letters between them. rows_rule.py has the lines."""
import json
import pathlib
import random

NOISE, FACE = "\U0001F600", "\U0001F44B"
TEXTS = {"one": NOISE, "two": FACE + NOISE, "five": NOISE + FACE + FACE + NOISE + FACE, "letters": f"a{NOISE}b{FACE}c"}
r = random.Random(20270104)
WAYS = [
    *(("turned", f"rotate({v}deg)") for v in (3, 21, 48, 77, 160, -9, -52, -118)),
    *(("mirrored", v) for v in ("scaleX(-1)", "scaleX(-0.8) scaleY(0.8)")),
    *(("quarter", f"rotate({v}deg)") for v in (90, 180, 270)),
    *(("stretched", v) for v in ("scale(1.3, 0.85)", "scale(0.7, 1.2)", "scale(1.5, 1)", "skewX(12deg)", "skewX(-20deg)", "skewY(9deg)")),
    *(("height", v) for v in ("scaleY(-1)", "scale(1, 1.4)")),
    *(("scaled", f"scale({v})") for v in (0.85, 1.35)),
]
cases = []
for group, way in WAYS:
    for name, text in TEXTS.items():
        size = r.choice([18.3, 22, 27.4, 33, 36.6, 40] if name in ("five", "letters") else [18.3, 25, 33, 41.2, 55, 70])
        wide = {"one": 1, "two": 2, "five": 5, "letters": 4}[name] * size * 1.25
        # The page turns around a place in the text, and mostly not at a whole pixel.
        middle = [round(r.uniform(0.2, 0.8) * wide, 2), round(r.uniform(0.2, 1.2) * size, 2)]
        faded = " opacity: 0.6;" if len(cases) % 7 in (1, 5) else ""
        cases.append(dict(group=group, row=name, text=text, size=size, x=round(320 - middle[0] + r.random(), 3), y=round(320 - middle[1] + r.random(), 3),
                          line=int(size * 1.5), css=f"transform-origin: {middle[0]}px {middle[1]}px; transform: {way};{faded}"))
out = pathlib.Path(__file__).with_name("rows_cases.json")
out.write_text("[\n" + ",\n".join(json.dumps(c) for c in cases) + "\n]\n")
print(len(cases), "cases")
