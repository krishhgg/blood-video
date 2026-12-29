"""Checks complete videos: raw pictures and sound go in, an MP4 comes out, and ffmpeg decodes it.

ffmpeg and ffprobe must be installed, and BLOOD_VIDEO_DATA must name the folder with OpenH264.

The pictures move as a whole, so that a picture that comes late does not look like the right one.
16 squares of flat colour are at the top. Over 32 pictures they show 512 colours. At 2 seconds one
picture is white below the squares, and a tone starts in the sound.

After the good videos, the same check gets videos made from wrong pictures or wrong sound. It has
to refuse each of them.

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
MAX_SOUND_ERROR = 0.010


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


def make(program, pictures, output, rate, sound=(), numbers=None, change=None):
    """Encodes the pictures. `change(number, picture)` may damage one. Returns the peak memory in KiB."""
    process = subprocess.Popen([program, output, str(pictures.width), str(pictures.height), rate, *map(str, sound)],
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


def make_sound(folder, start):
    """A tone from `start` seconds on, as AAC. ffmpeg's encoder puts 1024 samples before time zero."""
    path = folder / f"{start:.4f}.aac"
    run("ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
        f"aevalsrc='gte(t,{start:.6f})*0.5*sin(2*PI*1000*t)':sample_rate=48000:duration=5",
        "-ac", "2", "-c:a", "aac", "-b:a", "160k", "-f", "adts", path)
    return path, 1024


def check_stream(path, rate, pictures):
    done = run("ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_frames", "-select_streams", "v:0",
               "-show_entries", "stream:frame=pts,duration", "-of", "json", path)
    found = json.loads(done.stdout)
    stream = found["streams"][0]
    fps = Fraction(rate)
    wanted = {
        "codec_name": "h264", "width": pictures.width, "height": pictures.height, "pix_fmt": "yuv420p",
        "color_range": "tv", "color_space": "bt709", "color_transfer": "bt709", "color_primaries": "bt709",
        "r_frame_rate": rate, "avg_frame_rate": rate, "nb_frames": str(COUNT), "nb_read_frames": str(COUNT),
        "duration": f"{float(COUNT / fps):.6f}", "start_time": "0.000000",
    }
    for field, value in wanted.items():
        if stream[field] != value:
            raise Wrong(f"{field} is {stream[field]}, not {value}")
    tick = Fraction(stream["time_base"])
    warnings = run("ffmpeg", "-v", "warning", "-i", path, "-f", "null", "-").stderr.decode()
    if warnings:
        raise Wrong(f"ffmpeg warns: {warnings}")
    if [f["pts"] * tick for f in found["frames"]] != [i / fps for i in range(COUNT)]:
        raise Wrong("a picture has the wrong time")


def check_pictures(path, pictures, folder):
    """Compares picture N with input picture N. Returns the lowest SSIM and the largest error.

    SSIM compares Y, Cb and Cr after ffmpeg, not our code, converts the input. In RGB the halved
    chroma alone brings these pictures to 0.93, without any encoder. The lowest of the three counts.
    The flat colours are compared in RGB.
    """
    exact = "flags=bicubic+accurate_rnd+full_chroma_int"
    listing, small = folder / "ssim.txt", folder / "squares.rgb"
    square, side = pictures.square, pictures.square // 2
    middle = f"crop={pictures.width}:{side}:0:{square // 4},format=rgb24"
    run("ffmpeg", "-v", "error", "-y", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{pictures.width}x{pictures.height}",
        "-r", "30", "-i", pictures.path, "-filter_complex",
        f"[0:v]settb=1/30,setpts=N,split[a][c];[c]scale=in_color_matrix=bt709:in_range=tv:{exact},{middle}[e];"
        f"[1:v]settb=1/30,setpts=N,scale=out_color_matrix=bt709:out_range=tv:{exact},format=yuv420p[b];[a][b]ssim=stats_file={listing}[d]",
        "-map", "[d]", "-fps_mode", "passthrough", "-f", "null", "-",
        "-map", "[e]", "-fps_mode", "passthrough", "-f", "rawvideo", small)
    scores = [min(float(part.split(":")[1]) for part in line.split() if part[:2] in ("Y:", "U:", "V:")) for line in listing.read_text().splitlines()]
    if len(scores) != COUNT:
        raise Wrong(f"{len(scores)} pictures were compared")
    lowest = min(scores)
    # The middle half of each square.
    worst, data, row = (0, 0, 0), small.read_bytes(), pictures.width * 3
    for number in range(COUNT):
        for i, colour in enumerate(colours(number)):
            for y in range(side):
                at = (number * side + y) * row + (i * square + square // 4) * 3
                part = data[at : at + side * 3]
                for channel in range(3):
                    values = part[channel::3]
                    error = max(max(values) - colour[channel], colour[channel] - min(values))
                    worst = max(worst, (error, number, i))
    if lowest < MIN_SSIM:
        bad = [i for i, s in enumerate(scores) if s < MIN_SSIM]
        raise Wrong(f"SSIM is {lowest:.4f} in picture {scores.index(lowest)}, and too low in {len(bad)} pictures")
    if worst[0] > MAX_FLAT_ERROR:
        raise Wrong(f"a flat colour is off by {worst[0]} in picture {worst[1]}, square {worst[2]}")
    return lowest, worst[0]


def check_sound(path, rate):
    """The tone must start with the white picture. Returns the difference in seconds."""
    gray = run("ffmpeg", "-v", "warning", "-i", path, "-vf", "crop=iw:ih/2:0:ih/2,scale=8:4:flags=area,format=gray", "-fps_mode", "passthrough", "-f", "rawvideo", "-")
    bright = [min(gray.stdout[i * 32 : i * 32 + 32]) for i in range(COUNT)]
    flash = bright.index(max(bright)) / Fraction(rate)
    # `async` fills up or cuts, so that the first sample is at time zero.
    wave = run("ffmpeg", "-v", "warning", "-i", path, "-map", "0:a", "-af", "aresample=async=1:first_pts=0,pan=mono|c0=c0", "-f", "s16le", "-")
    if gray.stderr or wave.stderr:
        raise Wrong(f"ffmpeg warns: {(gray.stderr + wave.stderr).decode()}")
    samples = memoryview(wave.stdout).cast("h")
    loud = next((i for i, s in enumerate(samples) if abs(s) > 6000), None)
    if loud is None:
        raise Wrong("there is no tone")
    late = loud / 48000 - float(flash)
    if abs(late) > MAX_SOUND_ERROR:
        raise Wrong(f"the sound is {late * 1000:.1f} ms late")
    return late


def check(path, rate, pictures, folder):
    check_stream(path, rate, pictures)
    lowest, error = check_pictures(path, pictures, folder)
    late = check_sound(path, rate)
    return f"lowest SSIM {lowest:.4f}, flat colours within {error}, sound {late * 1000:+.1f} ms"


def memory(program, pictures, output, long):
    """The program must not need more memory for a longer video."""
    peaks = {}
    for count in (COUNT, long):
        before = os.getloadavg()[0]
        said, peaks[count] = make(program, pictures, output, "30/1", numbers=[i % COUNT for i in range(count)])
        print(f"{count} pictures: peak {peaks[count] / 1024:.1f} MiB, load {before:.1f} to {os.getloadavg()[0]:.1f}, "
              f"{output.stat().st_size / 2**20:.0f} MiB. {said}", flush=True)
    grown = peaks[long] - peaks[COUNT]
    # The index keeps some 20 bytes for each picture. The rest is room for the allocator.
    if grown * 1024 > 2**21 + 20 * long:
        sys.exit(f"memory grew by {grown} KiB")


def main():
    if len(sys.argv) not in (2, 4, 5, 6):
        sys.exit(__doc__)
    program = Path(sys.argv[1]).resolve()
    width, height = map(int, sys.argv[2:4]) if len(sys.argv) > 2 else (1920, 1080)
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        pictures, output = Pictures(folder, width, height), folder / "video.mp4"
        if sys.argv[4:5] == ["memory"]:
            memory(program, pictures, output, int(sys.argv[5]) if len(sys.argv) > 5 else 3000)
            return
        for rate in ("30/1", "30000/1001"):
            sound = make_sound(folder, float(FLASH / Fraction(rate)))
            before = os.getloadavg()[0]
            said, _ = make(program, pictures, output, rate, sound)
            print(f"ok: {rate}: {check(output, rate, pictures, folder)}\n    {said} Load {before:.1f}.", flush=True)

        right, late = make_sound(folder, 2.0), make_sound(folder, 2.04)
        everything = list(range(COUNT))
        wrong = {
            "a black picture": (right, everything, lambda n, p: b"\0\0\0\xff" * (len(p) // 4) if n == 75 else p),
            "a picture that comes twice": (right, [74 if n == 75 else n for n in everything], None),
            "every picture one late": (right, [0] + everything[:-1], None),
            "a picture moved by 2 pixels": (right, everything, lambda n, p: p[-8:] + p[:-8] if n == 75 else p),
            "a missing picture": (right, everything[:75] + everything[76:], None),
            "sound that is 40 ms late": (late, everything, None),
        }

        def refusal(name, sound, numbers, change):
            """Says why the check refuses this video, or nothing if it accepts it."""
            own = folder / name.replace(" ", "-")
            own.mkdir()
            make(program, pictures, own / "video.mp4", "30/1", sound, numbers, change)
            try:
                check(own / "video.mp4", "30/1", pictures, own)
            except Wrong as why:
                return str(why)

        with ThreadPoolExecutor(2) as pool:
            refusals = list(pool.map(lambda name: refusal(name, *wrong[name]), wrong))
        for name, why in zip(wrong, refusals):
            print(f"ok: {name} is refused: {why}" if why else f"FAILED: the check accepts {name}")
        if not all(refusals):
            sys.exit(1)


main()
