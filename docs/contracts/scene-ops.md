# SceneOps, version 0

One message holds one frame's changes to the element tree, and the audio heard in that frame. Read [the shared rules](README.md) first. Format name: `BVSO`.

| Field | Type |
|---|---|
| header | 12 bytes |
| `frame` | `u32` |
| `ops` | `Op[]` |
| `audio` | `AudioClip[]` |

The tree lasts from one message to the next. The first message builds it, and later ones change it.

**The tree after a message depends only on what is rendered at that frame, never on how it got there.** A worker that starts at frame 100 must reach the same tree as one that came from frame 0. Only node ids may differ, so nothing may depend on their values.

If a project asks for the size of an element in the middle of a frame, the layout gets a message too. It has the changes up to then and the number of the frame, and the last message of the frame has only the rest. **Never draw the tree in between.** If [the time follows the video](../../packages/api/README.md#time-that-follows-the-video), a frame builds on all frames before it, so a worker makes them all.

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

`Shape` is 40 bytes, so that a sender can copy it as it is: `color: u32`, `kind: u32`, and four `f64`. `color` is a place in `colors`. Kind 0 is a rectangle: `x`, `y`, `width`, `height`. Kind 1 is a circle: `x` and `y` of its middle, `radius`, and 0. Later shapes are on top. A colour has red in its lowest byte, then green, blue and alpha, and is not multiplied by alpha.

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
- An element `head` that is the first child of the root holds what a script has put into `document.head`. It is no part of the video: it is not drawn, and no selector counts it. Its children are `<style>` elements, and each of their texts is read as a style sheet of its own. They count in this order, after the style sheets of the project and before every `<style>` in the video. The writing API sends no other `head` as the first child.
- At most 256 levels of nodes are inside each other, not counting the root. The scene tree reports an error if there are more. The thread that lays out a frame needs 8 MiB of stack.
- `audio` lists every clip heard in this frame, not the changes since the last one. No two records in a frame have the same `clip`. The message reader does not check this. The part that joins the records into a timeline must.
- The message reader checks each operation alone. The scene tree must check that ids exist, that text operations go to text nodes, that `parent` is not a text node, that a `before` other than 0 is a child of `parent`, and that an insert makes no cycle. It reports an error if not.

## Audio record

Provisional: the audio design is not settled. A clip that is heard in a frame has one record in that frame's message, including when it is muted.

| Field | Type | Meaning |
|---|---|---|
| `clip` | `str` | Not empty. The same for the same clip in every frame, whichever frame is evaluated first. |
| `asset` | `str` | Not empty. Asset URL, as listed in the bundle. |
| `local_frame` | `u32` | Frames since the clip began |
| `volume` | `f64` | Linear gain, 0 or more. 1 is unchanged. |
| `playback_rate` | `f64` | More than 0 |
| `muted` | `bool` | |
| `looped` | `bool` | |
| `trim_start` | `u32` | Frames cut from the start of the asset |
| `trim_end` | `u32?` | Asset frame to stop before. More than `trim_start`. |

## Example

`Remove` of node 4 in frame 30, 30 bytes:

```text
42 56 53 4f  00 00  00 00  1e 00 00 00   BVSO, version 0, reserved, 30 bytes
1e 00 00 00                              frame 30
01 00 00 00  04 00  04 00 00 00          1 operation: number 4, node 4
00 00 00 00                              no audio
```

The golden file is `scene.bin`. It uses every operation.
