"""Compares filters for the chroma of 4:2:0 video on sharp coloured edges, and with ffmpeg.

Each pattern goes from RGB to I420 with every filter. It then goes back to RGB in two ways:
"smooth" places each chroma sample where H.264 says it is and blends between samples, and "simple"
repeats each sample over its two by two pixels, as cheap players do. No video codec is involved.

Needs ffmpeg. Usage: python3 pkg/yuv/compare_filters.py
"""
import math
import subprocess

W, H = 64, 32
RED, GREEN, BLUE = (255, 0, 0), (0, 255, 0), (0, 0, 255)
BLACK, WHITE, NAVY, ORANGE = (0, 0, 0), (255, 255, 255), (15, 23, 42), (249, 115, 22)


def edge(a, b, column):
    return [[a if x < column else b for x in range(W)] for y in range(H)]


def lines(a, b, period, width=1):
    return [[a if x % period < width else b for x in range(W)] for y in range(H)]


def rows(a, b, row):
    return [[a if y < row else b for x in range(W)] for y in range(H)]


def slant(a, b):
    return [[a if 3 * x + 2 * y < 130 else b for x in range(W)] for y in range(H)]


PATTERNS = {
    "red to blue, even column": edge(RED, BLUE, 32),
    "red to blue, odd column": edge(RED, BLUE, 33),
    "red to green, even column": edge(RED, GREEN, 32),
    "orange to navy, odd column": edge(ORANGE, NAVY, 33),
    "red to black, even column": edge(RED, BLACK, 32),
    "red over blue, even row": rows(RED, BLUE, 16),
    "red over blue, odd row": rows(RED, BLUE, 17),
    "orange to navy, slanted": slant(ORANGE, NAVY),
    "red lines on white, 1 of 7": lines(RED, WHITE, 7),
    "blue lines on black, 1 of 2": lines(BLUE, BLACK, 2),
}

# Weights by column, relative to the even column of a chroma sample. Both rows count the same.
FILTERS = {
    "1-2-1": {-1: 1, 0: 2, 1: 1},
    "box": {0: 1, 1: 1},
    "one column": {0: 1},
    "wide": {-3: -1, -1: 9, 0: 16, 1: 9, 3: -1},
}
# ffmpeg places chroma in the middle of its two columns unless it is told otherwise. H.264 places it
# on the left one, so only the filters with LEFT are a fair comparison.
LEFT = "+accurate_rnd+full_chroma_inp+full_chroma_int:out_h_chr_pos=0:out_v_chr_pos=128"
FFMPEG = {
    "ffmpeg default": "bicubic",
    "ffmpeg bilinear, left": "bilinear" + LEFT,
    "ffmpeg bicubic, left": "bicubic" + LEFT,
    "ffmpeg lanczos, left": "lanczos" + LEFT,
}


def clamp(v, low, high):
    return max(low, min(high, v))


def round_half_up(v):
    return math.floor(v + 0.5)


def luma(r, g, b):
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255


def convert(image, weights):
    total = 2 * sum(weights.values())
    y = [[round_half_up(16 + 219 * luma(*p)) for p in row] for row in image]
    cb, cr = [], []
    for cy in range(H // 2):
        cb.append([])
        cr.append([])
        for cx in range(W // 2):
            mean = [0, 0, 0]
            for dx, weight in weights.items():
                for row in (2 * cy, 2 * cy + 1):
                    for c in range(3):
                        mean[c] += image[row][clamp(2 * cx + dx, 0, W - 1)][c] * weight / total
            grey = luma(*mean)
            cb[-1].append(clamp(round_half_up(128 + 224 * (mean[2] / 255 - grey) / 1.8556), 16, 240))
            cr[-1].append(clamp(round_half_up(128 + 224 * (mean[0] / 255 - grey) / 1.5748), 16, 240))
    return y, cb, cr


def convert_ffmpeg(image, options):
    raw = bytes(v for row in image for p in row for v in (*p, 255))
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-i", "-",
         "-vf", f"scale=out_color_matrix=bt709:out_range=tv:flags={options},format=yuv420p",
         "-f", "rawvideo", "-"], input=raw, stdout=subprocess.PIPE, check=True).stdout
    assert len(out) == W * H * 3 // 2

    def plane(at, w, h):
        return [list(out[at + row * w: at + row * w + w]) for row in range(h)]
    return plane(0, W, H), plane(W * H, W // 2, H // 2), plane(W * H * 5 // 4, W // 2, H // 2)


def smooth(plane, x, y):
    # A sample is on the even column, half way between its two rows.
    px, py = x / 2, (y - 0.5) / 2
    x0, y0 = math.floor(px), math.floor(py)
    fx, fy = px - x0, py - y0
    total = 0
    for iy, wy in ((y0, 1 - fy), (y0 + 1, fy)):
        for ix, wx in ((x0, 1 - fx), (x0 + 1, fx)):
            total += wy * wx * plane[clamp(iy, 0, H // 2 - 1)][clamp(ix, 0, W // 2 - 1)]
    return total


def simple(plane, x, y):
    return plane[y // 2][x // 2]


def back(planes, read):
    ys, cbs, crs = planes
    out = []
    for y in range(H):
        out.append([])
        for x in range(W):
            grey = (ys[y][x] - 16) / 219
            pb, pr = (read(cbs, x, y) - 128) / 224, (read(crs, x, y) - 128) / 224
            r, b = grey + 1.5748 * pr, grey + 1.8556 * pb
            g = (grey - 0.2126 * r - 0.0722 * b) / 0.7152
            out[-1].append([clamp(255 * v, 0, 255) for v in (r, g, b)])
    return out


def error(image, planes, read):
    """Root mean square error of the pixels that a filter can change, which are near an edge."""
    made = back(planes, read)
    squares, count = 0, 0
    for y in range(2, H - 2):
        for x in range(4, W - 4):
            near = [image[j][i] for j in range(y - 2, y + 3) for i in range(x - 4, x + 5)]
            if any(p != image[y][x] for p in near):
                squares += sum((a - b) ** 2 for a, b in zip(made[y][x], image[y][x])) / 3
                count += 1
    return math.sqrt(squares / count)


def main():
    for read, title in ((smooth, "smooth player"), (simple, "simple player")):
        names = [*FILTERS, *FFMPEG]
        print(f"\n| {title}: error near the edge | " + " | ".join(names) + " |")
        print("|---" * (len(names) + 1) + "|")
        sums = [0] * len(names)
        for pattern, image in PATTERNS.items():
            made = [convert(image, w) for w in FILTERS.values()] + [convert_ffmpeg(image, f) for f in FFMPEG.values()]
            errors = [error(image, planes, read) for planes in made]
            sums = [a + b for a, b in zip(sums, errors)]
            print(f"| {pattern} | " + " | ".join(f"{e:.1f}" for e in errors) + " |")
        print("| **mean** | " + " | ".join(f"{s / len(PATTERNS):.1f}" for s in sums) + " |")
    print("\nCr along one row of red to black, even column (samples 13 to 18; the edge is at 16):\n")
    image = PATTERNS["red to black, even column"]
    for name, w in FILTERS.items():
        print(f"{name:22}", convert(image, w)[2][5][13:19])
    for name, f in FFMPEG.items():
        print(f"{name:22}", convert_ffmpeg(image, f)[2][5][13:19])


main()
