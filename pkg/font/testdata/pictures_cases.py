"""Writes pictures_cases.json. `x` and `y` are the origin of the first glyph on the page.

Group "judged" has to follow the rule. Group "open" is only measured.
"""
import json
import pathlib
import random

TEXT = {"noise": "\U0001F600", "face": "\U0001F44B"}
r = random.Random(20261230)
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


SIZES = [12, 13.5, 14, 16, 17.3, 18, 20, 22.4, 24, 26.7, 30, 32, 36, 40, 44.3, 48, 56, 60, 64, 72.6, 80, 96, 109, 112, 128, 150, 171.5, 200]
for i, size in enumerate(SIZES):
    for picture in TEXT:
        add("judged", "upright", picture, size)
        if i % 2 == (picture == "face"):
            add("judged", "upright", picture, size, font="off")
for size in (20, 31.5, 32, 32.6, 50, 140):
    add("judged", "upright", "noise", size, font="two")
for k in (0.37, 0.6, 1.1, 1.3, 1.75, 2.3):
    for size in (24, 63):
        add("judged", "scaled", r.choice(list(TEXT)), size, f"transform:scale({k})")
for css in ("scaleX(-1)", "scaleY(-1)", "rotate(90deg)", "rotate(180deg)", "rotate(270deg)"):
    for size, picture in ((16, "noise"), (33, "face"), (40, "noise"), (64, "face"), (109, "noise"), (150, "face")):
        add("judged", "quarter", picture, size, f"transform:{css}", at=(320, 320))
for size, picture in ((16, "noise"), (24, "face"), (40, "face"), (51, "noise"), (64, "noise"), (109, "face"), (150, "noise")):
    add("judged", "italic", picture, size, "font-style:italic")
for picture in TEXT:
    add("judged", "opacity", picture, 48, "opacity:.6")
    add("judged", "colour", picture, 48, "color:rgba(200,0,90,.4)")
    add("judged", "bold", picture, 48, "font-weight:bold")
    add("judged", "shadow", picture, 48, "text-shadow:7px 4px 0 rgb(200,0,90)")
for turn in (3, 10, 20, 30, 45, 60, 135, -14, -25):
    for size, picture in ((40, "face"), (64, "face"), (120, "face"), (40, "noise"), (120, "noise")):
        add("open", "turned", picture, size, f"transform:rotate({turn}deg)", at=(320, 320))
for css in ("scale(1.5,.8)", "scale(.7,1.2)", "scale(2,1)", "scale(1,1.9)", "skewX(10deg)", "skewX(-20deg)", "skewY(12deg)"):
    for size, picture in ((40, "face"), (96, "face"), (40, "noise")):
        add("open", "stretched", picture, size, f"transform:{css}", at=(230, 320))
for picture in TEXT:
    add("open", "blurred shadow", picture, 48, "text-shadow:70px 4px 6px rgb(200,0,90)")
out = pathlib.Path(__file__).with_name("pictures_cases.json")
out.write_text("[\n" + ",\n".join(json.dumps(c, ensure_ascii=True) for c in cases) + "\n]\n")
print(len(cases), "cases")
