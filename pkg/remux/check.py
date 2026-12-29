"""Checks the MP4 muxer with ffmpeg and ffprobe, which must be installed.

ffmpeg encodes a test video with B-frames and AAC sound. Our muxer gets only the packets and the
decoder configurations, and writes a new file. The new file must hold the same packets at the same
times and decode to the same pictures and sound.

Usage: python3 pkg/remux/check.py PATH_TO_REMUX
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path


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


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with tempfile.TemporaryDirectory() as folder:
        for rate, timescale in (("30", 30), ("30000/1001", 30000)):
            for order in ("by time", "video first"):
                check(Path(sys.argv[1]).resolve(), Path(folder), rate, timescale, order)


main()
