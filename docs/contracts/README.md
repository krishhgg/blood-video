# Contracts, version 0

These are the formats and types that pass between the parts of Blood Video. The code is in `pkg/contract`, namespace `bvideo.contract`, except for the font lock file, which only the bundler reads.

They are drafts. A v0 format can change in any pull request that also updates its page, its code and its golden files. We freeze them after real code has used them.

| Contract | From | To | Form |
|---|---|---|---|
| [Bundle](bundle.md) | bundler | JavaScript engine and loaders | folder with JSON |
| [SceneOps](scene-ops.md) | JavaScript | Blood layout | binary |
| [DisplayList](display-list.md) | layout and text | drawing | binary |
| [FrameSink, Encoder and Muxer](media.md) | drawing | video file | Blood types |
| [Diagnostics](diagnostics.md) | every part | people and tools | text, JSON |
| [Font lock file](font-lock.md) | project | bundler | JSON, written for people |

[Sound](audio-timeline.md) says what the audio records of SceneOps mean, and where a time is rounded to a sample. [Pictures of a video](video.md) is a provisional note, not a contract.

## Rules for the binary formats

- All numbers are little-endian. There is no padding or alignment.
- `u8`, `u16` and `u32` are unsigned integers. `f32` and `f64` are IEEE 754.
- A float must be finite. Write negative zero as zero. The reader refuses NaN, infinities and negative zero, so equal values always have equal bytes.
- `bool` is a `u8`, 0 or 1.
- `str` is a `u32` byte length, then that many bytes of UTF-8. JavaScript's `TextEncoder` output is always valid.
- `T?` is a `bool`, then `T` if it is 1.
- `T[]` is a `u32` count, then the items.

Every message starts with this 12-byte header:

| Offset | Type | Value |
|---|---|---|
| 0 | 4 bytes | format name in ASCII |
| 4 | `u16` | version, 0 |
| 6 | `u16` | reserved, 0 |
| 8 | `u32` | length of the whole message in bytes, header included |

Limits: 64 MiB for a message and 1,048,576 items in one list.

The reader refuses anything it does not know: another version, an unknown number, a non-zero reserved field or bytes left over. It never skips a record, because a skipped record is a wrong picture. Numbers are never reused. After the freeze, new numbers may be added: commands, ops, and kinds inside a value such as a paint. The fields and the meaning of an existing number never change. A reader that does not know a number refuses the message. The writer checks the same rules, so it cannot produce a message that the reader refuses.

## Rules for JSON

Every value has exactly one JSON text, so files can be compared and hashed as bytes:

- Keys are in the documented order, and all are present. A missing value is `null`. Only [two keys of a diagnostic](diagnostics.md#json) can be left out.
- There are no spaces or line breaks between tokens, and no newline at the end.
- Text is UTF-8. Characters are written as themselves. Only `"`, `\` and U+0000 to U+001F are escaped: `\"`, `\\`, `\b`, `\t`, `\n`, `\f`, `\r`, and `\u001f` with lowercase digits for the rest.
- Integers are plain digits.
- Text has no lone surrogates. Replace them with U+FFFD first.

This is what JavaScript's `JSON.stringify` writes for an object whose keys were added in that order. The reader refuses any other form: it encodes what it read and compares the bytes. The examples on these pages have line breaks for reading only. A document is at most 16 MiB.

## Golden files

`pkg/contract/golden/` holds a file for each format that has bytes or text. `make.py` in that folder writes them from these pages without using the Blood code, and the Blood tests compare the bytes in both directions. A writer in another language should build the values listed in `make.py` and produce the same bytes. This checks a JSON file with Node:

```sh
node -e 'const t = require("fs").readFileSync(process.argv[1], "utf8"); process.exit(JSON.stringify(JSON.parse(t)) === t ? 0 : 1)' pkg/contract/golden/bundle.json
```
