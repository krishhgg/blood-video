# MP4 files

`pkg/mp4` turns packets into an MP4 file. It implements the `Muxer` trait from [media.md](contracts/media.md) and never touches a file itself. `pkg/file` writes the result to disk and works with any `Muxer`. The formats come from ISO/IEC 14496-12, 14496-14 and 14496-15.

## What is in a file

| Part | How |
|---|---|
| Tracks | Any number of H.264 (`avc1`) and AAC (`mp4a`) tracks. Others are refused |
| B-frames | `ctts` holds the time from decoding to showing. Left out when it is always zero. |
| Start times | An edit list, when a track starts late, starts before zero, or decodes before it shows. What lies before zero is decoded and not shown, such as the start-up samples of AAC. |
| Start-up of AAC | A `roll` sample group (`sgpd` and `sbgp`): each packet needs the one before it. Without it, [Apple's players assume](https://developer.apple.com/documentation/quicktime-file-format/using_track_structures_to_represent_encode_delay_explictly) that the edit list still contains 2112 start-up samples and cut off that many more. |
| Colour | `colr` says BT.709 primaries, transfer and matrix, in limited range |
| Key frames | `stss`. Left out when every packet is a key packet. |
| Large files | 64-bit positions (`co64`) and media size, only when 32 bits are too few. Durations and edit times do the same. |
| Order | `ftyp`, `moov`, `mdat`. The index comes first, so a player can start before it has the whole file. |
| Tracks in the media | Chunks of up to half a second or 1 MiB, in order of decode time, whatever order the packets came in |

The film's timescale is one in which every track's times are exact: 240000 for 30000 and 48000. If that does not fit in 31 bits, edit times are rounded to the nearest tick of the finest track.

The same packets always give the same bytes. Creation times are zero.

`ctts` is always version 0, because the contract has no `dts` later than its `pts`. An encoder that reports one, such as [VideoToolbox](h264.md), shifts its decode times first.

## No gaps and no overlaps

The file has no field for a packet's duration. `stts` holds the time from one decoding to the next, and a player shows each picture until the next one starts. So the packets of a track, in the order in which they are shown, must each end where the next one starts. Otherwise the muxer stops with `Unsupported`, the track and the tick of the first gap or overlap. This is about packets, so B-frames and pictures of different lengths are fine. Tracks may start and end at different times.

**The length of the last packet.** By ISO/IEC 14496-12, the decode time of a packet is the sum of the `stts` steps before it, and the sum of all steps is the length of the media. So the last step moves no packet, and only sets the length. It is normally the duration of the last packet. If a picture that is shown later was decoded before it, the step is longer, so that the media is as long as all its packets together. Players cut a track at the end of its media, whatever the edit list says, and would otherwise show the last picture too briefly.

The error comes as soon as it is certain and not only at the end of a long render. No packet is shown before it is decoded, so once a packet with a later `dts` arrives, nothing can fill the gap any more. The muxer therefore only remembers the starts and ends that still wait for their other half, at most 64 of each in a track. H.264 holds back at most 16 pictures, so no real video comes near that. A track that needs more is refused with `Unsupported`.

To leave a pause, make the packet before it longer.

## What needs a second pass

Two things are known only after the last packet:

1. **The size of the index.** It comes before the media, so the media cannot be in its final place until then.
2. **The order of the chunks**, if one track arrives much later than another.

So media bytes first go to a temporary file. At the end they are copied behind the index into a second one. Everything else is collected on the way: sample tables, durations, key frames and 64-bit sizes need no second look at the media.

## Memory

A track holds back one chunk, which is at most 1 MiB or one larger packet. The tables grow by 4 bytes per packet, plus 4 for a key packet, 8 for each change of duration or display delay, and 32 bytes per chunk.

## A failed video leaves no video

- The final name appears only through a rename, after every byte has been written and flushed. A file that was there before stays until that moment.
- `finish_new` never replaces a file, also not one that somebody made during the render. It gives the finished file a second name, which the system refuses if the name exists, and removes the first. A disk without second names, such as one with FAT, gets a look and a rename instead. Only there a file can still be replaced, if it appears between the two.
- After any error the muxer refuses every later call, also `finish`.
- A path that cannot name a video, such as an existing folder, is refused before the first picture.
- The temporary files are in the same folder, and are called `bvideo-PROCESS-NUMBER.media` and `bvideo-PROCESS-NUMBER.part`. They are removed on every error. A process that is killed can leave them behind. The first has no header, so nothing plays it.

The tests make each disk operation fail in turn, fill the disk at different points and cut the power on a simulated disk. The final name then always holds the old file or the whole new one.

## Limits

- 4 GiB for the index, which is enough for 97 million packets in all tracks together, and 4 GiB for a packet.
- 2^31 − 1 ticks from one packet of a track to the next, the same as for a duration. This includes the last step, which sets the length.
- An AAC sample rate above 65535 does not fit its field in `mp4a`. The field is then 0, and players read the rate from the AAC configuration.
- `mp4a` gives no bit rates. The standard allows 0 for unknown or changing rates.
- The muxer checks the structure of the H.264 configuration and of each packet. It does not check that the picture size in it matches the track.

## Checking with ffmpeg

`pkg/remux/check.py` lets ffmpeg make a video with B-frames and AAC, gives only its packets to our muxer, and compares the result. Times, sizes, key frames, decoded pictures and decoded sound must all be the same. It also muxes two stored videos from Apple's hardware encoder, with and without B-frames.

```sh
blood build bvideo.remux.main --release -o remux
python3 pkg/remux/check.py ./remux
```
