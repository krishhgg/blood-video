"""Checks the MP4 muxer with ffmpeg and ffprobe, which must be installed.

ffmpeg encodes a test video with B-frames and AAC sound. Our muxer gets only the packets and the
decoder configurations, and writes a new file. The new file must hold the same packets at the same
times and decode to the same pictures and sound.

The same goes for two stored videos from Apple's hardware encoder. One has B-frames, and so decode
times before zero. `pkg/mp4/testdata/README.md` says how they were made and what they show.

Usage: python3 pkg/remux/check.py PATH_TO_REMUX
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

STORED = Path(__file__).resolve().parent.parent / "mp4" / "testdata"


def run(*args):
    done = subprocess.run([str(a) for a in args], capture_output=True, text=True)
    if done.returncode != 0:
        sys.exit(f"failed: {args}\n{done.stderr}")
    return done


def probe(path, *what):
    return json.loads(run("ffprobe", "-v", "error", "-of", "json", *what, path).stdout)


def packets(path, stream):
    fields = "packet=pts,dts,duration,size,flags,pos"
    return probe(path, "-select_streams", stream, "-show_entries", fields)["packets"]


def decoded(path, stream):
    """Times and checksums of every decoded frame, without the lines that describe the file."""
    out = run("ffmpeg", "-v", "error", "-i", path, "-map", f"0:{stream}", "-f", "framemd5", "-")
    assert out.stderr == "", out.stderr
    return [line for line in out.stdout.splitlines() if not line.startswith("#")]


def config(data, name, skip):
    """Position and size of a decoder configuration in an MP4 file."""
    at = data.index(name) - 4
    size = int.from_bytes(data[at : at + 4], "big")
    return at + 8 + skip, size - 8 - skip


def check_last(remux, folder, times, length):
    """Three pictures get these (pts, dts, duration) in ticks. The one shown last is decoded second.
    ffprobe has to see the whole length, and pictures and sound have to stay as they were."""
    source, output, listing = folder / "short.mp4", folder / "output.mp4", folder / "list.txt"
    if not source.exists():
        run("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30,format=yuv420p",
            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1", "-frames:v", "3",
            "-c:v", "libx264", "-bf", "1", "-b_strategy", "0", "-c:a", "aac", source)
    data = source.read_bytes()
    avcc_at, avcc_size = config(data, b"avcC", 0)
    esds_at, esds_size = config(data, b"esds", 4)
    five = data.index(b"\x05\x80\x80\x80", esds_at, esds_at + esds_size)
    lines = [f"video 30 320 180 {avcc_at} {avcc_size}", f"sound 48000 1 {five + 5} {data[five + 4]}"]
    pictures, sounds = packets(source, "v:0"), packets(source, "a:0")
    assert [p["pts"] > q["pts"] for p, q in zip(pictures, pictures[1:])] == [False, True], "expected I, P, B"
    for (pts, dts, duration), p in zip(times, pictures, strict=True):
        lines.append(f"packet 0 {pts} {dts} {duration} {int(p['flags'][0] == 'K')} {p['pos']} {p['size']}")
    for p in sounds:
        lines.append(f"packet 1 {p['pts']} {p['dts']} {p['duration']} 1 {p['pos']} {p['size']}")
    listing.write_text("\n".join(lines) + "\n")
    run(remux, listing, source, output)

    stream = probe(output, "-select_streams", "v:0", "-show_streams")["streams"][0]
    assert stream["duration_ts"] == length, f"{times}: ffprobe sees {stream['duration_ts']} ticks, not {length}"
    made = output.read_bytes()
    at = made.index(b"mdhd") + 4
    assert int.from_bytes(made[at + 16 : at + 20], "big") == length, f"{times}: length of the media"
    got = [(p["pts"], p["dts"]) for p in packets(output, "0")]
    assert got == [(pts, dts) for pts, dts, _ in times], f"{times}: packet times are {got}"
    shown = probe(output, "-select_streams", "v:0", "-show_entries", "frame=pts")["frames"]
    assert [f["pts"] for f in shown] == sorted(pts for pts, _, _ in times), f"{times}: pictures at {shown}"
    # The last field of a line is the checksum of the picture.
    sums = [[line.split(",")[-1] for line in decoded(path, 0)] for path in (source, output)]
    assert len(sums[0]) == 3 and sums[0] == sums[1], f"{times}: decoded pictures differ"
    assert decoded(output, 1) == decoded(source, 1), f"{times}: decoded sound differs"
    print(f"ok: the picture shown last is decoded second: {length} ticks")


def check(remux, folder, rate, timescale, order):
    source, output, listing = folder / "source.mp4", folder / "output.mp4", folder / "list.txt"
    run("ffmpeg", "-v", "error", "-y",
        "-f", "lavfi", "-i", f"testsrc2=size=640x360:rate={rate}:duration=5,format=yuv420p,"
        "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=5",
        "-c:v", "libx264", "-bf", "3", "-g", "60",
        "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-video_track_timescale", timescale, source)
    data = source.read_bytes()
    avcc_at, avcc_size = config(data, b"avcC", 0)
    # The AudioSpecificConfig is the content of descriptor 5 in esds. ffmpeg writes its length in 4 bytes.
    esds_at, esds_size = config(data, b"esds", 4)
    five = data.index(b"\x05\x80\x80\x80", esds_at, esds_at + esds_size)
    lines = [f"video {timescale} 640 360 {avcc_at} {avcc_size}", f"sound 48000 2 {five + 5} {data[five + 4]}"]
    inputs = [packets(source, "v:0"), packets(source, "a:0")]
    assert any(p["pts"] != p["dts"] for p in inputs[0]), "the test video has no B-frames"
    named = [(float(p["dts"]) / scale, track, p)
             for track, scale in ((0, timescale), (1, 48000)) for p in inputs[track]]
    if order == "by time":
        named.sort(key=lambda item: item[:2])
    for _, track, p in named:
        key = 1 if p["flags"].startswith("K") else 0
        lines.append(f"packet {track} {p['pts']} {p['dts']} {p['duration']} {key} {p['pos']} {p['size']}")
    listing.write_text("\n".join(lines) + "\n")
    run(remux, listing, source, output)

    for track in (0, 1):
        got = packets(output, str(track))
        for field in ("pts", "dts", "duration", "size"):
            assert [p[field] for p in got] == [p[field] for p in inputs[track]], f"track {track}: {field}"
        assert [p["flags"][0] for p in got] == [p["flags"][0] for p in inputs[track]], f"track {track}: keys"
        assert decoded(output, track) == decoded(source, track), f"track {track}: decoded frames differ"
    numerator, denominator = (rate.split("/") + ["1"])[:2]
    expected = {
        "codec_name": "h264", "width": 640, "height": 360, "color_range": "tv", "color_space": "bt709",
        "color_transfer": "bt709", "color_primaries": "bt709", "r_frame_rate": f"{numerator}/{denominator}",
        "nb_read_frames": str(len(inputs[0])), "nb_frames": str(len(inputs[0])),
    }
    for name, path in (("source", source), ("output", output)):
        stream = probe(path, "-select_streams", "v:0", "-count_frames", "-show_streams")["streams"][0]
        for field, value in expected.items():
            assert stream.get(field) == value, f"{name}: {field} is {stream.get(field)}, expected {value}"

    # The index is before the media, and the two tracks alternate in the file.
    made = output.read_bytes()
    assert made.index(b"moov") < made.index(b"mdat")
    places = sorted((int(p["pos"]), track) for track in (0, 1) for p in packets(output, str(track)))
    turns = sum(a[1] != b[1] for a, b in zip(places, places[1:]))
    assert turns >= 18, f"the tracks alternate only {turns} times"
    print(f"ok: {rate} fps, packets {order}: {len(inputs[0])} pictures, {len(inputs[1])} sound packets, "
          f"{turns} turns, video duration {stream['duration']}")


def check_stored(remux, folder, name):
    listing, source, output = STORED / f"{name}.txt", STORED / f"{name}.bin", folder / "output.mp4"
    run(remux, listing, source, output)
    first, *rest = [line.split()[1:] for line in listing.read_text().splitlines()]
    timescale, width, height, config_at, config_size = map(int, first)
    wanted = [[int(n) for n in line[1:]] for line in rest]
    got = packets(output, "0")
    assert [[p["pts"], p["dts"], p["duration"], int(p["flags"][0] == "K"), int(p["size"])] for p in got] == \
        [[pts, dts, duration, key, size] for pts, dts, duration, key, _, size in wanted], f"{name}: packets"
    data, made = source.read_bytes(), output.read_bytes()
    for (*_, at, size), p in zip(wanted, got):
        assert made[int(p["pos"]) :][:size] == data[at : at + size], f"{name}: packet bytes"
    at, size = config(made, b"avcC", 0)
    assert made[at : at + size] == data[config_at : config_at + config_size], f"{name}: avcC"

    warnings = run("ffmpeg", "-v", "warning", "-i", output, "-f", "null", "-").stderr
    assert warnings == "", warnings

    # In picture N the red square starts at column 20 + 9 N. So its place says which picture it is.
    done = subprocess.run(["ffmpeg", "-v", "error", "-i", output, "-fps_mode", "passthrough",
                           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True)
    size = width * height * 3
    assert len(done.stdout) == size * len(wanted), f"{name}: number of pictures"
    for number in range(len(wanted)):
        for column, red in ((15 + 9 * number, False), (25 + 9 * number, True)):
            at = number * size + (64 * width + column) * 3
            r, g, _ = done.stdout[at : at + 3]
            assert (r - g > 100) == red, f"{name}: picture {number} is not the one that belongs here"
    shifted = min(p["dts"] for p in got)
    print(f"ok: {name}: {len(got)} pictures in the right order, first decode time {shifted}")


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with tempfile.TemporaryDirectory() as folder:
        for times, length in (
            (((0, 0, 10), (20, 5, 7), (10, 10, 10)), 27),
            (((0, -1, 1), (2, 0, 5), (1, 1, 1)), 7),
            (((0, -10, 10), (20, 0, 25), (10, 10, 10)), 45),
            (((0, -1, 1), (2, 0, 1), (1, 1, 1)), 3),
        ):
            check_last(Path(sys.argv[1]).resolve(), Path(folder), times, length)
        for rate, timescale in (("30", 30), ("30000/1001", 30000)):
            for order in ("by time", "video first"):
                check(Path(sys.argv[1]).resolve(), Path(folder), rate, timescale, order)
        for name in ("mac-ip", "mac-b"):
            check_stored(Path(sys.argv[1]).resolve(), Path(folder), name)


main()
