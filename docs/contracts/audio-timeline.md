# AudioTimeline: provisional note

**Not frozen, and not implemented.** This note only records what later work should be able to rely on. There is no `AudioTimeline` type yet.

- Each frame lists the clips heard in it, as [audio records in SceneOps](scene-ops.md#audio-record). The timeline will be built by joining the records of all frames.
- Frames may be evaluated in any order and on several machines. `clip` is therefore the same for the same clip in every frame.
- Volume is one value per frame. How it changes between frames is open.
- A frame's position in samples is computed from frame zero with exact fractions, as `bvideo.samples_before` does. Rounded frame lengths are never added up.
- Open: how trim, loop and playback rate combine, whether a changed rate keeps the pitch, resampling, mixing and clipping.
