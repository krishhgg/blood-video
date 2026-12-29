# Packets from Apple's hardware H.264 encoder

Two short videos, as `pkg/encode_mac` at commit e4cc9fe gave them. The `.txt` files are lists that `pkg/remux` reads. The `.bin` files hold the avcC record, then the packets.

| File | B-frames | Decode times |
|---|---|---|
| `mac-ip` | no | equal to the show times |
| `mac-b` | yes | 4 frames (4004 ticks) earlier than the encoder reported |

Both have 24 pictures of 320x240 at 30000/1001. Only the first packet is a key packet.

- **Settings:** `Encoder.open` with timescale 30000, frame duration 1001, bit rate 400000, `cpu_frames` on, and `reorder` off or on. The encoder sets High profile, a key frame at least every 60 frames, and BT.709 limited range.
- **Machine:** Apple M5, macOS 26.2 (25C56). `VideoToolbox` reported a hardware encoder.
- **Pictures:** made by a program, with nothing from elsewhere. The background at (x, y) is RGB (x / 4, y / 2, 120), rounded down. In picture n, a red square of 48 pixels (220, 40, 40) has its corner at (20 + 9n, 40), and a green one of 40 pixels (40, 200, 80) at (220, 10 + 7n).

A second run gave the same bytes, except for one byte in a message (SEI) that the encoder adds to the first packet. Byte 83 of each `.bin` file is that byte.
