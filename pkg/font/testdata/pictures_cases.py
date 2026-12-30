"""Writes pictures_cases.json. `x` and `y` are the origin of the first glyph on the page.

Group "judged" has to follow the rule. Group "open" is only measured. Turned pictures have a lower line, see pictures_rule.py.
"""
import json
import pathlib
import random

TEXT = {"noise": "\U0001F600", "face": "\U0001F44B"}
r = random.Random(20261231)
cases = []


def off_step(v):
    """Moves a place away from the middle between two quarters and between two whole pixels."""
    while any(abs((v * k + 0.5) % 1 - e) < 0.08 for k in (1, 4) for e in (0, 1)):
        v += 0.013
    return round(v, 3)


def add(group, kind, picture, size, css="", font="one", at=(180, 330), text=None):
    ascent, descent = (int(v / 2048 * size + 0.5) for v in (1900, 500))
    x, y = off_step(at[0] + r.random()), off_step(at[1] + r.random())
    cases.append(dict(group=group, kind=kind, picture=picture, size=size, font=font, x=x, y=y, ascent=ascent,
                      line=ascent + descent, css=css, text=text or TEXT[picture]))


SIZES = [12, 13, 14, 14.4, 16, 18.7, 19.2, 21, 24, 25.6, 28, 32, 35.3, 40, 45, 48, 52.8, 60, 64, 70, 76.8, 88, 100, 109, 120, 133.7, 160, 200]
for i, size in enumerate(SIZES):
    for picture in TEXT:
        add("judged", "upright", picture, size)
        if i % 2 == (picture == "face"):
            add("judged", "upright", picture, size, font="off")
for size in (18, 31.9, 32, 33.3, 47, 145):
    add("judged", "upright", "noise", size, font="two")
for k in (0.45, 0.8, 1.05, 1.27, 1.6, 2.7):
    for size in (22, 57):
        add("judged", "scaled", r.choice(list(TEXT)), size, f"transform:scale({k})")
for css in ("scaleX(-1)", "scaleY(-1)", "rotate(90deg)", "rotate(180deg)", "rotate(270deg)"):
    for size, picture in ((18, "noise"), (30, "face"), (44, "noise"), (72, "face"), (100, "noise"), (140, "face")):
        add("judged", "quarter", picture, size, f"transform:{css}", at=(320, 320))
for size, picture in ((15, "noise"), (28, "face"), (36, "face"), (48, "noise"), (72, "noise"), (100, "face"), (140, "noise")):
    add("judged", "italic", picture, size, "font-style:italic")
for picture in TEXT:
    add("judged", "opacity", picture, 48, "opacity:.6")
    add("judged", "colour", picture, 48, "color:rgba(200,0,90,.4)")
    add("judged", "bold", picture, 48, "font-weight:bold")
    add("judged", "shadow", picture, 48, "text-shadow:7px 4px 0 rgb(200,0,90)")
for turn in (2, 8, 17, 33, 45, 70, 125, -11, -28):
    for size, picture in ((36, "face"), (72, "face"), (130, "face"), (48, "noise"), (100, "noise")):
        add("judged", "turned", picture, size, f"transform:rotate({turn}deg)", at=(320, 320))
for css in ("scale(1.4,.9)", "scale(.6,1.3)", "scale(1.8,1)", "scale(1,1.6)", "skewX(8deg)", "skewX(-25deg)", "skewY(15deg)"):
    for size, picture in ((44, "face"), (90, "face"), (44, "noise")):
        add("open", "stretched", picture, size, f"transform:{css}", at=(230, 320))
out = pathlib.Path(__file__).with_name("pictures_cases.json")
out.write_text("[\n" + ",\n".join(json.dumps(c, ensure_ascii=True) for c in cases) + "\n]\n")
print(len(cases), "cases")
