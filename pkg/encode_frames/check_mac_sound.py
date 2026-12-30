"""Checks the sound of complete MP4 files from a Mac, with the lines of check.py. ffmpeg decodes it.

One picture of 150 is white, and a tone starts with it. The number of samples must be exactly right,
the tone at most 10 ms from the picture, and the last 100 ms of each channel off by at most 10 %.
A tone of 1000 Hz that is one sample late is off by 13 %, so the last line finds even that.

Then it makes videos with wrong sound and has to refuse each: 40 ms late, one sample late, and one
sample missing.

ffmpeg and ffprobe must be installed. This encodes on the hardware, so close other programs that do.

Usage: python3 pkg/encode_frames/check_mac_sound.py PATH_TO_ENCODE_FRAMES
"""
import sys
import tempfile
from array import array
from fractions import Fraction
from pathlib import Path

from check import COUNT, FLASH, Wrong, check_sound, make, make_sound


class Flash:
    """Black pictures, and a white one."""

    width, height = 320, 240

    def read(self, number):
        return (b"\xff" if number == FLASH else b"\0\0\0\xff") * (self.width * self.height * (4 if number == FLASH else 1))


def shifted(folder, sound, name, move):
    """The same sound, with a sample more at the start or one less."""
    samples = array("B", sound[0].read_bytes())
    size = 4 * sound[1]
    path = folder / name
    path.write_bytes(bytes(size) + samples[:-size].tobytes() if move > 0 else samples[size:].tobytes())
    return path, *sound[1:]


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    program, failed = Path(sys.argv[1]).resolve(), False
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        output = folder / "video.mp4"
        for rate, channels in (("30/1", 2), ("30000/1001", 1)):
            sound = make_sound(folder, FLASH / Fraction(rate), COUNT / Fraction(rate), channels)
            make(program, Flash(), output, rate, sound=sound)
            late, wave = check_sound(output, rate, sound, "aac")
            print(f"ok: {rate}, channels: {channels}: all {len(sound[2][0])} samples, sound {late * 1000:+.2f} ms, wave within {wave:.1%}", flush=True)

        good = make_sound(folder, 2, 5)
        for name, wrong in {
            "sound that is 40 ms late": make_sound(folder, 2.04, 5),
            "sound that is one sample late": shifted(folder, good, "late.raw", 1),
            "sound without its first sample": shifted(folder, good, "short.raw", -1),
        }.items():
            make(program, Flash(), output, "30/1", sound=wrong)
            try:
                check_sound(output, "30/1", good, "aac")
            except Wrong as why:
                print(f"ok: {name} is refused: {why}")
            else:
                print(f"FAILED: the check accepts {name}")
                failed = True
    sys.exit(failed)


main()
