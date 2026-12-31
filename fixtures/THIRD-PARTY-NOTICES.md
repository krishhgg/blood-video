# Third-party notices of the fixtures

Paths are from the top of the repository.

Chrome Headless Shell draws the pictures in `fixtures/layout/reference/`. See [tools/reference/THIRD-PARTY-NOTICES.md](../tools/reference/THIRD-PARTY-NOTICES.md).

## Fonts

Unmodified files from [google/fonts](https://github.com/google/fonts) at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`, SIL Open Font License 1.1. They are in `fixtures/fonts/`, and the title card has the same files in `fixtures/title-card/public/fonts/`. `fixtures/harbour-notes/public/fonts/` has the two of Poppins. `fixtures/fonts/SHA256SUMS` lists the hashes.

- Poppins Regular and Bold, from `ofl/poppins`. Copyright 2020 The Poppins Project Authors. Licence: `fixtures/fonts/poppins/OFL.txt`.
- PT Serif Regular and Bold, from `ofl/ptserif`. Copyright 2010 ParaType Ltd. Licence: `fixtures/fonts/ptserif/OFL.txt`.

## Test projects

The projects under `fixtures/` and `packages/api/test/fixtures/observe/` install these from npm. They are not copied into this repository and are not part of the renderer.

- `remotion`, `@remotion/cli`, `@remotion/bundler`, `@remotion/renderer` and `@remotion/transitions` 4.0.550, [Remotion License](https://www.remotion.dev/docs/license.md). Free for individuals and companies of up to three people. Larger companies need a paid licence to run these fixtures. `packages/api/test/observed-*.json` holds only values that they returned.
- `react` and `react-dom` 19.3.1, MIT.
- `motion`, `framer-motion` and `motion-dom` 15.0.3, and `motion-utils` 15.0.0, MIT.
- `@types/react` 19.3.4, MIT.
- `typescript` 5.9.3, Apache-2.0.
