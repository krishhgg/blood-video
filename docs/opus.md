# Opus sound on Linux

`pkg/codecs` makes and reads Opus with libopus on Linux. A Mac makes AAC with its own encoder and needs none of this. [vp9.md](vp9.md) says how the library gets into the program, and [webm.md](webm.md) describes the file.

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
| Bit rate | 128 kbit/s for stereo and 64 kbit/s for mono, on average | yes, from 6 to 510 |
| Packet | 20 ms | no |
| Effort | 10, the highest | no |
| Kind of sound | `OPUS_APPLICATION_AUDIO`, which is for music and mixed sound | no |

[RFC 6716](https://www.rfc-editor.org/rfc/rfc6716#section-2.1.1), section 2.1.1, names 64 to 128 kbit/s for stereo music and 48 to 64 for mono. We use the upper end. We have not done a listening test.

## From packets to samples

`OpusDecoder` takes one packet after the other and gives its samples, at 48,000 a second, one of each channel in turn. Nothing uses it yet. It knows no file: the samples before the first real one and after the last are among them, and whoever reads the file has to drop them.

| Function | What it does |
|---|---|
| `open` | starts a decoder for one or two channels, as the header of the track says. A packet with the other number is turned into it by the library |
| `decode` | adds the samples of the next packet to a list. After an error the decoder refuses every call, because each packet builds on the one before |
| `close` | frees the library's memory. The compiler asks for it |

`opus_samples` says how many samples a packet has, from its first bytes. So the length of a whole sound is known before anything is decoded. It checks the seven requirements of [RFC 6716](https://www.rfc-editor.org/rfc/rfc6716#section-3.4), section 3.4, among them at most 120 ms, and refuses a packet of more than 61,440 bytes, the size that [RFC 7845](https://www.rfc-editor.org/rfc/rfc7845#section-6), section 6, asks every decoder to take. The library never sees a packet that fails here.

## How the library is built

`build.sh` turns off the code that libopus has for single kinds of processors, and tells the compiler not to join a multiplication with an addition: `--disable-asm --disable-rtcd --disable-intrinsics` and `-ffp-contract=off`. With its usual settings, the library decodes the same packet to slightly different samples on x86-64 and arm64. Now they are the same, bit by bit, and so are the packets that it encodes from the same samples.

`check.sh` tests both with 13 short sounds, against one list of SHA-256 in the repository. CI does that on both kinds of machine. The packets use all three ways of Opus to code a sound, and frames of 2.5 to 60 ms. That is a sample and no proof: another compiler or another sound could still differ.

Encoding takes 0.39 instead of 0.35 seconds of processor time for a minute of stereo sound, measured on Linux arm64.

## The start and the end

The decoder drops the first 312 samples. So the first packet starts 312 samples before time zero, and the track says so. At the end, the encoder adds silence until the last sample has come out, and shortens the duration of the last packet. A player that follows the file plays exactly as many samples as went in.

## Checking the sound

`pkg/encode_frames/check.py` puts sound into complete videos and lets ffmpeg decode them, once in stereo and once in mono. A tone starts with a white picture. The two must be at most 10 ms apart, the number of samples must be exactly right, and the last 100 ms of each channel must be off by at most 10 % (the root mean square of the error, compared with that of the tone). A video whose sound is 40 ms late must be refused.
