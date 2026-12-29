# QuickJS-ng 0.19.0

- **Source:** https://github.com/quickjs-ng/quickjs, tag `v0.19.0`
- **Archive:** https://github.com/quickjs-ng/quickjs/archive/refs/tags/v0.19.0.tar.gz, SHA-256 `99e20b45dc75293abad3a795957de1a5302e16bdbc707c93550aaf20c9891baf`
- **Licence:** MIT, in `LICENSE`
- **Changes:** none. This folder has the files the engine needs, byte for byte. `../../c/engine.c` compiles `quickjs.c` with its math calls and `strtod` redirected. `../../c/regexp.c` compiles `libregexp.c` with one call redirected, because it refuses `/::/v`.
