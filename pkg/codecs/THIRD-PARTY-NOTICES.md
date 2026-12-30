# Third-party notices of the VP9 and Opus libraries

Paths are from the top of the repository. `pkg/codecs/build.sh` downloads the official source, checks its SHA-256 and builds the two libraries. The repository holds no source and no built file of them, only the licence texts below. The script refuses to build if a text is not the one in the source.

`pkg/codecs` links libvpx into every Linux program that encodes VP9. libopus is built and not linked yet.

`pkg/codecs` also uses `timeline`, one of Blood's standard packages. Its notice is in [pkg/THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

**If you pass on a program with these libraries in it, pass on all the texts for them too.**

## libvpx

- **Source:** https://storage.googleapis.com/downloads.webmproject.org/releases/webm/libvpx-1.17.0.tar.gz, unmodified, SHA-256 `7f98aae5c52c46e85b7b26feabcab9b1554605e771bd1df1d6e6a00ee22fa8ed`
- **Built:** VP9 only, encoder and decoder
- **Licence:** BSD with three clauses, in `pkg/codecs/licences/libvpx/LICENSE`
- **Patents:** Google's additional grant, in `pkg/codecs/licences/libvpx/PATENTS`. It ends for whoever starts a patent case over the WebM code.

### x86inc

- **Files:** `third_party/x86inc/x86inc.asm` in libvpx, from the x264 project. Only builds for x86-64 have it.
- **Licence:** ISC, in `pkg/codecs/licences/x86inc/LICENSE`

The other folders of `third_party` in libvpx (googletest, libwebm and libyuv) are not built.

## libopus

- **Source:** https://downloads.xiph.org/releases/opus/opus-1.6.1.tar.gz, unmodified, SHA-256 `6ffcb593207be92584df15b32466ed64bbec99109f007c82205f0194572411a1`
- **Licence:** BSD with three clauses, in `pkg/codecs/licences/opus/COPYING`
- **Patents:** that text names the three patent licences for Opus, with links
