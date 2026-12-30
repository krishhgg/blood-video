"""Writes rows_cases.json: several colour pictures in a row, and letters between them. rows_rule.py has the lines."""
import json
import pathlib
import random

NOISE, FACE = "\U0001F600", "\U0001F44B"
TEXTS = {"one": NOISE, "two": FACE + NOISE, "five": NOISE + FACE + FACE + NOISE + FACE, "letters": f"a{NOISE}b{FACE}c"}
WAYS = [
    ("still", "", (40, 240)), ("still", "transform: translate(0.3px, 0.6px)", (40, 240)),
    ("scaled", "transform: scale(0.7)", (40, 240)), ("scaled", "transform: scale(1.6)", (40, 240)),
    ("turned", "transform: rotate(12deg)", (90, 150)), ("turned", "transform: rotate(-35deg)", (90, 440)),
    ("spaced", "letter-spacing: 1.7px", (40, 240)), ("spaced", "letter-spacing: -4.3px", (40, 240)),
]
r = random.Random(20261230)
cases = []
for group, css, (x, y) in WAYS:
    for name, text in TEXTS.items():
        for sizes in ([17.3, 21, 26, 30.7], [38.4, 41, 46.5, 52]):
            size = r.choice(sizes)
            cases.append(dict(group=group, row=name, text=text, size=size, x=round(x + r.random(), 3), y=round(y + r.random(), 3), line=int(size * 1.5), css=css))
out = pathlib.Path(__file__).with_name("rows_cases.json")
out.write_text("[\n" + ",\n".join(json.dumps(c) for c in cases) + "\n]\n")
print(len(cases), "cases")
