# Agent instructions

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. The clean-room rule applies to every agent and subagent. Pass it on when you delegate.

- Toolchain: Blood 0.0.23, pinned in `workspace.blood`.
- After cloning, or when `package.lock` changes: `blood pkg fetch`.
- On Linux, in each new clone or worktree, and when it changes: `bash pkg/codecs/build.sh`. "The VP9 library is missing" or "The Opus library is missing" means that you have not.
- Before a pull request: `blood check`, `blood lint`, `blood test`.
- Never draw an unsupported feature approximately without reporting it.
- Never add placeholder output, fake integrations or invented measurements.
- Never weaken a test to make it pass.
