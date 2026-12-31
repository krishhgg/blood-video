"""Checks the WebM muxer with ffmpeg and ffprobe, which must be installed with libvpx and libopus.

ffmpeg encodes a test video with VP9 and Opus into an MP4 file, which has exact times. Our muxer gets
only the packets and the decoder configurations, and writes a WebM file. The new file must hold the
same packets at the same times, to the nearest millisecond, and decode to the same pictures and sound.

Usage: python3 pkg/remux/check_webm.py PATH_TO_REMUX
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

SECONDS = 5
# What ffmpeg said about each file, one text for each time it read the file.
WARNINGS = {}


def run(*args):
    done = subprocess.run([str(a) for a in args], capture_output=True)
    if done.returncode != 0:
        sys.exit(f"failed: {args}\n{done.stderr.decode()}")
    return done


def probe(path, *what):
    return json.loads(run("ffprobe", "-v", "warning", "-of", "json", *what, path).stdout)


def packets(path, stream):
    return probe(path, "-select_streams", stream, "-show_entries", "packet=pts,duration,size,flags,pos")["packets"]


def said(done):
    """What ffmpeg warned about, without the addresses in its memory, which differ each time."""
    return re.sub(r" @ 0x[0-9a-f]+", "", done.stderr.decode())


def checksum(line):
    """The sixth field. After it can come data about samples to skip, which each format says in its own way."""
    return line.split(",")[5].strip()


def sums(path, stream, *options):
    """The checksum of every decoded frame, or of every packet with `-c copy`."""
    done = run("ffmpeg", "-v", "warning", "-i", path, "-map", f"0:{stream}", *options, "-f", "framemd5", "-")
    WARNINGS.setdefault(path.name, []).append(said(done))
    return [checksum(line) for line in done.stdout.decode().splitlines() if not line.startswith("#")]


def sound(path):
    done = run("ffmpeg", "-v", "warning", "-i", path, "-map", "0:1", "-f", "f32le", "-c:a", "pcm_f32le", "-")
    WARNINGS.setdefault(path.name, []).append(said(done))
    return done.stdout


def box(data, name):
    at = data.index(name)
    return data[at + 4 : at - 4 + int.from_bytes(data[at - 4 : at], "big")]


def nearest_ms(ticks, scale):
    return (ticks * 2000 + scale) // (2 * scale)


def check(remux, folder, rate, timescale, order, channels):
    source, output = folder / "source.mp4", folder / "output.webm"
    packed, listing = folder / "source.bin", folder / "list.txt"
    pictures_in = ["-f", "lavfi", "-i", f"testsrc2=size=640x360:rate={rate}:duration={SECONDS},format=yuv420p,"
                   "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"]
    # libvpx makes hidden pictures only in the second of two passes. A key picture comes at least
    # every 50 pictures.
    vp9 = ["-c:v", "libvpx-vp9", "-deadline", "good", "-cpu-used", "5", "-g", "50", "-crf", "30", "-b:v", "0",
           "-auto-alt-ref", "1", "-lag-in-frames", "25", "-passlogfile", folder / "pass"]
    run("ffmpeg", "-v", "error", "-y", *pictures_in, *vp9, "-pass", "1", "-f", "null", "-")
    run("ffmpeg", "-v", "error", "-y", *pictures_in,
        "-f", "lavfi", "-i", f"sine=frequency=440:sample_rate=48000:duration={SECONDS}", *vp9, "-pass", "2",
        "-c:a", "libopus", "-ac", channels, "-video_track_timescale", timescale, source)
    data = source.read_bytes()
    # In these two boxes ffmpeg says the same as the configurations of WebM, in another form.
    profile, level = box(data, b"vpcC")[4:6]
    dops = box(data, b"dOps")
    assert profile == 0 and dops[0] == 0 and dops[1] == channels
    features = bytes([1, 1, profile, 2, 1, level, 3, 1, 8, 4, 1, 0])
    skip, input_rate = int.from_bytes(dops[2:4], "big"), int.from_bytes(dops[4:8], "big")
    head = b"OpusHead" + bytes([1, channels]) + skip.to_bytes(2, "little") + input_rate.to_bytes(4, "little") + bytes(3)
    packed.write_bytes(data + features + head)

    pictures, sounds = packets(source, "v:0"), packets(source, "a:0")
    step = pictures[0]["duration"]
    assert [p["pts"] for p in pictures] == [i * step for i in range(len(pictures))]
    assert [p["pts"] for p in sounds] == [i * 960 - skip for i in range(len(sounds))]
    # The last byte of a packet with several frames has the bits 110 at its top.
    ends = [data[int(p["pos"]) + int(p["size"]) - 1] for p in pictures]
    assert any(end >> 5 == 6 for end in ends), "the test video has no hidden pictures"
    length = SECONDS * 48000
    rest = length - sounds[-1]["pts"]
    assert 0 < rest < 960, f"the last sound packet has {rest} samples to play, so it does not test a cut"
    named = [(p["pts"] / timescale, 0, p, step) for p in pictures]
    named += [(p["pts"] / 48000, 1, p, 960 if p is not sounds[-1] else rest) for p in sounds]
    if order == "by time":
        named.sort(key=lambda item: item[:2])
    lines = [f"vp9 {timescale} 640 360 {len(data)} {len(features)}",
             f"opus {channels} {len(data) + len(features)} {len(head)}"]
    for _, track, p, duration in named:
        key = int(p["flags"][0] == "K")
        lines.append(f"packet {track} {p['pts']} {p['pts']} {duration} {key} {p['pos']} {p['size']}")
    listing.write_text("\n".join(lines) + "\n")
    run(remux, listing, packed, output)

    # ffprobe takes the skipped samples off the time of the sound again.
    for track, wanted, scale in ((0, pictures, timescale), (1, sounds, 48000)):
        got = packets(output, str(track))
        assert [p["size"] for p in got] == [p["size"] for p in wanted], f"track {track}: sizes"
        assert [p["flags"][0] for p in got] == [p["flags"][0] for p in wanted], f"track {track}: keys"
        for p, q in zip(got, wanted):
            assert abs(p["pts"] * scale - q["pts"] * 1000) <= scale, f"track {track}: {p['pts']} ms for {q['pts']}"
        if track == 0:
            assert [p["pts"] for p in got] == [nearest_ms(q["pts"], scale) for q in wanted], "times of the pictures"
        assert sums(output, track, "-c", "copy") == sums(source, track, "-c", "copy"), f"track {track}: bytes"
    whole = sums(output, 0)
    assert whole == sums(source, 0), "decoded pictures differ"
    heard = sound(output)
    assert len(heard) == length * 4 * channels, f"{len(heard) // 4 // channels} samples are heard, not {length}"
    assert heard == sound(source)[: len(heard)], "decoded sound differs"

    # Some versions of ffmpeg warn about every WebM file with Opus. So the measure is a file that
    # ffmpeg made itself from the same packets, read in the same ways.
    own = folder / "own.webm"
    run("ffmpeg", "-v", "error", "-y", "-i", source, "-map", "0", "-c", "copy", own)
    for track in (0, 1):
        sums(own, track, "-c", "copy")
    sums(own, 0)
    sound(own)
    ours, theirs = WARNINGS.pop(output.name), WARNINGS.pop(own.name)
    assert ours == theirs, f"ffmpeg warns about our file: {ours}, and about its own: {theirs}"

    found = probe(output, "-show_streams", "-show_format", "-count_frames")
    video, audio = found["streams"]
    expected = {
        "codec_name": "vp9", "profile": "Profile 0", "width": 640, "height": 360, "pix_fmt": "yuv420p",
        "color_range": "tv", "color_space": "bt709", "color_transfer": "bt709", "color_primaries": "bt709",
        "chroma_location": "left", "avg_frame_rate": rate if "/" in rate else f"{rate}/1",
        "nb_read_frames": str(len(pictures)),
    }
    for field, value in expected.items():
        assert video.get(field) == value, f"{field} is {video.get(field)}, expected {value}"
    assert (audio["codec_name"], audio["sample_rate"], audio["channels"]) == ("opus", "48000", channels)
    end = max(len(pictures) * step / timescale, SECONDS)
    assert abs(float(found["format"]["duration"]) - end) < 0.0011, found["format"]["duration"]

    # A jump lands on the right picture, which needs the index and the key pictures.
    for number in (49, 50, 51, 120):
        at = (number - 0.5) * step / timescale
        done = run("ffmpeg", "-v", "warning", "-ss", f"{at:.6f}", "-i", output, "-map", "0:0", "-frames:v", "1", "-f", "framemd5", "-")
        first = checksum(done.stdout.decode().splitlines()[-1])
        assert first == whole[number], f"a jump to picture {number} shows another one"
    if any(ours):
        print(f"ffmpeg says this about our file and about its own: {ours}")
    print(f"ok: {rate} fps, packets {order}: {len(pictures)} pictures, {len(sounds)} sound packets, "
          f"{channels} channels, {rest} of 960 samples in the last one")


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    remux = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as folder:
        for rate, timescale, order, channels in (
            ("30", 30, "by time", 2), ("30000/1001", 30000, "video first", 2), ("60", 60, "by time", 1),
        ):
            check(remux, Path(folder), rate, timescale, order, channels)


main()
