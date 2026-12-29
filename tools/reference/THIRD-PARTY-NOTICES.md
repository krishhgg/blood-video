# Third-party notices of the reference tools

Paths are from the top of the repository.

## Reference tools

`tools/reference/` and the capture scripts in the `testdata/` folders of `pkg/draw`, `pkg/font`, `pkg/picture` and `pkg/scene` use these, from npm. They are not copied into this repository and are not part of the renderer.

- `playwright` and `playwright-core` 1.66.1, Apache-2.0.
- Chrome Headless Shell 161.0.8219.4, which Playwright downloads. It is built from [Chromium](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), BSD-3-Clause, with other open source parts under their own licences. The notices next to the code say what it draws, measures and records: [fixtures](../../fixtures/THIRD-PARTY-NOTICES.md), [pkg/draw](../../pkg/draw/THIRD-PARTY-NOTICES.md), [pkg/font](../../pkg/font/THIRD-PARTY-NOTICES.md), [pkg/picture](../../pkg/picture/THIRD-PARTY-NOTICES.md) and [pkg/scene](../../pkg/scene/THIRD-PARTY-NOTICES.md).
- `pngjs` 7.0.0, MIT.
