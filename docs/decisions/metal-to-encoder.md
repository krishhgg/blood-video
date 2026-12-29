# From Metal to the hardware encoder

**Status: draft.** This page lists what the FrameSink and Encoder contracts must carry. It comes from Apple's public documentation. Nothing on it has been measured yet. Measurements and the choice of route follow with `pkg/encode_mac`.

## What a frame must carry

| Field | Why |
|---|---|
| Storage kind: GPU surface or CPU bytes | A sink that only takes bytes forces a readback. The type must make that visible. |
| Surface handle | On macOS, a `CVPixelBuffer` backed by an IOSurface. Opaque to every other part. |
| Width and height | The visible size in pixels. |
| Coded size and crop | H.264 codes 16-pixel blocks, so 1080 rows are stored as 1088. The visible size must survive. |
| Pixel format | An exact list, such as BGRA 8-bit and NV12 8-bit video range. |
| Planes, each with offset, stride and height | NV12 has two planes. The stride comes from the allocator and is often wider than the row. Never compute it from the width. |
| Primaries, transfer, matrix and range | Four separate fields, all required. A missing tag means the player guesses. |
| Chroma position | 4:2:0 needs it. H.264 assumes left if the stream does not say. |
| Alpha: opaque or premultiplied | H.264 has no alpha, so a sink for it must refuse a frame that is not opaque. |
| Frame index | Output is matched to input by this number, not by arrival order. |
| Presentation time and duration | Integer ticks and an integer timescale. 30000/1001 must stay exact. No floats. |

## Who owns the surface, and until when

1. The sink owns the pool. The renderer asks for a surface and draws into it.
2. The renderer hands it back with a completion signal for its GPU work. The sink must not encode before that signal.
3. After submission nobody may write to the surface until the encoder releases it. The encoder may keep several for prediction.
4. The surface returns to the pool on every path: success, dropped frame, error and cancel.

Asking for a surface must be able to wait or answer "none free". That is the back-pressure: the number of surfaces is fixed, so a slow encoder slows the renderer and memory stays flat.

## What the encoder must report

- Submit accepts one frame and may finish it later. Errors arrive later too, so finish must return them.
- Finish waits for every frame, then says how many went in and came out. Fewer out than in is an error.
- Each packet has a presentation time, a decode time, a duration, a keyframe flag and the bytes. With B-frames the two times differ and packets arrive in decode order.
- The parameter sets (SPS and PPS) come separately from the packets, with the NAL length size. An MP4 muxer needs them in its header.
- Whether the encoder in use is hardware, read back from the session and not assumed.
- The number of CPU readbacks and the bytes copied.
