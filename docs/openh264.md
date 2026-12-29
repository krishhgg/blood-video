# H.264 on Linux with Cisco's OpenH264

H.264 is covered by patents. Cisco offers a ready-made encoder library, OpenH264, and pays the fees of one patent licence for it, the AVC/H.264 Patent Portfolio License from MPEG LA, under certain conditions. Blood Video can use that library to make H.264 video on Linux. It is in `pkg/openh264`.

## Read this before you use it

**Cisco's patent licence covers personal use without payment, and nothing else.** In its own words, the licence is "for the personal use of a consumer or other uses in which it does not receive remuneration", and "no license is granted or shall be implied for any other use". If you earn money with the videos, or make them for a business, ask a lawyer or the patent pool whether you need your own licence. This page is not legal advice.

`openh264 notice` prints Cisco's complete terms. They are also in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md), and come from https://www.openh264.org/BINARY_LICENSE.txt, read on 29 December 2026.

## Nothing happens without you

- Blood Video never downloads the library by itself. A render that needs it stops with BV6001 and says what to do.
- `openh264 install` shows the terms and asks. Only the answer `yes` starts the download. `--accept` answers in advance, for scripts.
- The library is not in this repository or in any release.
- Everything that does not make H.264 works without it.

```sh
openh264 status     # installed? turned on?
openh264 install    # show the terms, ask, download, check
openh264 disable    # stop using it, and keep the file
openh264 enable     # use it again
openh264 remove     # delete it
```

There is no installed command yet. In a checkout, `blood run bvideo.openh264.main -- status` runs it.

## What Cisco requires, and how we do it

| Cisco's condition | Here |
|---|---|
| 1. The binary "is separately downloaded to an end user's device, and not integrated into or combined with third party software prior to being downloaded" | The user's own computer downloads it from Cisco's server |
| 2. The user "must have the ability to control (e.g., to enable, disable, or re-enable) the use" | `enable`, `disable` and `remove` |
| 3. Where the user controls it, the software must display "OpenH264 Video Codec provided by Cisco Systems, Inc." | `status`, `enable`, `disable` and `remove` start with that line |
| 4. The software "must reproduce all of the above text, as well as this last condition, in the EULA and/or in another location where licensing information is to be presented" | `install` and `notice`, and THIRD-PARTY-NOTICES.md |

A screen that lets a user control the library, such as the later Studio, needs the line from condition 3 too.

## Which file

Version 2.7.0, for Linux on x86-64 and arm64. `pkg/openh264/src/library.blood` holds the SHA-256 of each library and of each download. The first is the value that Cisco publishes beside the file. The download is checked before and after it is unpacked.

Before each use, the file is read once and checked. Exactly those bytes are then loaded, from a file that exists only in memory and is sealed against changes. So a damaged file gives BV6003 and never runs, and nobody can exchange the library between the check and the loading.

As a second protection, BV6009 refuses the library if

- the file, its folder or a folder above them belongs to another user than you or root,
- the group or everyone may write to one of them. A folder like `/tmp`, where only the owner of a file may rename or delete it, is fine above the library's folder,
- one of them is a symbolic link.

The message says which one it is and how to fix it. On systems where new folders are writable for the group (umask 002), that can be `~/.local/share`. Then run `chmod go-w` on it, or set `BLOOD_VIDEO_DATA` to another folder. `install` makes new folders and files without that permission.

None of this protects against someone who can already run programs as you.

The file goes to `$BLOOD_VIDEO_DATA`, or else to `blood-video` in `$XDG_DATA_HOME` or `~/.local/share`. The download uses `curl` and `bzip2`. The library needs glibc and libstdc++, which most Linux systems have. Alpine Linux does not use glibc.

## The encoder

- It takes opaque RGBA, BGRA or I420 frames from the CPU, up to 3840 pixels on a side and 3840x2448 in all.
- The library reads I420 frames where they are. RGB frames are converted straight into one buffer that it reads. `uploaded_bytes` is therefore width x height x 3/2 for each RGB frame, and 0 for I420.
- Every picture has the same quantiser, `qp`. There is no target bit rate.
- It makes no B-frames, so decode and show times are the same.
- Each picture is cut into 4 slices by default, one for each thread. The number is part of the settings and does not follow the machine, so the same frames give the same bytes on every machine of one architecture.
- Colour is tagged BT.709, limited range, in the stream and in the file.

## Tests

Most tests need no library. Some build a small C library that does one thing wrong, such as a wrong version or a missing address, and check that it gives an error and no crash. These need `clang`, as Blood itself does.

Four tests, with the tag `openh264`, need the real library. They run when `BLOOD_VIDEO_TEST_OPENH264` names a folder that has it, and are reported as skipped otherwise. `pkg/openh264/tools/count_tests.sh` runs them and says how many ran.

CI downloads the library in a step of its own, and only if the owner of the repository has agreed to Cisco's terms by setting the repository variable `OPENH264_TERMS_ACCEPTED` to `true`. Without that, the job says in its log and summary that these tests did not run.
