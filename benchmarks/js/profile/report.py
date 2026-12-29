"""report.py PROGRAM BUNDLE TIME SAMPLES: prints the parts of a frame. profile.sh calls it."""
import bisect
import collections
import re
import subprocess
import sys

program, bundle, time_file, sample_file = sys.argv[1:]

# Bundles from the dev bundler name the file above the code of each file.
starts, files = [0], ["?"]
lines = open(bundle, encoding="utf-8").read().split("\n")
for number, line in enumerate(lines, 1):
    m = re.match(r"\s*// (?:blood-video:)?((?:npm|api|src)/\S+)$", line)
    if m:
        starts.append(number)
        files.append(m[1])

PARTS = [
    ("Project code", r"src/"),
    ("API functions the project calls", r"api/src/(interpolate|spring|easing|timeline|composition|components|delay)\."),
    ("React", r"npm/|api/src/reconciler\."),
    ("Reading styles and attributes", r"api/src/(style|sources)\."),
    ("Comparing with the last frame", r"api/src/tree\."),
    ("Writing the message", r"api/src/wire\."),
    ("Other API code", r"api/|\?"),
]


def file_of(js):
    return files[bisect.bisect_right(starts, int(js.rsplit(":", 1)[1])) - 1]


def label(js):
    name, line = js.rsplit(":", 1)
    if name == "(anonymous)":
        # The engine has no text for the names of private methods and arrow functions. Take one from the source.
        m = re.search(r"([#$\w]+)\s*(?:=|:|\()", lines[int(line) - 1])
        name = m[1] if m else name
    return f"{name}, line {line} ({file_of(js).removeprefix('api/').removeprefix('npm/')})"


def part_of(file):
    return next(name for name, pattern in PARTS if re.match(pattern, file))


symbols = []
for line in subprocess.check_output(["nm", "-n", program], text=True).splitlines():
    fields = line.split()
    if len(fields) == 3 and fields[1] in "tT" and not fields[2].startswith(("$", "ltmp")):
        name = fields[2][1:] if sys.platform == "darwin" else fields[2]
        symbols.append((int(fields[0], 16), re.sub(r"\.(\d+|part.*|constprop.*|isra.*)$", "", name)))
addresses = [a for a, _ in symbols]
end = addresses[-1] + 65536


def read(path):
    info, samples = {}, []
    for line in open(path, encoding="utf-8"):
        kind, _, rest = line.rstrip("\n").partition(" ")
        if kind == "S":
            c, _, js = rest.partition(" |")
            c = c.split()
            samples.append(([int(x, 16) for x in c], js.split()))
        elif kind == "T":
            name, *values = rest.split()
            info[name] = [float(v) for v in values]
        else:
            info[kind] = rest
    return info, samples


plain, _ = read(time_file)
info, samples = read(sample_file)
if plain["H"] != info["H"]:
    sys.exit("the two runs gave different messages")
if info["L"] != "0":
    sys.exit("too many samples, use fewer frames")
slide = int(info["A"], 16) - next(a for a, n in symbols if n == "bvjs_evaluate")


def c_name(address):
    address -= slide
    if not addresses[0] <= address < end:
        return "(system library)"
    return symbols[bisect.bisect_right(addresses, address) - 1][1]


FREEING = {"free_zero_refcount", "free_zero_refcount_objects", "js_free_value_rt", "JS_FreeValueRT", "free_object", "js_weakref_free", "free_property"}
ALLOCATING = re.compile(r"js_(def_)?(malloc|calloc|realloc)|js_mallocz|mi_|js_trigger_gc")
part, own, whole, c_self, kinds = (collections.Counter() for _ in range(5))
for c, js in samples:
    names = [c_name(c[0])] + [c_name(a - 1) for a in c[1:]]
    c_self[names[0]] += 1
    # Work in C, up to the innermost JavaScript function.
    inner = names[: next((i for i, n in enumerate(names) if n == "JS_CallInternal"), len(names))]
    code = [f for f in js if f != "C"]
    if any(n.startswith("JS_RunGC") for n in inner):
        kinds["cycle collector"] += 1
        part["Cycle collector"] += 1
        continue
    if any(n in FREEING for n in inner):
        kinds["freeing what is no longer used"] += 1
    elif any(ALLOCATING.match(n) for n in inner):
        kinds["allocating"] += 1
    elif not inner:
        kinds["running bytecode"] += 1
    else:
        kinds["built-in functions and helpers"] += 1
    if not code or any(re.match(r"bvjs?_(?!js_|protect|eval|canon|sin|cos|tan|pow|exp|log)", n) for n in inner if n not in ("bvjs_evaluate",)) and "JS_CallInternal" in names:
        part["Host (crossing in and out)"] += 1
        continue
    file = file_of(code[0])
    part[part_of(file)] += 1
    own[label(code[0])] += 1
    for f in set(code):
        whole[label(f)] += 1

total = len(samples)
ms = plain["cpu"][0]


def table(title, counter, limit=None):
    print(f"\n{title}\n")
    for name, count in counter.most_common(limit):
        print(f"{count / total * ms:8.2f} ms {count / total * 100:6.1f}%  {name}")


print(f"{info['F']} frames, messages {info['H']}")
for name in ("cpu", "wall"):
    mean, median, p95 = plain[name]
    print(f"{name:>4} time per frame: mean {mean:.2f} ms, median {median:.2f} ms, p95 {p95:.2f} ms")
print(f"{total} samples, {info['U']} more had no readable stack; the sampler slows a frame by {(info['cpu'][0] / ms - 1) * 100:.1f}%")
table("Parts", part)
table("Kind of work, across all parts", kinds)
table("JavaScript functions, own time with the built-in functions they call", own, 32)
table("JavaScript functions with everything they call", whole, 24)
table("C functions, own time", c_self, 32)
