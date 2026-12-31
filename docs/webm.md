# WebM files

`pkg/webm` turns packets into a WebM file. It implements the `Muxer` trait from [media.md](contracts/media.md) and never touches a file itself. `pkg/file` writes the result to disk, as it does for [MP4](mp4.md). An error therefore leaves no video, and never half of one.

The format comes from these public documents:

- [RFC 8794](https://www.rfc-editor.org/rfc/rfc8794) (EBML) and [RFC 9559](https://www.rfc-editor.org/rfc/rfc9559) (Matroska)
- the Matroska codec mappings, [draft-ietf-cellar-codec-22](https://datatracker.ietf.org/doc/draft-ietf-cellar-codec/22/)
- the [WebM container guidelines](https://www.webmproject.org/docs/container/)
- the VP9 bitstream specification, section 6.2, for the first bits of a frame
- [RFC 6716](https://www.rfc-editor.org/rfc/rfc6716) and [RFC 7845](https://www.rfc-editor.org/rfc/rfc7845) (Opus)

## What is in a file

| Part | How |
|---|---|
| Tracks | At most one VP9 track, and up to 126 tracks in all. The others are Opus, mono or stereo. Everything else is refused |
| Order | EBML header, seek head, info, tracks, cues, clusters. The index comes first, so a player can start and jump before it has the whole file |
| Times | Whole milliseconds, as the WebM guidelines ask. Each time is the nearest millisecond to the exact one |
| Frame rate | `DefaultDuration`, in nanoseconds. All pictures of a file have the same length |
| Colour | BT.709 primaries, transfer and matrix, limited range, 8 bits, chroma at the left and between two rows |
| VP9 level | Only if the encoder gives one. It depends on the size of every picture, so it may be known only at the end, when the track already exists |
| Clusters | A new one at each key picture, and otherwise after 5 seconds or 5,000,000 bytes, whichever comes first. One larger picture has a cluster of its own |
| Index (`Cues`) | Every key picture. In a file without pictures, every cluster |
| Sizes | All known, none left open |

The same packets always give the same bytes, in whatever order the tracks arrive. The file has no date, and its track IDs are the track numbers and not random.

## Sound and pictures together

At the same time, sound comes before the picture. The sound that is heard when a key picture appears goes into that picture's cluster, because the guidelines ask for it. There is one exception: if another picture lies between the two, the sound stays in the cluster before. Times in a file must not go back, and that rule is the stronger one. Sound that has ended when the picture appears stays before it, however long the pause is. A block says its time in its cluster with 15 bits, so at most 32,767 ms. The writer stops with an error if a time does not fit there, and never cuts it.

**The first sound.** An Opus decoder drops some samples at the start, 312 of them with libopus at its usual settings. In the contract they come before time zero. WebM cannot say that. It stores the sound that much later and says so in `CodecDelay`, which a player takes off again.

**The last sound.** An Opus packet always holds a fixed length, mostly 20 ms, and the sound may end inside it. `DiscardPadding` says how much of the last packet is not to be played. So the sound is exactly as long as it should be. Only the last packet may be cut.

## What is refused

`Unsupported`, with the track and the tick where that helps:

- a gap or an overlap between two packets of a track
- a decode time that differs from the show time. A WebM block has only one time
- pictures of different lengths, or shorter than 1 ms
- a picture before time zero, or sound earlier than the samples that the decoder drops
- a time after 9,223,372,036,854 ms. Players count nanoseconds in 63 bits
- VP9 with a profile other than 0, and Opus with more than two channels

`Invalid`: a configuration or a packet that contradicts itself or its track. The writer reads the first byte of each VP9 packet and the first two of each Opus packet. So a wrong key flag or a wrong length of sound stops the video and does not get into the file. It does not compare the picture size inside the VP9 data with that of the track.

## Memory

The media bytes go to disk at once. In memory stay 32 bytes for each packet, and at the end the heads of the blocks, a few bytes for each packet, until the file is written.

## Checking with ffmpeg

`pkg/remux/check_webm.py` lets ffmpeg encode VP9 with hidden pictures, and Opus. It gives only the packets to our muxer and compares the result. Packet bytes, sizes, key pictures, decoded pictures and decoded sound must be the same, and times the same to the nearest millisecond. The sound must have exactly as many samples as went in. Jumps into the file must show the right picture. ffmpeg must give no warning that it does not also give for a WebM file that it made itself from the same packets.

```sh
blood build bvideo.remux.main --release -o remux
python3 pkg/remux/check_webm.py ./remux
```

ffmpeg 8.0.1 prints "Error parsing Opus packet header" for our files. It says the same about its own WebM file of the same packets, so this is not a fault in ours. The check of complete videos accepts only this one text, once, and only if ffmpeg also says it about a file that it encoded itself. It then still counts the decoded samples and compares the last ones. ffmpeg 6.1.1 does not print the message.

This shows that ffmpeg reads the files. [vp9.md](vp9.md) has the check of complete videos and says where VP9 misses our lines, such as single pixels in flat areas that are off by up to 17 of 255, and [opus.md](opus.md) is about their sound. [players.md](players.md) has the results in browsers and VLC. Chromium decodes 24 samples too few at the start, also with ffmpeg's file.
