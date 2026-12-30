# Opus sound on Linux

`pkg/codecs` makes Opus with libopus on Linux. A Mac makes AAC with its own encoder and needs none of this. [vp9.md](vp9.md) says how the library gets into the program, and [webm.md](webm.md) describes the file.

`OpusEncoder` takes samples and gives packets. The first sample is heard at time zero.

| Function | What it does |
|---|---|
| `open` | starts an encoder with a number of channels and a bit rate |
| `track` | gives the track for the file, at any time |
| `write` | takes any number of samples, and gives the packets that are full |
| `finish` | gives the last packets |
| `close` | frees the library's memory. The compiler asks for it |

## What goes in

- Mono or stereo, 32-bit floating point, one sample of each channel in turn. 1 is full volume.
- 48,000 samples a second. The encoder does not convert other rates. Whoever mixes the sound has to do that.
- Samples louder than 1 are allowed. A player may cut them off.

A sample that is not a finite number, sound that ends between two channels, and sound without any sample are errors. After an error or after `finish`, the encoder refuses every call.

## Settings

| Setting | Value | Can be changed |
|---|---|---|
| Bit rate | aims at 128 kbit/s for stereo and 64 kbit/s for mono | yes, from 6 to 510 |
| Size of a packet | free, see below | no |
| Packet | 20 ms | no |
| Effort | 10, the highest | no |
| Kind of sound | `OPUS_APPLICATION_AUDIO`, which is for music and mixed sound | no |

[RFC 6716](https://www.rfc-editor.org/rfc/rfc6716#section-2.1.1), section 2.1.1, names 64 to 128 kbit/s for stereo music and 48 to 64 for mono. We use the upper end. We have not done a listening test.

By default, libopus limits the size of each packet, which is for live calls. The [documentation of Opus](https://opus-codec.org/docs/opus_api-1.5/group__opus__encoderctls.html) calls it "Constrained VBR (default)". We lift this limit (`OPUS_SET_VBR_CONSTRAINT(0)`), so that a sound that starts or ends at once gets the bits it needs. So the real bit rate depends on the sound. Measured with stereo sound at 128 kbit/s:

| Sound | With the limit | Without it |
|---|---|---|
| Two seconds, tones that stop at once after 1.04 s | 98 kbit/s | 166 kbit/s |
| The 20 ms with that stop, error compared with the sound | 10.2 % | 4.3 % |
| 20 seconds of pink noise, whole file | 132 kbit/s | 91 kbit/s |
| The same noise, sound compared with the error | 9.1 dB | 7.3 dB |

The last line is the price: steady noise gets fewer bits and is further from the original. The noise was measured with the libopus of ffmpeg, the tones with ours. ffmpeg has no such limit by default either: [its documentation](https://ffmpeg.org/ffmpeg-codecs.html) names `vbr` `on`, "Use variable bit rate encoding (the default)", and a `compression_level` of 10, which is also our effort.

## The start and the end

The decoder drops the first 312 samples. So the first packet starts 312 samples before time zero, and the track says so. At the end, the encoder adds silence until the last sample has come out, and shortens the duration of the last packet. A player that follows the file plays exactly as many samples as went in.

## Checking the sound

`pkg/encode_frames/check.py` puts sound into complete videos and lets ffmpeg decode them, once in stereo and once in mono. A tone starts with a white picture. The two must be at most 10 ms apart, the number of samples must be exactly right, and the last 100 ms of each channel must be off by at most 10 % (the root mean square of the error, compared with that of the tone). A video whose sound is 40 ms late must be refused.
