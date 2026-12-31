# Contributing

## Clean-room rule

Remotion is source-available under its own licence. It is not open source. Blood Video implements a compatible API independently.

- Do not read, copy, port or translate Remotion's source. This includes the code inside its npm packages, its GitHub repository, source maps, stack-trace excerpts and code that another project copied from it.
- You may read its public documentation and run an installed copy to observe its output.
- When a test needs reference behaviour, record what you ran, the version and the output. Do not explain a result by quoting its code.
- Write the source beside every constant or formula that copies Remotion's behaviour, when you write it: the page of its documentation, or the recorded observation. If you recognise something but cannot show where it comes from, do not write it. Say so instead.
- Do not use its name or logo as our branding. Naming it to describe compatibility or a benchmark is fine.
- Other renderers may contain code derived from it. Do not read their implementations of the Remotion API either.

If you have read the relevant source, say so and leave that part to someone else.

## Reused code and media

Check the licence before adding any dependency, font, image, video or sound. Record the source, version and licence in the `THIRD-PARTY-NOTICES.md` next to the code, in the same pull request. `scripts/notices.test.ts` fails if a package brings in foreign parts that no notice names.

## Pull requests

- Keep each one small enough to verify alone.
- After cloning, run `blood pkg fetch` once to get the packages pinned in `package.lock`.
- On Linux, also run `bash pkg/codecs/build.sh` once in each clone or worktree. It builds the VP9 and Opus libraries, or takes the finished ones from an earlier run. Without them, the tests in `pkg/codecs` and `pkg/video_file` are refused and `pkg/encode_frames` cannot be built. A Mac does not need it.
- Run `blood check`, `blood lint` and `blood test`.
- Say what you ran and what you saw. Report measurements with the machine, the number of runs and the spread, including results where we lose.
- A feature is supported only when a test compares it with a reference. Otherwise the pre-render check must report it as unsupported.
