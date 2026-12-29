# FrameSink, Encoder and Muxer, version 0

These are Blood types and traits in `pkg/contract/src/media.blood`. They pass inside one process, so they have no byte form.

```text
drawing -> Frame -> FrameSink -> Encoder -> Packet -> Muxer -> file
```

## Frames

A `Frame` is a CPU buffer or a GPU surface. Both have a `Picture`: pixel format, colour space, alpha and visible size.

- **CPU buffer:** the bytes, and an offset and stride for each plane. A stride is the distance in bytes between rows, and is at least one row long. The last row needs no padding.
- **GPU surface:** a handle to a `CVPixelBuffer` backed by an IOSurface on macOS, or to a Vulkan image.
- **Checks:** call `Frame.check` before reading a frame. It proves that every row is inside the buffer.

| Pixel format | Planes | Colour space |
|---|---|---|
| `Rgba8`, `Bgra8` | one, 4 bytes per pixel in that memory order | `Srgb` |
| `Nv12` | Y, then Cb and Cr in pairs | `Bt709Limited` or `Bt709Full` |
| `I420` | Y, Cb, Cr | `Bt709Limited` or `Bt709Full` |

`Nv12` and `I420` need an even width and height. No side is over 32,768.

Alpha is `Opaque` or `Premultiplied`. `Nv12` and `I420` are always opaque. H.264 has no alpha, so its encoder refuses a frame that is not marked opaque. Chroma samples sit at the left, level with the middle of each pair of rows, which H.264 assumes by default.

A codec may store more rows than are visible, such as 1088 for 1080. That is the encoder's concern, and its decoder configuration records the crop.

To convert, apply the BT.709 matrix directly to the sRGB-encoded values, without changing the transfer curve. Phase 1 output is `Bt709Limited`, and the file must say so: primaries, transfer and matrix are all BT.709, with limited range.

## Who owns a frame

1. The renderer calls `acquire`. A sink that uses surfaces hands one out from its own fixed pool, or answers `Busy`. A slow encoder therefore slows the renderer, and memory use stays level. A sink that takes CPU frames answers `CpuBuffer`.
2. The renderer draws, waits for its GPU work to complete, and calls `push`. From then on the surface belongs to the sink, even if `push` fails.
3. If the picture is not going to be pushed, the renderer calls `release`.
4. A CPU buffer stays with the renderer, which may reuse it as soon as `push` returns.

An encoder may work later than `push`, so errors can also come from a later call. `finish` waits for everything and fails if a picture produced no packet. It returns an `EncodeReport`: the encoder's name, whether it is hardware, the frames in, the packets out and the bytes copied from the GPU.

## Time

A time is a whole number of ticks. `timeline.Timebase` gives the ticks per second as an exact fraction, so 29.97 fps video uses 30000/1001 and one tick per frame. Audio uses its sample rate.

- `pts` is when to show a picture. `dts` is when to decode its packet. Both are signed, and a `dts` may be negative.
- Frames reach a sink or encoder in `pts` order. Packets leave an encoder in `dts` order, which differs when the encoder reorders pictures. A picture and its packet have the same `pts`, which matches them up.

## Muxer input

A muxer takes any number of tracks. Add them all, then write packets. `PacketRules` checks these rules:

- The first packet of a track is a key packet.
- In one track, `dts` always increases.
- `dts` is never later than `pts`.
- A packet has data and a duration.

Packets of different tracks may arrive in any order. The muxer interleaves them.

| Track | `config` | Packet data |
|---|---|---|
| H.264 | AVCDecoderConfigurationRecord | NAL units, each after its 4-byte big-endian length |
| AAC | AudioSpecificConfig | one raw AAC frame, without an ADTS header |

## Not decided

- The filter that makes the chroma samples. The first encoder needs to settle this.
- Whether `push` should take a completion signal, so that the renderer need not wait for the GPU. Measure the wait first.
- How a sender shares a Vulkan image's layout and synchronisation. The first Vulkan sink needs to add it.
