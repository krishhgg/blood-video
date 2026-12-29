# FrameSink, Encoder and Muxer, version 0

These are Blood types and traits in `pkg/contract/src/media.blood`. They pass inside one process, so they have no byte form.

```text
drawing -> Frame -> FrameSink -> Encoder -> Packet -> Muxer -> file
```

A sink that writes a file is made of an encoder and a muxer. The tests have a generic one. A sink may also do without them, for a preview or raw frames.

## Frames

A `Frame` is a CPU buffer or a GPU surface. Both have a `Picture`: pixel format, colour space, alpha and visible size.

- **CPU buffer:** the bytes, and an offset and stride for each plane. A stride is the distance in bytes between rows. It is at least one row long and fits in a signed 32-bit integer. The last row needs no padding.
- **GPU surface:** a handle to a `CVPixelBuffer` backed by an IOSurface. This is macOS only. Other systems use CPU frames until a sink there needs a surface.
- **Checks:** call `Frame.check` before reading a frame. It proves that every row is inside the buffer.

| Pixel format | Planes | Colour space |
|---|---|---|
| `Rgba8`, `Bgra8` | one, 4 bytes per pixel in that memory order | `Srgb` |
| `Nv12` | Y, then Cb and Cr in pairs | `Bt709Limited` |
| `I420` | Y, Cb, Cr | `Bt709Limited` |

`Nv12` and `I420` need an even width and height. No side is over 32,768.

Alpha is `Opaque` or `Premultiplied`. `Nv12` and `I420` are always opaque. H.264 has no alpha, so its encoder refuses a frame that is not marked opaque. Chroma samples sit at the left, level with the middle of each pair of rows, which H.264 assumes by default.

A codec may store more rows than are visible, such as 1088 for 1080. That is the encoder's concern, and its decoder configuration records the crop.

## Colour conversion

The BT.709 matrix is applied directly to the sRGB-encoded values. The transfer curve is not changed. The file is tagged with BT.709 primaries, transfer and matrix, and limited range.

With R, G and B from 0 to 255:

```text
Y' = (0.2126 R + 0.7152 G + 0.0722 B) / 255
Y  = round( 16 + 219 Y')
Cb = round(128 + 224 (B/255 - Y') / 1.8556)
Cr = round(128 + 224 (R/255 - Y') / 1.5748)
```

`round(x)` is `floor(x + 1/2)`. For whole R, G and B, these integers give exactly that result. `div` rounds down, also below zero:

```text
S  = 2126 R + 7152 G + 722 B
Y  =  16 + (219 S + 1275000) div 2550000
Cb = 128 + (448 (10000 B - S) + 4731780) div 9463560
Cr = 128 + (448 (10000 R - S) + 4015740) div 8031480
```

| R, G, B | Y, Cb, Cr |
|---|---|
| 0, 0, 0 | 16, 128, 128 |
| 128, 128, 128 | 126, 128, 128 |
| 255, 255, 255 | 235, 128, 128 |
| 255, 0, 0 | 63, 102, 240 |
| 0, 255, 0 | 173, 42, 26 |
| 0, 0, 255 | 32, 240, 118 |
| 15, 23, 42 | 35, 137, 124 |

Chroma at half size is computed from filtered R, G and B, and rounded only once, at the end.

**Known difference:** the sRGB and BT.709 curves are not the same. A player that applies the BT.709 curve strictly shows mid-greys lighter: by calculation, 50% grey comes out about 12 steps of 255 higher. We will compare with real reference videos before version 1.

## Who owns a frame

1. The renderer calls `acquire`. A sink that uses surfaces hands one out from a fixed pool, which its encoder may own. A slow encoder therefore slows the renderer, and memory use stays level. A sink that takes CPU frames answers `CpuBuffer`.
   `acquire` waits for up to `timeout_ms` milliseconds, and 0 does not wait. `Busy` means that the time ran out. If you hold every surface yourself, waiting can only end in `Busy`: push or release one first.
2. The renderer draws, waits for its GPU work to complete, and calls `push`. From then on the surface belongs to the sink, even if `push` fails.
3. If the picture is not going to be pushed, the renderer calls `release`.
4. A CPU buffer stays with the renderer, which may reuse it as soon as `push` returns.
5. A `GpuFrame` can be copied, so the type cannot stop a second use. A sink or encoder therefore refuses a surface that is not handed out at the moment, and nothing changes.

`Encoder` has the same `acquire` and `release`, and `encode` follows the rules of `push`.

An encoder may work later than `push`, so errors can also come from a later call. `finish` waits for everything and fails if a picture produced no packet. A sink returns a `SinkReport`: the frames, the bytes copied from the GPU, and an `EncodeReport` if it encoded. An `EncodeReport` has the encoder's name, whether it is hardware, the frames in, the packets out and the bytes the encoder copied.

## Time

A time is a whole number of ticks. The timescale is the ticks per second, a whole number from 1 to 2^31 − 1, as in MP4 and `CMTime`. At 29.97 fps the timescale is 30000 and each frame lasts 1001 ticks. `FrameTime.of` computes this from a frame rate and frame number. An audio track's timescale is its sample rate. Sinks and encoders use the timescale they were opened with.

- `pts` is when to show a picture. `dts` is when to decode its packet. Both are signed, and a `dts` may be negative.
- Frames reach a sink or encoder in `pts` order. Packets leave an encoder in `dts` order, which differs when the encoder reorders pictures. A picture and its packet have the same `pts`, which matches them up.

## Muxer input

A muxer takes any number of tracks. Add them all, then write packets. `PacketRules` checks these rules:

- The first packet of a track is a key packet.
- In one track, `dts` always increases.
- `dts` is never later than `pts`, and the difference fits in a signed 32-bit integer.
- A packet has data and a duration.

A `pts` is also unique within its track. `PacketRules` does not check that, because it would have to remember every packet.

`write` takes the track number that `add_track` returned. A packet does not name its track, because an encoder does not know it. Packets of different tracks may arrive in any order. The muxer interleaves them.

| Track | `config` | Packet data |
|---|---|---|
| H.264 | AVCDecoderConfigurationRecord | NAL units, each after its 4-byte big-endian length |
| AAC | AudioSpecificConfig | one raw AAC frame, without an ADTS header |

## Not decided

- The filter that makes the chroma samples. The first encoder needs to settle this.
- Whether `push` should take a completion signal, so that the renderer need not wait for the GPU. Measure the wait first.
