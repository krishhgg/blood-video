# Third-party notices of the MP3 decoder

Paths are from the top of the repository.

## minimp3

- **Files:** `pkg/mp3/vendor/minimp3/minimp3.h` and `pkg/mp3/vendor/minimp3/LICENSE`
- **Source:** https://github.com/lieff/minimp3 at commit `43ca0d8b20ff6a03c69de11f355364fc290c0cb7`, unmodified
- **Licence:** CC0 1.0, in `pkg/mp3/vendor/minimp3/LICENSE`. It asks for no notice. We name the source all the same.

Only `pkg/mp3/c/mp3.c` and the search program `pkg/mp3/fuzz.c` include it.

## Test sounds

ffmpeg 6.1.1 made the files in `pkg/mp3/testdata/` from tones that it computed: `place-shine-plain.mp3` with libshine, all others with libmp3lame. They hold no code and no sound of others.

`verify`, for tests, is one of Blood's standard packages. Its notice is in [pkg/THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
