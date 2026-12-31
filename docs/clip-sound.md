# The sound of a clip

`pkg/clip_sound` turns the Opus track of a WebM clip into samples. Linux only. Nothing in the render command uses it yet.

```blood
let r = bvideo.clip_sound.SoundReader.open(track, most_bytes)?
defer r.close()
while r.wants() is .Some((at, size)) { r.take(read(at, size))? }
let sound = r.finish()?
```

`track` is what [the reader of clips](clips.md) found in the file, and [opus.md](opus.md) describes the decoder. The answer has one or two channels at 48,000 samples a second. Its first sample is heard at time zero of the file.

## Rules

| What | Rule | Source |
|---|---|---|
| Start | the first real sample is heard at the time of the first block. Before it is silence | RFC 9559: `CodecDelay` is taken off the time of a block. RFC 7845, section 4.2: the decoder's first samples are dropped. In a good file both are the same length |
| Samples that only start the decoder | dropped, as many as the header says | RFC 7845, section 5.1 |
| End | `DiscardPadding` is cut from the last packet | RFC 9559 |
| A gap between two packets | the sound plays on at once, up to 200 ms in all gaps together | recorded, all three elements, one gap of 200 ms. That shorter gaps and several of them do the same is our assumption |
| Samples louder than 1 | cut at 1, before any volume | recorded, all three elements |

Everything is decoded from the first packet on, so no jump inside the file can change a sample.

## Compared with the original

Recorded with Remotion 4.0.550 on Linux x86-64, with clips of our own that have a click in every picture that is white. **The samples themselves are the same within 73 to 115 dB below the sound. Their place is not always the same:**

| | `OffthreadVideo`, `Html5Video` | `Video` of `@remotion/media` | Ours |
|---|---|---|---|
| Sound starts with the clip | exact | 0.5 ms early | exact |
| Sound starts 200 ms after the picture | 7 ms early | 0.5 ms early | exact |
| After `trimBefore` | 6.5 ms late | 0.5 ms early | exact |

We follow the file. The original's own elements do not agree with each other here, and the largest difference is a fifth of a frame at 30 pictures a second.

## What is refused

`Unsupported` names what the sound has: two different numbers for its start (the header and `CodecDelay`), a start before the clip, a volume of its own in the header, more than two channels or channels of a special kind, a header of another version, a packet of more than 61,440 bytes, gaps of more than 200 ms together, and more samples than the caller has room for. In the recording, the elements disagreed about the first of these. All three followed a volume in the header, and we do not yet.

`Damaged` names the part: the header, a packet that contradicts itself, packets that are more than 2 ms closer than their sound is long, also after a gap, and an end where more is cut than there is.

The number of samples of a packet is known from its first bytes, so the room is checked before a packet is decoded.
