"""Lets VLC decode the files without a window, and checks the pictures and the sound that it writes.

VLC and ffmpeg must be installed. ffmpeg only reads the PNG files that VLC writes.

Usage: python3 pkg/encode_frames/players/vlc.py VLC_PROGRAM FOLDER

FOLDER is from `check.py PATH_TO_ENCODE_FRAMES players FOLDER`. Exit code 1 means that VLC did something wrong.
"""
import json
import math
import struct
import subprocess
import sys
import tempfile
from array import array
from pathlib import Path

# As in judge.mjs.
MAX_SQUARE, MAX_START, MAX_LEVEL = 12, 0.010, 0.1
# VLC leaves out pictures when the machine is slow.
MIN_PICTURES = 140


def vlc(program, *args):
    done = subprocess.run([program, "-I", "dummy", "--no-video-title-show", *map(str, args), "vlc://quit"], capture_output=True, timeout=120)
    return done.stderr.decode(errors="replace")


def read_as_bt601(colour):
    """What a colour becomes if somebody turns BT.709 numbers back into RGB with the older rule, BT.601."""
    r, g, b = colour
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    red, blue = y + 1.402 * (r - y) / 1.5748, y + 1.772 * (b - y) / 1.8556
    return [min(255, max(0, v)) for v in (red, (y - 0.299 * red - 0.114 * blue) / 0.587, blue)]


def furthest(squares, wanted):
    return max(abs(a - b) for s, w in zip(squares, wanted) for a, b in zip(s, w))


def pictures(program, path, folder, colours):
    """Which picture each written frame shows, and how far its worst square is off."""
    said = vlc(program, "--no-audio", "--vout=dummy", "--video-filter=scene", "--scene-format=png", "--scene-ratio=1",
               "--scene-prefix=f", f"--scene-path={folder}", path)
    files = sorted(folder.glob("f*.png"))
    if not files:
        return [], [f"VLC wrote no picture: {said[-400:]}"]
    found, worst, older = [], 0.0, 0.0
    for file in files:
        small = subprocess.run(["ffmpeg", "-v", "error", "-i", str(file), "-vf", "scale=640:360,crop=640:20:0:10,format=rgb24", "-f", "rawvideo", "-"],
                               capture_output=True, check=True).stdout
        squares = []
        for i in range(16):
            part = b"".join(small[(y * 640 + i * 40 + 10) * 3 : (y * 640 + i * 40 + 30) * 3] for y in range(20))
            squares.append([sum(part[k::3]) / 400 for k in range(3)])
        # The squares come again after 32 pictures, so this is the next one that fits.
        distance = [sum(abs(a - b) for s, w in zip(squares, wanted) for a, b in zip(s, w)) for wanted in colours[:32]]
        last = found[-1] if found else 0
        number = last + (distance.index(min(distance)) - last) % 32
        found.append(number)
        wanted = colours[number % 32]
        worst, older = max(worst, furthest(squares, wanted)), max(older, furthest(squares, map(read_as_bt601, wanted)))
    problems = []
    if len(set(found)) < MIN_PICTURES or found[-1] >= len(colours):
        problems.append(f"{len(set(found))} different pictures of {len(colours)}, the last one is {found[-1]}")
    if worst > MAX_SQUARE:
        why = f", because VLC wrote the pictures with the rule of BT.601: by that rule within {older:.1f}" if older <= MAX_SQUARE else ""
        problems.append(f"a square is off by {worst:.1f}{why}")
    print(f"    {len(files)} pictures written, {len(set(found))} different ones, squares within {worst:.1f}")
    return found, problems


def sound(program, path, folder):
    wav = folder / "sound.wav"
    said = vlc(program, "--no-video", f"--sout=#transcode{{acodec=s16l,samplerate=48000}}:std{{access=file,mux=wav,dst={wav}}}", path)
    if not wav.exists():
        return [f"VLC wrote no sound: {said[-400:]}"]
    data = wav.read_bytes()
    channels, rate = struct.unpack_from("<HI", data, data.index(b"fmt ") + 10)
    samples = array("h", data[(at := data.index(b"data") + 8) : at + (len(data) - at) // 2 * 2])
    if sys.byteorder != "little":
        samples.byteswap()
    sides = [samples[c::channels] for c in range(channels)]
    start = next((i for i, v in enumerate(sides[0]) if abs(v) > 0.2 * 32768), None)
    levels = [math.sqrt(2 * sum(v * v for v in s[-9600:-4800]) / 4800) / 32768 for s in sides]
    print(f"    sound: {channels} channels, {rate} Hz, {len(sides[0])} samples, starts at {start and start / rate}, levels {[round(v, 3) for v in levels]}")
    problems = []
    if start is None or abs(start / rate - 2) > MAX_START:
        problems.append(f"the tone starts at {start and start / rate} s")
    if len(sides[0]) != 5 * rate:
        problems.append(f"{len(sides[0])} samples, not {5 * rate}")
    if channels != 2 or any(abs(v / w - 1) > MAX_LEVEL for v, w in zip(levels, (0.5, 0.25))):
        problems.append("the level is wrong")
    return problems


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    program, files = sys.argv[1], Path(sys.argv[2])
    colours = json.loads((files / "colours.json").read_text())
    print("==", subprocess.run([program, "--version"], capture_output=True, text=True).stdout.splitlines()[0])
    good = True
    for name, has_sound in (("sound.webm", True), ("silent.webm", False), ("wrong.webm", True), ("reference.webm", True)):
        with tempfile.TemporaryDirectory() as folder:
            found, problems = pictures(program, files / name, Path(folder), colours)
            if has_sound:
                problems += sound(program, files / name, Path(folder))
        print(f"{name}: {'PROBLEMS: ' + '; '.join(problems) if problems else 'ok'}")
        if name == "wrong.webm":
            # Its pictures come one too late and its sound 40 ms. Only the sound can be seen here.
            good = good and any("tone starts" in p for p in problems)
        elif name != "reference.webm":
            good = good and not problems
    sys.exit(0 if good else 1)


main()
