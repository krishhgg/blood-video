# Third-party notices

Each part of the repository keeps its notices in a file next to the code. A file also covers the folders below it that have none of their own.

- [benchmarks/js/THIRD-PARTY-NOTICES.md](benchmarks/js/THIRD-PARTY-NOTICES.md): React inside the built benchmark scripts
- [fixtures/THIRD-PARTY-NOTICES.md](fixtures/THIRD-PARTY-NOTICES.md): fonts, and what the test projects install
- [packages/THIRD-PARTY-NOTICES.md](packages/THIRD-PARTY-NOTICES.md): React, which goes into every bundled project, and the npm packages for development
- [pkg/THIRD-PARTY-NOTICES.md](pkg/THIRD-PARTY-NOTICES.md): the Blood standard packages
- [pkg/codecs/THIRD-PARTY-NOTICES.md](pkg/codecs/THIRD-PARTY-NOTICES.md): libvpx and libopus, which a script builds from source
- [pkg/css/THIRD-PARTY-NOTICES.md](pkg/css/THIRD-PARTY-NOTICES.md): where its reference data comes from
- [pkg/draw/THIRD-PARTY-NOTICES.md](pkg/draw/THIRD-PARTY-NOTICES.md): where its reference data comes from
- [pkg/font/THIRD-PARTY-NOTICES.md](pkg/font/THIRD-PARTY-NOTICES.md): a changed font, and the programs behind its test data
- [pkg/js/THIRD-PARTY-NOTICES.md](pkg/js/THIRD-PARTY-NOTICES.md): QuickJS-ng and FDLIBM
- [pkg/picture/THIRD-PARTY-NOTICES.md](pkg/picture/THIRD-PARTY-NOTICES.md): the programs behind its test pictures
- [pkg/scene/THIRD-PARTY-NOTICES.md](pkg/scene/THIRD-PARTY-NOTICES.md): fonts for its tests, Unicode data, and where its reference data comes from
- [pkg/svg/THIRD-PARTY-NOTICES.md](pkg/svg/THIRD-PARTY-NOTICES.md): where its reference data comes from
- [pkg/sysfont/THIRD-PARTY-NOTICES.md](pkg/sysfont/THIRD-PARTY-NOTICES.md): Unicode data, and where its reference data comes from
- [pkg/woff/THIRD-PARTY-NOTICES.md](pkg/woff/THIRD-PARTY-NOTICES.md): the Brotli dictionary, and two fonts for its tests
- [scripts/THIRD-PARTY-NOTICES.md](scripts/THIRD-PARTY-NOTICES.md): the script that installs Blood
- [tools/reference/THIRD-PARTY-NOTICES.md](tools/reference/THIRD-PARTY-NOTICES.md): Playwright, Chrome Headless Shell and pngjs

`packages/THIRD-PARTY-NOTICES.md` also covers the npm packages in the `package.json` at the top.

If you pass on a build, pass on the notices of every package that is in it.

`scripts/notices.test.ts` fails if a foreign part has no notice, or if this list is incomplete.
