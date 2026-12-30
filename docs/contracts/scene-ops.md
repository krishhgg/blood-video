# SceneOps, version 0

One message holds one frame's changes to the element tree, and the sounds heard in that frame. Read [the shared rules](README.md) first. Format name: `BVSO`.

| Field | Type |
|---|---|
| header | 12 bytes |
| `frame` | `u32` |
| `ops` | `Op[]` |
| `audio` | `AudioClip[]` |

The tree lasts from one message to the next. The first message builds it, and later ones change it.

**The tree after a message depends only on what is rendered at that frame, never on how it got there.** A worker that starts at frame 100 must reach the same tree as one that came from frame 0. Only node ids may differ, so nothing may depend on their values.

## Operations

An operation is a `u16` number, the `u32` id of the node it changes, then its fields in this order.

| Number | Name | Fields | Meaning |
|---|---|---|---|
| 1 | Create | `tag: str`, `source: Source?` | New element, not yet in the tree |
| 2 | CreateText | `text: str` | New text node, not yet in the tree |
| 3 | Insert | `parent: u32`, `before: u32` | Put the node in `parent` before the child `before`, or last if `before` is 0. A node that already has a parent moves. This is how children are reordered. |
| 4 | Remove | | Remove the node and everything under it for good |
| 32 | SetText | `text: str` | Replace the text of a text node |
| 33 | SetClass | `class: str` | The whole `className`. Empty means none. |
| 34 | SetStyle | `name: str`, `value: str` | Set one inline declaration. A name that is already set keeps its place and gets the new value. A new name goes last. |
| 35 | RemoveStyle | `name: str` | |
| 36 | SetAttribute | `name: str`, `value: str` | Any other attribute, such as `src` |
| 37 | RemoveAttribute | `name: str` | |
| 38 | SetSource | `source: Source?` | Replace the source position, when another JSX element now renders this node |
| 39 | SetDrawing | `width: u32`, `height: u32`, `colors: u32[]`, `shapes: Shape[]` | Everything that is on a `canvas` now, in its own pixels. It replaces what was there. |

`Source` is `file: str`, `line: u32`, `column: u32`. The file is relative to the project root. It is not empty, does not start with `/` and has no `\`. Lines and columns start at 1. Columns count UTF-16 code units, as JavaScript tools do.

`Shape` is 40 bytes, so that a sender can copy it as it is: `color: u32`, `kind: u32`, and four `f64`. `color` is a place in `colors`. Kind 0 is a rectangle: `x`, `y`, `width`, `height`. Kind 1 is a circle: `x` and `y` of its middle, `radius`, and 0. Two shapes are two entries, right after each other and with the same `color`. An ellipse is kind 2 with `x` and `y` of its middle and its two radii, then kind 3 with its turn clockwise in radians, and three times 0. A shape with four corners is kind 4 with `x` and `y` of the first two, then kind 5 with those of the others. Later shapes are on top. A colour has red in its lowest byte, then green, blue and alpha, and is not multiplied by alpha.

Reserved numbers: 1–31 tree, 32–63 properties, 64–95 media. The rest are unassigned.

## Rules

- The sender chooses node ids and never reuses one. Id 0 is the root, which always exists and is only ever a `parent`. An Insert may use 0 for `parent` and for `before`, but the node itself, its `parent` and a `before` other than 0 are three different nodes.
- `tag` and `name` are never empty.
- Style names are CSS names, such as `background-color` or `--accent`. Values are CSS text with units, such as `12px`. The JavaScript side does the conversion from React's names and numbers.
- The order of declarations matters in CSS, for example between `background` and `background-color`. After every message, an element's declarations are in the same order as in its current style object. If setting values alone does not give that order, the sender removes the declarations that are out of place and sets them again.
- A style that is not rendered at this frame is removed with RemoveStyle, never set to an empty string. An empty value would keep its place in the order.
- A SetDrawing goes to an element with the tag `canvas`. Its size is that of the attributes `width` and `height`, as a browser reads them. Sides and radii are larger than 0, and every `color` is in the list. The size has no limit here, so whoever makes a picture of this size has to refuse one that is too large, before it takes memory for it.
- Attributes have no order. An attribute that is not rendered at this frame is removed, not set to an empty string.
- After every message, all nodes are in the tree. A node that is no longer rendered has been removed.
- At most 256 levels of nodes are inside each other, not counting the root. The scene tree reports an error if there are more. The thread that lays out a frame needs 8 MiB of stack.
- `audio` lists every sound heard in this frame, not the changes since the last one. The order is that of the elements in the tree.
- The message reader checks each operation alone. The scene tree must check that ids exist, that text operations go to text nodes, that `parent` is not a text node, that a `before` other than 0 is a child of `parent`, and that an insert makes no cycle. It reports an error if not.

## Audio record

A sound that is heard in a frame has one record in that frame's message. [Sound](audio-timeline.md) says what the mixer makes of it. The records hold finished numbers, so the mixer needs to know nothing about components, sequences or functions. The writing API leaves these out: a sound that is `muted`, and the second of two equal sounds.

| Field | Type | Meaning |
|---|---|---|
| `source` | `Source?` | Where the project wrote the element, for messages |
| `asset` | `str` | Not empty. Asset URL, as listed in the bundle |
| `local_frame` | `u32` | Frames since the sound began. More than `frame` if it began before the film |
| `volume` | `f64` | Linear gain for this frame, 0 or more. 1 is unchanged |
| `mono_volume` | `f64` | A second factor, 0 or more, only for a file with one channel |
| `playback_rate` | `f64` | More than 0. It changes the pitch |
| `looped` | `bool` | The part between the trims begins again at its end |
| `trim_start` | `f64` | Frames cut from the start of the file at normal speed, from 0 to 4,294,967,295. They need not be whole |
| `trim_end` | `f64?` | Frame of the file to stop before, at normal speed. More than `trim_start`, and at most 4,294,967,295 |

## Example

`Remove` of node 4 in frame 30, 30 bytes:

```text
42 56 53 4f  00 00  00 00  1e 00 00 00   BVSO, version 0, reserved, 30 bytes
1e 00 00 00                              frame 30
01 00 00 00  04 00  04 00 00 00          1 operation: number 4, node 4
00 00 00 00                              no audio
```

The golden file is `scene.bin`. It uses every operation.
