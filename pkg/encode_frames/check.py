"""Checks complete videos: raw pictures go in, a WebM with VP9 comes out, and ffmpeg decodes it.

ffmpeg and ffprobe must be installed.

The pictures move as a whole, so that a picture that comes late does not look like the right one.
16 squares of flat colour are at the top. Over 32 pictures they show 512 colours. At 2 seconds one
picture is white below the squares.

The good videos have 30, 30000/1001 and half a picture in a second. After them, the same check gets
videos made from wrong pictures. It has to refuse each of them.

Usage: python3 pkg/encode_frames/check.py PATH_TO_ENCODE_FRAMES [WIDTH HEIGHT]
       python3 pkg/encode_frames/check.py PATH_TO_ENCODE_FRAMES WIDTH HEIGHT memory [PICTURES]

The last form makes a video of 150 pictures and a long one, of 3000 unless you say otherwise. It
fails if the long one needs more memory.
"""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from pathlib import Path

COUNT = 150
FLASH = 60
SQUARES = 16
MIN_SSIM = 0.97
MAX_FLAT_ERROR = 4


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


def make(program, pictures, output, rate, numbers=None, change=None):
    """Encodes the pictures. `change(number, picture)` may damage one. Returns the peak memory in KiB."""
    process = subprocess.Popen([program, output, str(pictures.width), str(pictures.height), rate],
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


def check_stream(path, rate, pictures):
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
    if abs(float(found["format"]["duration"]) - float(COUNT / fps)) > 0.0011:
        raise Wrong(f"the video lasts {found['format']['duration']} seconds")
    tick = Fraction(stream["time_base"])
    warnings = run("ffmpeg", "-v", "warning", "-i", path, "-f", "null", "-").stderr.decode()
    if warnings:
        raise Wrong(f"ffmpeg warns: {warnings}")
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


def check(path, rate, pictures, folder):
    check_stream(path, rate, pictures)
    lowest, error = check_pictures(path, pictures, folder)
    return f"lowest SSIM {lowest:.4f}, flat colours within {error}"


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


def main():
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
        for rate in ("30/1", "30000/1001", "1/2"):
            before = os.getloadavg()[0]
            said, _ = make(program, pictures, output, rate)
            try:
                found = check(output, rate, pictures, folder)
            except Wrong as why:
                sys.exit(f"FAILED: {rate}: {why}")
            print(f"ok: {rate}: {found}\n    {said} Load {before:.1f}.", flush=True)

        everything = list(range(COUNT))
        wrong = {
            "a black picture": (everything, lambda n, p: b"\0\0\0\xff" * (len(p) // 4) if n == 75 else p),
            "a picture that comes twice": ([74 if n == 75 else n for n in everything], None),
            "every picture one late": ([0] + everything[:-1], None),
            "a picture moved by 2 pixels": (everything, lambda n, p: p[-8:] + p[:-8] if n == 75 else p),
            "red and blue swapped": (everything, lambda n, p: swap(p)),
            "a missing picture": (everything[:75] + everything[76:], None),
        }

        def refusal(name, numbers, change):
            """Says why the check refuses this video, or nothing if it accepts it."""
            own = folder / name.replace(" ", "-")
            own.mkdir()
            make(program, pictures, own / "video.webm", "30/1", numbers, change)
            try:
                check(own / "video.webm", "30/1", pictures, own)
            except Wrong as why:
                return str(why)

        with ThreadPoolExecutor(2) as pool:
            refusals = list(pool.map(lambda name: refusal(name, *wrong[name]), wrong))
        for name, why in zip(wrong, refusals):
            print(f"ok: {name} is refused: {why}" if why else f"FAILED: the check accepts {name}")
        if not all(refusals):
            sys.exit(1)


main()
