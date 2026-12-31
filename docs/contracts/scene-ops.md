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
| 40 | SetAnimations | `moves: ScriptMove[]` | What the animations of scripts move on this element now. It replaces the whole list. See [Animations of scripts](#animations-of-scripts). |

`Source` is `file: str`, `line: u32`, `column: u32`. The file is relative to the project root. It is not empty, does not start with `/` and has no `\`. Lines and columns start at 1. Columns count UTF-16 code units, as JavaScript tools do.

Reserved numbers: 1–31 tree, 32–63 properties, 64–95 media. The rest are unassigned.

## Rules

- The sender chooses node ids and never reuses one. Id 0 is the root, which always exists and is only ever a `parent`. An Insert may use 0 for `parent` and for `before`, but the node itself, its `parent` and a `before` other than 0 are three different nodes.
- `tag` and `name` are never empty.
- Style names are CSS names, such as `background-color` or `--accent`. Values are CSS text with units, such as `12px`. The JavaScript side does the conversion from React's names and numbers.
- The order of declarations matters in CSS, for example between `background` and `background-color`. After every message, an element's declarations are in the same order as in its current style object. If setting values alone does not give that order, the sender removes the declarations that are out of place and sets them again.
- A style that is not rendered at this frame is removed with RemoveStyle, never set to an empty string. An empty value would keep its place in the order.
- Attributes have no order. An attribute that is not rendered at this frame is removed, not set to an empty string.
- After every message, all nodes are in the tree. A node that is no longer rendered has been removed.
- At most 256 levels of nodes are inside each other, not counting the root. The scene tree reports an error if there are more. The thread that lays out a frame needs 8 MiB of stack.
- `audio` lists every clip heard in this frame, not the changes since the last one. No two records in a frame have the same `clip`. The message reader does not check this. The part that joins the records into a timeline must.
- The message reader checks each operation alone. The scene tree must check that ids exist, that text operations go to text nodes, that `parent` is not a text node, that a `before` other than 0 is a child of `parent`, and that an insert makes no cycle. It reports an error if not.

## Animations of scripts

A script can start an animation with `element.animate()`. Its values are sent as inline styles, like all others. But a browser also draws the element in another way while it runs, for example by itself on whole pixels ([Pictures](display-list.md#pictures)). `SetAnimations` says so. `ScriptMove` is:

| Field | Type | Meaning |
|---|---|---|
| `name` | `str` | `filter`, `opacity`, `rotate`, `scale`, `transform` or `translate`. Animations of other properties are not sent. |
| `is_over` | `bool` | Whether every animation of this property has ended, and it only holds its last value |
| `values` | `str[]` | The value of each keyframe, as CSS text, in the order of the keyframes. At least one, and none is empty |

- A property is in the list from the call of `animate()` until the animation is canceled, or until it ends without `fill: forwards` or `both`. A pause changes nothing, and neither does a delay.
- After the end with `forwards` or `both`, `is_over` is true. An animation without a duration, or with 0 iterations, is over from the start.
- If several animations move the same property, `values` has those of all of them, the older ones first, and `is_over` is true only if all are over.
- The keyframes count, and not only the value of this frame: an element that grows from `scale(0.5)` to `scale(1.5)` is placed in another way at 1 than one without an animation.
- Each `name` occurs at most once, and the names are in the order of the alphabet.
- Like every operation, it is sent only when the list changes. An element without such an animation gets none, and an empty list ends one.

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
