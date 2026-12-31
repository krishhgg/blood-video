"""Opens complete MP4 files from a Mac with AVFoundation, the media system of macOS. QuickTime Player uses it too.

The lines for each file:

- AVFoundation calls it playable, and finds one track of pictures and one of sound.
- All 150 pictures come out in the right order. Each one shows its own number in eight bars.
- Each picture is shown at its time, to 1 ms.
- The number of sound samples is exactly right.
- The tone starts at most 10 ms from its picture, and the last 100 ms of each channel are off by at most 10 %.

The last two are the lines of check.py. Then come files that must be refused. One of them only lacks
the sample group that says where its sound starts: AVFoundation then cuts off 2112 samples too many.

It needs Xcode's command line tools. This encodes on the hardware, so close other programs that do.

Usage: python3 pkg/encode_frames/open_mac.py PATH_TO_ENCODE_FRAMES
"""
import json
import subprocess
import sys
import tempfile
from array import array
from fractions import Fraction
from pathlib import Path

from check import COUNT, FLASH, Wrong, compare_sound, make, make_sound

MAX_TIME_ERROR = 0.001


class Numbers:
    """Each picture shows its number in eight bars, black for 0 and white for 1."""

    width, height = 320, 240

    def read(self, number):
        bars = b"".join((b"\xff\xff\xff\xff" if number >> bit & 1 else b"\0\0\0\xff") * (self.width // 8) for bit in range(7, -1, -1))
        return bars * self.height


def check(opener, path, rate, sound):
    samples_path = path.with_suffix(".raw")
    done = subprocess.run([opener, path, samples_path], capture_output=True, text=True, timeout=60, check=True)
    said = json.loads(done.stdout)
    if "refused" in said:
        raise Wrong(f"AVFoundation refuses it: {said['refused']}")
    if not said["playable"] or sorted(said["tracks"]) != ["soun", "vide"]:
        raise Wrong(f"playable: {said['playable']}, tracks: {said['tracks']}")
    if len(said["numbers"]) != COUNT:
        raise Wrong(f"{len(said['numbers'])} pictures come out, not {COUNT}")
    wrong = [at for at, number in enumerate(said["numbers"]) if number != at]
    if wrong:
        raise Wrong(f"the wrong picture is shown at {wrong}")
    late = max(abs(time - number / Fraction(rate)) for number, time in enumerate(said["times"]))
    if late > MAX_TIME_ERROR:
        raise Wrong(f"a picture is shown {late * 1000:.1f} ms from its time")
    if said["channels"] != sound[1]:
        raise Wrong(f"the sound has {said['channels']} channels")
    samples = array("f", samples_path.read_bytes())
    return *compare_sound(samples, said["times"][FLASH], sound), said


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    program, failed = Path(sys.argv[1]).resolve(), False
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        opener, output = folder / "open_mac", folder / "video.mp4"
        subprocess.run(["xcrun", "swiftc", "-O", Path(__file__).with_name("open_mac.swift"), "-o", opener], check=True)
        for rate, channels in (("30/1", 2), ("30000/1001", 1)):
            sound = make_sound(folder, FLASH / Fraction(rate), COUNT / Fraction(rate), channels)
            make(program, Numbers(), output, rate, sound=sound)
            try:
                late, wave, said = check(opener, output, rate, sound)
            except Wrong as why:
                print(f"FAILED: {rate}, channels: {channels}: {why}", flush=True)
                failed = True
                continue
            print(f"ok: {rate}, channels: {channels}: {COUNT} pictures in order, all {len(sound[2][0])} samples, "
                  f"sound {late * 1000:+.2f} ms, wave within {wave:.1%}, lasts {said['seconds']:.4f} s", flush=True)

        good = make_sound(folder, 2, 5)
        late, samples = make_sound(folder, 2.04, 5), good[0].read_bytes()
        shifted = folder / "shifted.raw"
        shifted.write_bytes(bytes(8) + samples[:-8])
        swapped = [*range(40), 41, 40, *range(42, COUNT)]
        for name, numbers, sound in (
            ("sound that is 40 ms late", None, late),
            ("sound that is one sample late", None, (shifted, *good[1:])),
            ("a video with two pictures swapped", swapped, good),
            ("a video without its last picture", range(COUNT - 1), good),
            ("half a file", None, good),
            ("a file without the sample group of its sound", None, good),
        ):
            make(program, Numbers(), output, "30/1", numbers=numbers, sound=sound)
            if name == "half a file":
                whole = output.read_bytes()
                output.write_bytes(whole[: len(whole) // 2])
            if name == "a file without the sample group of its sound":
                whole = output.read_bytes()
                for box in (b"sgpd\1\0\0\0roll", b"sbgp\0\0\0\0roll"):
                    if whole.count(box) != 1:
                        sys.exit(f"there is not one {box[:4].decode()} box")
                    # A box called "free" is skipped, and everything stays in its place.
                    whole = whole.replace(box, b"free" + box[4:])
                output.write_bytes(whole)
            try:
                check(opener, output, "30/1", good)
            except Wrong as why:
                print(f"ok: {name} is refused: {why}", flush=True)
            else:
                print(f"FAILED: the check accepts {name}")
                failed = True
    sys.exit(failed)


if __name__ == "__main__":
    main()
