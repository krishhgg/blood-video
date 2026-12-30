# FrameSink, Encoder and Muxer, version 0

The types are in `pkg/contract/src/media.blood`. They pass inside one process, so they have no byte form.

```text
drawing -> Frame -> FrameSink -> Encoder -> Packet -> Muxer -> file
```

A sink that writes a file is made of an encoder and a muxer. A sink may also do without them, for a preview or raw frames.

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

Chroma at half size is computed from filtered R, G and B, and rounded only once, at the end. The filter weighs three columns 1, 2, 1 and two rows 1, 1. That puts the sample on the left column of its pair, as H.264 assumes by default. For the chroma sample at column `i` and row `j`, with `x = 2i` and `y = 2j`:

```text
R8 = R(x-1, y)   + 2 R(x, y)   + R(x+1, y)
   + R(x-1, y+1) + 2 R(x, y+1) + R(x+1, y+1)      G8 and B8 in the same way
S8 = 2126 R8 + 7152 G8 + 722 B8
Cb = 128 + (448 (10000 B8 - S8) + 37854240) div 75708480
Cr = 128 + (448 (10000 R8 - S8) + 32125920) div 64251840
```

At the left edge, where there is no column `x-1`, use column `x` instead. `R8`, `G8` and `B8` are 8 times the filtered colour and are not divided first. The products need 64-bit integers. For example, two red columns (255, 0, 0) after a black one give Cb 109 and Cr 212.

A frame that is already `Nv12` or `I420` is not filtered again.

**Known difference:** the sRGB and BT.709 curves are not the same. A player that applies the BT.709 curve strictly shows mid-greys lighter: by calculation, 50% grey comes out about 12 steps of 255 higher. We will compare with real reference videos before version 1.

## Functions of a sink and an encoder

A Blood 0.0.23 trait cannot have `needs`, so nothing that touches a file, a C library or a GPU can implement one. Each sink and encoder is therefore its own type with the functions below, plus the `needs` of its platform. The names, arguments, errors and rules are the same everywhere. The render command picks one with a `match` over those in the build.

For a frame sink `S`:

```blood
fn S.acquire(mut s: S, timeout_ms: u32) -> Target fails { MediaError }
fn S.push(mut s: S, frame: Frame, pts: i64, duration: u64) -> () fails { MediaError }
fn S.release(mut s: S, surface: GpuFrame) -> () fails { MediaError }
fn S.finish(mut s: S) -> SinkReport fails { MediaError }
```

For an encoder `E`:

```blood
fn E.acquire(mut e: E, timeout_ms: u32) -> Target fails { MediaError }
fn E.encode(mut e: E, frame: Frame, pts: i64, duration: u64, mut out: Vec<Packet>) -> () fails { MediaError }
fn E.release(mut e: E, surface: GpuFrame) -> () fails { MediaError }
fn E.finish(mut e: E, mut out: Vec<Packet>) -> EncodeReport fails { MediaError }
fn E.track(e: E) -> Track fails { MediaError }
```

For each picture, in this order:

1. **`acquire`** says where to draw. A sink or encoder that uses surfaces hands one out from a fixed pool. A slow encoder therefore slows the renderer, and memory use stays level. One that takes CPU frames answers `CpuBuffer`. An encoder takes only one of the two kinds for a whole video, and refuses a frame of the other kind with `Invalid`.
   It waits for up to `timeout_ms` milliseconds, and 0 does not wait. `Busy` means that the time ran out. If you hold every surface yourself, waiting can only end in `Busy`: push or release one first.
2. The renderer draws, and waits for its GPU work to complete.
3. **`push`** or **`encode`** takes the picture. From then on a surface belongs to the pool's owner, even if the call fails. A CPU buffer stays with the renderer, which may reuse it as soon as the call returns.
   Or **`release`** gives back a surface that will not be used.

After the last picture, call **`finish`** once. It waits for everything and fails if a picture gave no packet. An encoder may work later than `encode`, so any call can report an earlier error.

`encode` and `finish` append packets to `out` in decode order. `track` fails with `Invalid` until the first packet exists, because some encoders only know their configuration then.

A `SinkReport` has the frames, the bytes copied from the GPU, and an `EncodeReport` if the sink encoded. An `EncodeReport` has the encoder's name, whether it is hardware, the frames in, the packets out and two byte counts. The name and the hardware flag are read back from the encoder, never assumed.

| Count | What it counts |
|---|---|
| `readback_bytes` | Pixel bytes copied from GPU surfaces to CPU memory. It is 0 when a GPU frame stays on the GPU. |
| `uploaded_bytes` | Pixel bytes written from CPU frames into the encoder's own surfaces or buffers. It is 0 when every frame is a GPU frame. |

Both count the bytes of the visible pixels at the place they are written to, without row padding, once for each copy. A conversion on the CPU that writes into such a buffer counts too. Copies hidden inside a codec library are not counted.

### Shared rules

`FrameRules` is a pure value that checks these rules for an encoder, as `PacketRules` does for a muxer. It is not for a sink that makes no packets: it would wait for a packet for every picture. It stays in version 1 only if it makes other encoders shorter too.

| Call | When | Refuses |
|---|---|---|
| `hand_out` | `acquire` gives a surface | |
| `take_back` | first, when a surface comes back | a surface that is not handed out. A `GpuFrame` can be copied, so its type cannot stop a second use. |
| `push` | before encoding a picture | a frame that breaks a rule, a duration that a packet cannot have, or a `pts` that does not increase |
| `packet` | for each packet from the encoder | a packet with no picture waiting for it |
| `finish` | after the last packet | a picture that gave no packet |

A sink that hands its frames to an encoder leaves these calls to the encoder.

## Time

A time is a whole number of ticks. The timescale is the ticks per second, a whole number from 1 to 2^31 − 1, as in MP4 and `CMTime`. At 29.97 fps the timescale is 30000 and each frame lasts 1001 ticks. `FrameTime.of` computes this from a frame rate and frame number, and refuses a duration that a packet cannot have. An audio track's timescale is its sample rate. Sinks and encoders use the timescale they were opened with.

A composition gives its rate as a decimal number. One that is less than 0.0005 away from n × 1000/1001 stands for it, such as 29.97, 23.976, 59.94 and 119.88. Every other rate stays as written, because the project's code computes its times with that number: 23.98 is 1199/50. A rate is above 0 and at most 1000. Its fraction has a denominator of at most 1000, or of 1001 if it stands for n × 1000/1001. All others are refused with BV3010, such as 24.0001, which is 240001/10000.

A composition has at most 4,294,967,295 frames, because a frame is counted in 32 bits. The writing API takes one more, and the render command refuses it with BV3010.

- `pts` is when to show a picture. `dts` is when to decode its packet. Both are signed, and a `dts` may be negative.
- An encoder whose decode times start at zero may report a `dts` later than the `pts`. The encoder, not the muxer, corrects this: it subtracts one fixed amount from every `dts`, large enough that `dts` is never later than `pts`.
- Frames reach a sink or encoder in `pts` order. Packets leave an encoder in `dts` order, which differs when the encoder reorders pictures. A picture and its packet have the same `pts`, which matches them up.

## Muxer

`Muxer` is a trait, because it is pure: it returns bytes, and the caller writes them. It uses two temporary files in the folder of the final file:

1. **The media file.** After each `write`, add the bytes in `media` to its end, then clear `media`. It has no header, so it never looks like a video.
2. **The finished file.** `finish` gives the last media bytes, then the whole file as a list of `Piece` values: new bytes, or a range of the media file. Add the last media bytes first, then write the pieces in order.

The index can therefore come before the media, and tracks can be put in time order at the end.

- Every `Media` piece lies inside the media file, and each media byte is used at most once.
- Rename the finished file to its final name only after the last write has succeeded, and never after an error. A file with the final name is therefore always complete. Then delete the media file.
- After an error from `write` or `finish`, the muxer refuses every later call. Otherwise a caller that ignored the error could get a file with a missing picture. `PacketRules` does this for its own errors, for errors that the muxer reports to it with `stop`, and after `finish`.
- Only the index and at most one chunk per track stay in memory. A chunk is about half a second or 1 MiB, whichever is less.

The cost is one more copy of the media at the end, and disk space for the media twice while that runs.

A muxer takes any number of tracks. A track can be added until `finish`, also after packets of other tracks, because the index is written last. The file is the same as if the track had been there from the start. A track that never gets a packet is an error. `PacketRules` checks these rules:

- The first packet of a track is a key packet.
- In one track, `dts` always increases.
- `dts` is never later than `pts`, and the difference fits in a signed 32-bit integer.
- A packet has data, and a duration from 1 to 2^31 − 1 ticks. That fits an MP4 sample duration and a `CMTime`.
- In one track, no two packets have the same `pts`.

In the order in which they are shown, the packets of a track may have a gap or an overlap between them. A muxer whose format cannot say that refuses it with `Unsupported`, and names the track and the time. It never changes a duration silently. The time between two `dts` says nothing about this, because packets with B-frames are decoded in another order.

`write` takes the track number that `add_track` returned. A packet does not name its track, because an encoder does not know it. Packets of different tracks may arrive in any order. The muxer interleaves them.

| Track | `config` | Packet data |
|---|---|---|
| H.264 | AVCDecoderConfigurationRecord | NAL units, each after its 4-byte big-endian length |
| AAC | AudioSpecificConfig | one raw AAC frame, without an ADTS header |
| VP9 | the "VP9 Codec Feature Metadata" of the [WebM container guidelines](https://www.webmproject.org/docs/container/): profile, bit depth and chroma position, and the level if the encoder knows it | what libvpx gives for one shown picture. It may hold hidden pictures before that one |
| Opus | the identification header of [RFC 7845](https://www.rfc-editor.org/rfc/rfc7845#section-5.1), section 5.1 | one Opus packet |

- **VP9:** a picture is shown when it is decoded, so `dts` is the same as `pts`. The first show time does not have to be 0.
- **Opus:** the timescale is always 48,000, whatever rate the sound had before. The decoder drops the first samples, whose number is the "pre-skip" in the header. They come before time zero, like the start-up samples of AAC.
- A muxer refuses a track that its format cannot hold with `Unsupported`. The MP4 muxer takes H.264 and AAC. The [WebM writer](../webm.md) takes VP9 and Opus.

## Not decided

- Whether `push` and `encode` should take a completion signal, so that the renderer need not wait for the GPU. Measure the wait first.
- Whether to keep the second copy of the media. We will measure it on a long video. A later version may skip it.
