# Files in real players

ffmpeg reading a file does not mean that a player shows it. `pkg/encode_frames/players` therefore plays two short files from our encoder in real programs and measures what comes out.

**These are automatic tests. Nobody has watched or listened.** A person has to do that before a release.

## The files

`pkg/encode_frames/check.py` makes five files of 5 seconds, 640x360 at 30 pictures a second:

| File | From | What for |
|---|---|---|
| `sound.webm` | our encoder | VP9 with Opus in stereo |
| `silent.webm` | our encoder | VP9 without a sound track |
| `wrong.webm` | our encoder | every picture one too late and the sound 40 ms too late. A test that accepts it is broken |
| `reference.webm` | ffmpeg | the same codecs. A fault that shows here too is not in our file |
| `control.mp4` | ffmpeg | H.264 with AAC. It shows that a player that refuses WebM was asked in the right way |

## What is checked

In a browser:

- `canPlayType`, and that the file plays to its end
- the length, within 50 ms
- pictures 15, 75 and 135 after a jump: the right picture, its 16 squares within 12 of 255, and a mean error of at most 6
- the decoded sound: 240,000 samples, a tone that starts at 2 seconds, within 10 ms, and its level in both channels, within 10 %

VLC has no such interface. It writes its pictures as PNG files and its sound as a WAV file. At least 140 of the 150 pictures have to be there, because VLC leaves some out on a slow machine. AVFoundation, the media system of macOS, is asked directly whether it can play the file.

These lines were written down before the first run.

## Results

**On a Mac:** a `.webm` file does not open in programs that use macOS's own media system. That was measured with AVFoundation. QuickTime Player itself was not tested. The file plays in Firefox and Chrome. The same system opened an MP4 file with H.264 and AAC, which came from ffmpeg. Our render command is to write MP4 on a Mac, but it writes no video file there yet.

One run for each line of the table, and two for Safari, on 30 December 2026, on GitHub's machines. Ubuntu is 24.04 on x86-64, macOS is 15.8.3 on Apple silicon in a virtual machine.

| Player | Version | System | `sound.webm` | `silent.webm` |
|---|---|---|---|---|
| Chrome | 158.0.8127.88 | Ubuntu | **24 samples too few**, the rest right | right |
| Chrome | 159.0.8154.59 | macOS | **24 samples too few**, the rest right | right |
| Edge | 158.0.4370.45 | Ubuntu | **24 samples too few**, the rest right | right |
| Firefox | 161.0 | Ubuntu | right | right |
| Firefox | 162.0 | macOS | right | right |
| VLC | 3.0.20 | Ubuntu | **colours in the PNG files up to 36 off**, sound right | **colours in the PNG files up to 36 off** |
| VLC | 3.0.24-rc1 | macOS | **the same colours, and only 132 of 150 pictures**, sound right | **the same colours, and only 132 of 150 pictures** |
| AVFoundation | macOS 15.8.3 | macOS | **refused: "Cannot Open"** | **refused: "Cannot Open"** |
| Safari | 27.2 | macOS | **not tested**: no answer | **not tested** |

Chrome, Edge, Firefox and VLC refused `wrong.webm` for the right reason. In VLC only the late sound shows it.

**WebM in AVFoundation.** It refuses ffmpeg's WebM file in the same words as ours, "Cannot Open".

**Safari.** It opened the page of the test. While it measured the first file, `sound.webm`, it gave no answer within 150 seconds, and the test stopped there. An earlier run got no answer either. This says neither that Safari plays the file nor that it does not.

**24 samples at the start.** Chromium, and with it Chrome and Edge, gives 239,976 samples instead of 240,000 when a page decodes the whole sound. That is half a millisecond. They are missing before the tone: it starts at 1.9996 seconds there and at 2.0001 in Firefox, which is a difference of 24 samples. Chrome and Edge do the same with ffmpeg's file, and Firefox gives all 240,000 for both. Whether they are missing in the running video too was not measured.

**Colours in VLC.** Our files say BT.709. VLC writes its PNG files with the numbers of BT.601, an older rule: by that rule they are within 4. ffmpeg's file is off by the same 36, and converting our file with BT.601 on purpose gives 36 as well. This says nothing about the colours in VLC's window, which we have not checked.

**Pictures in VLC on macOS.** VLC wrote 132 different pictures of 150 from our files, and the line was 140, so this is a miss. From ffmpeg's file it wrote 115. The machine was slow: Chrome needed 10 seconds there to play the 5-second files with sound, also the MP4 file. On Ubuntu VLC wrote 146.

**Not measured:**

- what is on the screen or comes out of the loudspeaker. The browsers' pictures were read back from the page and their sound was decoded by it. VLC's came from the files that it wrote
- Safari, QuickTime Player, Windows, phones and televisions
- long files, other sizes and frame rates, and whether a player drops pictures while it plays
- a second run of the others, so how much the results vary

## Running it

```sh
blood build bvideo.encode_frames.main --release -o encode_frames
python3 pkg/encode_frames/check.py ./encode_frames players files
node pkg/encode_frames/players/browsers.mjs files chrome firefox
python3 pkg/encode_frames/players/vlc.py cvlc files
```

A browser needs its WebDriver program. CI does not run this, because a new version of a browser could then stop a change that has nothing to do with it.
