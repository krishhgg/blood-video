"""Checks complete videos: raw pictures and sound go in, a WebM with VP9 and Opus comes out, and
ffmpeg decodes it.

ffmpeg and ffprobe must be installed.

The pictures move as a whole, so that a picture that comes late does not look like the right one.
16 squares of flat colour are at the top. Over 32 pictures they show 512 colours. At 2 seconds one
picture is white below the squares, and a tone starts.

The good videos have 30 and 30000/1001 pictures in a second, and one without sound has half a picture in
a second. After them, the same check gets videos made from wrong input. It has to refuse each of them.

Usage: python3 pkg/encode_frames/check.py PATH_TO_ENCODE_FRAMES [WIDTH HEIGHT]
       python3 pkg/encode_frames/check.py PATH_TO_ENCODE_FRAMES WIDTH HEIGHT memory [PICTURES]
       python3 pkg/encode_frames/check.py PATH_TO_ENCODE_FRAMES players FOLDER

The third form puts the files for the tests in real players in FOLDER. docs/players.md describes them.
The second makes a video of 150 pictures and a long one, of 3000 unless you say otherwise. It
fails if the long one needs more memory.
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from array import array
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from pathlib import Path

COUNT = 150
FLASH = 60
SQUARES = 16
MIN_SSIM = 0.97
MAX_FLAT_ERROR = 4
MAX_SOUND_ERROR = 0.010
# The miss that docs/vp9.md names: so many pixels of `known_film` may be over the line, and by so much.
KNOWN_PIXELS = 4
KNOWN_ERROR = 6
MAX_WAVE_ERROR = 0.10
MAX_EDGE_ERROR = 0.25
# ffmpeg 8.0.1 says this once about every WebM file with Opus, also about its own. ffmpeg 6.1.1 does not.
# The sound is complete all the same: `check_sound` counts its samples and compares the last ones.
KNOWN_WARNING = "[opus] Error parsing Opus packet header.\n"


class Wrong(Exception):
    """The video is not what went in."""


def run(*args, **more):
    done = subprocess.run([str(a) for a in args], capture_output=True, **more)
    if done.returncode != 0:
        sys.exit(f"failed: {args}\n{done.stderr.decode()}")
    return done


def colours(number):
    """The squares of one picture. Each channel has 8 levels from 0 to 255."""
    steps = [(number * SQUARES + i) * 197 % 512 for i in range(SQUARES)]
    return [tuple((s >> shift & 7) * 255 // 7 for shift in (6, 3, 0)) for s in steps]


class Pictures:
    """The test pictures, kept in a file of raw RGBA."""

    def __init__(self, folder, width, height):
        self.width, self.height, self.path = width, height, folder / "input.rgba"
        self.square = width // SQUARES
        self.row, self.size = width * 4, width * height * 4
        below = height - self.square
        source = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
             f"testsrc2=size={width}x{below}:rate=30,scroll=horizontal=0.013:vertical=0.011",
             "-frames:v", str(COUNT), "-f", "rawvideo", "-pix_fmt", "rgba", "-"], stdout=subprocess.PIPE)
        with open(self.path, "wb") as out:
            for number in range(COUNT):
                line = b"".join(bytes([*c, 255]) * self.square for c in colours(number)).ljust(self.row, b"\xff")
                out.write(line * self.square)
                moving = source.stdout.read(below * self.row)
                out.write(b"\xff" * len(moving) if number == FLASH else moving)
        if source.wait() != 0:
            sys.exit("ffmpeg could not make the pictures")

    def read(self, number):
        with open(self.path, "rb") as file:
            file.seek(number * self.size)
            return file.read(self.size)


def swap(picture):
    """Red and blue change places."""
    out = bytearray(picture)
    out[0::4], out[2::4] = picture[2::4], picture[0::4]
    return bytes(out)


def make_sound(folder, start, length, channels=2, extra=123):
    """A tone from `start` seconds on, in raw samples. It is half as loud on the right.

    With 123 `extra` samples, its length is not a whole number of Opus packets. Returns the path, the
    number of channels and the samples of each channel."""
    path = folder / f"{start:.4f}-{channels}.raw"
    count, first = round(length * 48000) + extra, round(start * 48000)
    left = [0.5 * math.sin(2 * math.pi * 1000 * (i - first) / 48000) if i >= first else 0.0 for i in range(count)]
    samples = array("f", (v * gain for v in left for gain in (1, 0.5)[:channels]))
    if sys.byteorder != "little":
        samples.byteswap()
    path.write_bytes(samples.tobytes())
    return path, channels, [array("f", (v * gain for v in left)) for gain in (1, 0.5)[:channels]]


def make(program, pictures, output, rate, numbers=None, change=None, sound=None):
    """Encodes the pictures. `change(number, picture)` may damage one. Returns the peak memory in KiB."""
    process = subprocess.Popen([program, output, str(pictures.width), str(pictures.height), rate, *(map(str, sound[:2]) if sound else ())],
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=False)
    for number in numbers or range(COUNT):
        picture = pictures.read(number)
        process.stdin.write(change(number, picture) if change else picture)
    process.stdin.close()
    said = process.stdout.read().decode().strip()
    _, status, usage = os.wait4(process.pid, 0)
    process.returncode = status
    if status != 0:
        sys.exit("encode_frames failed")
    return said, usage.ru_maxrss


def warnings(path):
    """What ffmpeg says while it reads the file, without the addresses in its memory, which differ each time."""
    said = run("ffmpeg", "-v", "warning", "-i", path, "-f", "null", "-").stderr.decode()
    return re.sub(r" @ 0x[0-9a-f]+", "", said)


def own_warnings(path):
    """What ffmpeg says about a file with Opus that it encoded itself. ffmpeg 8 warns about each one.

    A copy of our packets would not do, because it would excuse a damaged packet."""
    own = path.with_name("own.webm")
    run("ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=duration=5", "-c:a", "libopus", own)
    return warnings(own)


def check_stream(path, rate, pictures, extra=0):
    done = run("ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_format", "-show_frames", "-select_streams", "v:0",
               "-show_entries", "stream:format=duration,start_time:frame=pts", "-of", "json", path)
    found = json.loads(done.stdout)
    stream = found["streams"][0]
    fps = Fraction(rate)
    wanted = {
        "codec_name": "vp9", "profile": "Profile 0", "width": pictures.width, "height": pictures.height, "pix_fmt": "yuv420p",
        "color_range": "tv", "color_space": "bt709", "color_transfer": "bt709", "color_primaries": "bt709",
        "chroma_location": "left", "avg_frame_rate": rate, "nb_read_frames": str(COUNT), "start_time": "0.000000",
    }
    for field, value in wanted.items():
        if stream.get(field) != value:
            raise Wrong(f"{field} is {stream.get(field)}, not {value}")
    if abs(float(found["format"]["duration"]) - float(COUNT / fps) - extra) > 0.0011:
        raise Wrong(f"the video lasts {found['format']['duration']} seconds")
    tick = Fraction(stream["time_base"])
    said = warnings(path)
    if said and not said == KNOWN_WARNING == own_warnings(path):
        raise Wrong(f"ffmpeg warns: {said}")
    # A WebM file has whole milliseconds.
    if tick != Fraction(1, 1000) or [f["pts"] for f in found["frames"]] != [int(i / fps * 1000 + Fraction(1, 2)) for i in range(COUNT)]:
        raise Wrong("a picture has the wrong time")


def check_pictures(path, pictures, folder):
    """Compares picture N with input picture N. Returns the lowest SSIM and the largest error.

    SSIM compares Y, Cb and Cr after ffmpeg, not our code, converts the input. In RGB the halved
    chroma alone brings these pictures to 0.93, without any encoder. The lowest of the three counts.
    The flat colours are compared in RGB. ffmpeg is told where chroma sits: at the left, between two
    rows, as docs/contracts/media.md says. It counts that in 1/256 of a pixel.
    """
    exact = "flags=bicubic+accurate_rnd+full_chroma_inp+full_chroma_int"
    # Where the video has its colour. docs/decisions/chroma-filter.md says why ffmpeg's default is not fair.
    left = "out_h_chr_pos=0:out_v_chr_pos=128"
    listing, small = folder / "ssim.txt", folder / "squares.rgb"
    square, side = pictures.square, pictures.square // 2
    middle = f"crop={pictures.width}:{side}:0:{square // 4},format=rgb24"
    run("ffmpeg", "-v", "error", "-y", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{pictures.width}x{pictures.height}",
        "-r", "30", "-i", pictures.path, "-filter_complex",
        f"[0:v]settb=1/30,setpts=N,split[a][c];[c]scale=in_color_matrix=bt709:in_range=tv:{exact},{middle}[e];"
        f"[1:v]settb=1/30,setpts=N,scale=out_color_matrix=bt709:out_range=tv:{exact}:{left},format=yuv420p[b];[a][b]ssim=stats_file={listing}[d]",
        "-map", "[d]", "-fps_mode", "passthrough", "-f", "null", "-",
        "-map", "[e]", "-fps_mode", "passthrough", "-f", "rawvideo", small)
    scores = [min(float(part.split(":")[1]) for part in line.split() if part[:2] in ("Y:", "U:", "V:")) for line in listing.read_text().splitlines()]
    if len(scores) != COUNT:
        raise Wrong(f"{len(scores)} pictures were compared")
    lowest = min(scores)
    # The middle half of each square.
    errors, data, row = [0] * COUNT, small.read_bytes(), pictures.width * 3
    for number in range(COUNT):
        for i, colour in enumerate(colours(number)):
            for y in range(side):
                at = (number * side + y) * row + (i * square + square // 4) * 3
                part = data[at : at + side * 3]
                for channel in range(3):
                    values = part[channel::3]
                    error = max(max(values) - colour[channel], colour[channel] - min(values))
                    errors[number] = max(errors[number], error)
    if lowest < MIN_SSIM:
        bad = [i for i, s in enumerate(scores) if s < MIN_SSIM]
        raise Wrong(f"SSIM is {lowest:.4f} in picture {scores.index(lowest)}, and too low in {len(bad)} pictures")
    if max(errors) > MAX_FLAT_ERROR:
        over = sum(e > MAX_FLAT_ERROR for e in errors)
        raise Wrong(f"flat colours are off by more than {MAX_FLAT_ERROR} in {over} pictures, by up to {max(errors)}")
    return lowest, max(errors)


def check_sound(path, rate, wanted):
    """The tone must start with the white picture, and no sample may be missing or too many.
    Returns the difference in seconds."""
    found = json.loads(run("ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name,sample_rate,channels", "-of", "json", path).stdout)
    if found["streams"] != [{"codec_name": "opus", "sample_rate": "48000", "channels": wanted[1]}]:
        raise Wrong(f"the sound is {found['streams']}")
    gray = run("ffmpeg", "-v", "error", "-i", path, "-vf", "crop=iw:ih/2:0:ih/2,scale=8:4:flags=area,format=gray", "-fps_mode", "passthrough", "-f", "rawvideo", "-")
    bright = [min(gray.stdout[i * 32 : i * 32 + 32]) for i in range(COUNT)]
    flash = bright.index(max(bright)) / Fraction(rate)
    wave = run("ffmpeg", "-v", "error", "-i", path, "-map", "0:a", "-f", "f32le", "-")
    samples = array("f", wave.stdout)
    if sys.byteorder != "little":
        samples.byteswap()
    channels = [samples[c :: wanted[1]] for c in range(wanted[1])]
    count = len(wanted[2][0])
    if len(channels[0]) != count:
        raise Wrong(f"the sound has {len(channels[0])} samples, not {count}")
    loud = next((i for i, s in enumerate(channels[0]) if abs(s) > 0.2), None)
    if loud is None:
        raise Wrong("there is no tone")
    late = loud / 48000 - float(flash)
    if abs(late) > MAX_SOUND_ERROR:
        raise Wrong(f"the sound is {late * 1000:.1f} ms late")
    # The last 100 ms, so that a sample lost anywhere before shows too.
    worst = 0.0
    for channel, right in zip(channels, wanted[2]):
        pairs = list(zip(channel[-4800:], right[-4800:]))
        worst = max(worst, math.sqrt(sum((a - b) ** 2 for a, b in pairs) / sum(b * b for _, b in pairs)))
    if worst > MAX_WAVE_ERROR:
        raise Wrong(f"the wave at the end is off by {worst:.1%}")
    return late, worst


def edge_error(program, folder, edge, right):
    """Where a hard edge between two colours lies in Cb and Cr, across and down.

    The upper half of the picture changes colour at column `edge`, the lower half at a row. Returns the
    largest distance in pixels from `right`, where it should be. Nothing here converts colours."""
    width, height, path = 640, 360, folder / "edge.webm"
    first, second, down = b"\xc8\x28\x28\xff", b"\x28\x3c\xc8\xff", edge - 50
    rows = [first * edge + second * (width - edge) if y < height // 2 else (first if y < down else second) * width for y in range(height)]
    run(program, path, width, height, "30/1", input=b"".join(rows) * 3)
    data = run("ffmpeg", "-v", "error", "-i", path, "-pix_fmt", "yuv420p", "-f", "rawvideo", "-").stdout[-width * height // 2 :]
    w, h, worst = width // 2, height // 2, 0.0
    for plane in (data[: w * h], data[w * h :]):
        across = plane[45 * w : 46 * w]
        lower = plane[w // 2 :: w]
        for line, start, wanted, place in ((across, edge // 2 - 12, right, 0.0), (lower, down // 2 - 12, right - 50, 0.5)):
            part = line[start : start + 24]
            before = sum((v - part[-1]) / (part[0] - part[-1]) for v in part)
            # Sample i lies at column 2i, or at row 2i + 0.5. The edge lies between two pixels.
            found = 2 * (start + before) - 1 + place
            worst = max(worst, abs(found - (wanted - 0.5)))
    return worst


def known_film():
    """The 60 pictures, 640x360, of a small film in which our encoder misses the line for flat colours.

    A dark and an orange box move across each other, and a strip with a gradient moves down over them."""
    width, height = 640, 360
    strip = [b"".join(bytes([74 + (59 * x + 59) // 119, 140, 127 - y, 255]) for x in range(120)) for y in range(40)]
    for number in range(60):
        picture = bytearray(b"\xf2\xef\xe6\xff" * (width * height))
        for left, top, rows in (
            (8 * number, 30, [b"\x14\x32\x3b\xff" * 120] * 120),
            (520 - 8 * number, 210, [b"\xd9\x82\x2b\xff" * 120] * 120),
            (260, 4 * number, strip),
        ):
            first, last = max(left, 0), min(left + 120, width)
            for y, row in enumerate(rows[: height - top], top):
                picture[(y * width + first) * 4 : (y * width + last) * 4] = row[(first - left) * 4 : (last - left) * 4]
        yield bytes(picture)


def known_miss(program, folder):
    """docs/vp9.md names this film as a miss: four pixels of one picture are off by 6. It must not get worse.

    A pixel is flat if all pixels up to 16 away have its colour, as in tools/check-video."""
    width, height, path = 640, 360, folder / "known.webm"
    film = list(known_film())
    run(program, path, width, height, "30/1", input=b"".join(film))
    data = run("ffmpeg", "-v", "error", "-i", path, "-fps_mode", "passthrough", "-pix_fmt", "yuv420p", "-f", "rawvideo", "-").stdout
    size = width * height
    if len(data) != len(film) * size * 3 // 2:
        sys.exit(f"FAILED: the known film has {len(data)} bytes")

    def error(right, y, cb, cr):
        y, cb, cr = (y - 16) * 255 / 219, (cb - 128) * 255 / 224, (cr - 128) * 255 / 224
        found = (y + 1.5748 * cr, y - 0.187324 * cb - 0.468124 * cr, y + 1.8556 * cb)
        return max(abs(min(255, max(0, round(f))) - r) for f, r in zip(found, right))

    over = []
    for number, picture in enumerate(film):
        planes = data[number * size * 3 // 2 :]
        colour = [planes[at + y // 2 * (width // 2) + x // 2] for at in (size, size * 5 // 4) for y in range(height) for x in range(width)]
        pixels = list(zip(zip(picture[0::4], picture[1::4], picture[2::4]), planes[:size], colour[:size], colour[size:]))
        wrong = {pixel: error(*pixel) for pixel in set(pixels)}
        for at, pixel in enumerate(pixels):
            if wrong[pixel] > MAX_FLAT_ERROR:
                x, y = at % width, at // width
                rows = range(max(y - 16, 0), min(y + 17, height))
                first, last = max(x - 16, 0), min(x + 17, width)
                if all(picture[(r * width + first) * 4 : (r * width + last) * 4] == picture[at * 4 : at * 4 + 4] * (last - first) for r in rows):
                    over.append((number, x, y, wrong[pixel]))
    if len(over) > KNOWN_PIXELS or any(error > KNOWN_ERROR for *_, error in over):
        sys.exit(f"FAILED: the known miss got worse: {len(over)} flat pixels are off by more than {MAX_FLAT_ERROR}, as picture, x, y, error: {over[:20]}")
    print(f"ok: the film with the known miss: {over}" if over else "ok: the known miss is gone here. If it is on every processor, take it out of docs/vp9.md")


def check(path, rate, pictures, folder, sound):
    # The sound is 123 samples longer than the pictures.
    check_stream(path, rate, pictures, extra=123 / 48000)
    lowest, error = check_pictures(path, pictures, folder)
    late, wave = check_sound(path, rate, sound)
    return f"lowest SSIM {lowest:.4f}, flat colours within {error}, sound {late * 1000:+.1f} ms, wave within {wave:.1%}"


def memory(program, pictures, output, long):
    """The program must not need more memory for a longer video."""
    peaks = {}
    for count in (COUNT, long):
        before = os.getloadavg()[0]
        said, peaks[count] = make(program, pictures, output, "30/1", numbers=[i % COUNT for i in range(count)])
        print(f"{count} pictures: peak {peaks[count] / 1024:.1f} MiB, load {before:.1f} to {os.getloadavg()[0]:.1f}, "
              f"{output.stat().st_size / 2**20:.0f} MiB. {said}", flush=True)
    grown = peaks[long] - peaks[COUNT]
    # The index keeps 32 bytes for each picture, and the heads of the blocks some more. The rest is
    # room for the allocator.
    if grown * 1024 > 2**21 + 300 * long:
        sys.exit(f"memory grew by {grown} KiB")


def players(program, folder):
    """Makes the files for `players/browsers.mjs` and `players/vlc.py`."""
    folder.mkdir(parents=True, exist_ok=True)
    pictures = Pictures(folder, 640, 360)
    good, late = make_sound(folder, 2, 5, extra=0), make_sound(folder, 2.04, 5, extra=0)
    make(program, pictures, folder / "sound.webm", "30/1", sound=good)
    make(program, pictures, folder / "silent.webm", "30/1")
    make(program, pictures, folder / "wrong.webm", "30/1", numbers=[0, *range(COUNT - 1)], sound=late)
    raw = ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", "640x360", "-r", "30", "-i", pictures.path]
    tagged = ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
              "-color_trc", "bt709", "-color_range", "tv"]
    sound = ["-f", "f32le", "-ar", "48000", "-ac", "2", "-i", good[0]]
    run("ffmpeg", "-v", "error", "-y", *raw, *sound, *tagged, "-c:v", "libvpx-vp9", "-crf", "16", "-b:v", "0", "-deadline", "realtime",
        "-cpu-used", "6", "-c:a", "libopus", "-b:a", "128k", folder / "reference.webm")
    run("ffmpeg", "-v", "error", "-y", *raw, *sound, *tagged, "-c:v", "libx264", "-crf", "12", "-c:a", "aac", "-movflags", "+faststart", folder / "control.mp4")
    for number in (15, 75, 135):
        subprocess.run(["ffmpeg", "-v", "error", "-y", *raw[:-1], "-", str(folder / f"{number}.png")], input=pictures.read(number), check=True)
    (folder / "colours.json").write_text(json.dumps([colours(n) for n in range(COUNT)]))
    for path in (pictures.path, good[0], late[0]):
        path.unlink()


def main():
    if len(sys.argv) == 4 and sys.argv[2] == "players":
        players(Path(sys.argv[1]).resolve(), Path(sys.argv[3]))
        return
    if len(sys.argv) not in (2, 4, 5, 6):
        sys.exit(__doc__)
    program = Path(sys.argv[1]).resolve()
    width, height = map(int, sys.argv[2:4]) if len(sys.argv) > 2 else (1920, 1080)
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        pictures, output = Pictures(folder, width, height), folder / "video.webm"
        if sys.argv[4:5] == ["memory"]:
            memory(program, pictures, output, int(sys.argv[5]) if len(sys.argv) > 5 else 3000)
            return
        for rate, channels in (("30/1", 2), ("30000/1001", 1)):
            before = os.getloadavg()[0]
            sound = make_sound(folder, FLASH / Fraction(rate), COUNT / Fraction(rate), channels)
            said, _ = make(program, pictures, output, rate, sound=sound)
            try:
                found = check(output, rate, pictures, folder, sound)
            except Wrong as why:
                sys.exit(f"FAILED: {rate}, channels: {channels}: {why}")
            print(f"ok: {rate}, channels: {channels}: {found}\n    {said} Load {before:.1f}.", flush=True)

        make(program, pictures, output, "1/2")
        try:
            check_stream(output, "1/2", pictures)
            lowest, error = check_pictures(output, pictures, folder)
        except Wrong as why:
            sys.exit(f"FAILED: 1/2 without sound: {why}")
        if json.loads(run("ffprobe", "-v", "error", "-select_streams", "a", "-show_streams", "-of", "json", output).stdout)["streams"]:
            sys.exit("FAILED: a video without sound has a sound track")
        print(f"ok: 1/2 without sound: lowest SSIM {lowest:.4f}, flat colours within {error}")

        # Chroma that a player puts half a pixel off would show as a coloured fringe.
        errors = [edge_error(program, folder, edge, edge) for edge in (320, 321)]
        if max(errors) > MAX_EDGE_ERROR:
            sys.exit(f"FAILED: a colour edge is off by {max(errors):.2f} pixels")
        if edge_error(program, folder, 321, 320) <= MAX_EDGE_ERROR:
            sys.exit("FAILED: the check accepts a colour edge that is off by a pixel")
        print(f"ok: colour edges within {max(errors):.2f} pixels, and one that is a pixel off is refused")

        known_miss(program, folder)

        everything = list(range(COUNT))
        good, late = make_sound(folder, 2, 5), make_sound(folder, 2.04, 5)
        wrong = {
            "a black picture": (everything, lambda n, p: b"\0\0\0\xff" * (len(p) // 4) if n == 75 else p, good),
            "a picture that comes twice": ([74 if n == 75 else n for n in everything], None, good),
            "every picture one late": ([0] + everything[:-1], None, good),
            "a picture moved by 2 pixels": (everything, lambda n, p: p[-8:] + p[:-8] if n == 75 else p, good),
            "red and blue swapped": (everything, lambda n, p: swap(p), good),
            "a missing picture": (everything[:75] + everything[76:], None, good),
            "sound that is 40 ms late": (everything, None, late),
        }

        def refusal(name, numbers, change, sound):
            """Says why the check refuses this video, or nothing if it accepts it."""
            own = folder / name.replace(" ", "-")
            own.mkdir()
            make(program, pictures, own / "video.webm", "30/1", numbers, change, sound)
            try:
                check(own / "video.webm", "30/1", pictures, own, good)
            except Wrong as why:
                return str(why)

        with ThreadPoolExecutor(2) as pool:
            refusals = list(pool.map(lambda name: refusal(name, *wrong[name]), wrong))
        for name, why in zip(wrong, refusals):
            print(f"ok: {name} is refused: {why}" if why else f"FAILED: the check accepts {name}")
        if not all(refusals):
            sys.exit(1)


main()
