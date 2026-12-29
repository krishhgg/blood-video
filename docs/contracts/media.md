# FrameSink, Encoder and Muxer, version 0

These are Blood types and traits in `pkg/contract/src/media.blood`. They pass inside one process, so they have no byte form.

```text
drawing -> Frame -> FrameSink -> Encoder -> Packet -> Muxer -> file
```

## Frames

A `Frame` is a CPU buffer or a GPU surface.

- **CPU buffer:** a pixel format, a colour space, a size, the bytes, and an offset and stride for each plane. A stride is the distance in bytes between rows, and is at least one row long. The last row needs no padding.
- **GPU surface:** a Metal texture or Vulkan image handle with the same description. The sender has finished drawing it before it calls `push`.
- **Lifetime:** the receiver is done with a frame when `push` or `encode` returns. An encoder that works later must copy the frame or hold its own reference.
- **Checks:** call `Frame.check` before reading a frame. It proves that every row is inside the buffer.

| Pixel format | Planes | Colour space |
|---|---|---|
| `Rgba8`, `Bgra8` | one, 4 bytes per pixel in that memory order | `Srgb` |
| `Nv12` | Y, then Cb and Cr in pairs | `Bt709Limited` or `Bt709Full` |
| `I420` | Y, Cb, Cr | `Bt709Limited` or `Bt709Full` |

`Nv12` and `I420` need an even width and height. No side is over 32,768.

RGB frames have premultiplied alpha. H.264 has no alpha, so the frame must be opaque before conversion. To convert, apply the BT.709 matrix directly to the sRGB-encoded values, without changing the transfer curve. Phase 1 output is `Bt709Limited`, and the file must say so: primaries, transfer and matrix are all BT.709, with limited range.

## Time

A time is a whole number of ticks. `timeline.Timebase` gives the ticks per second as an exact fraction, so 29.97 fps video uses 30000/1001 and one tick per frame. Audio uses its sample rate.

- `pts` is when to show a picture. `dts` is when to decode its packet. Both are signed, and a `dts` may be negative.
- Frames reach a sink or encoder in `pts` order. Packets leave an encoder in `dts` order, which differs when the encoder reorders pictures.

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

- Where chroma samples sit, and the filter that makes them. The first encoder needs to settle this.
- How a sender shares a Vulkan image's layout and synchronisation. The first Vulkan sink needs to add it.
