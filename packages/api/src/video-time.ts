// Which picture of its video an element shows. docs/contracts/video.md, "SceneOps", describes the fields.

export interface VideoTime {
  /** Seconds in the file. */
  time: number;
  /** 1 for Video of @remotion/media, 2 for OffthreadVideo, 3 for Html5Video. */
  rule: number;
  /** 0 for none, 1 for rounds of whole frames, 2 for rounds of the whole file. */
  loop: number;
  roundFrom: number;
  roundLength: number;
  fit: number;
  fps: number;
}

// It belongs to the props object, like the source position, so a project cannot see it or write one of its own.
const times = new WeakMap<object, VideoTime>();
export const rememberVideo = (props: object, video: VideoTime): void => void times.set(props, video);
export const videoOf = (props: object): VideoTime | null => times.get(props) ?? null;

export const sameVideo = (a: VideoTime, b: VideoTime): boolean =>
  a.time === b.time && a.rule === b.rule && a.loop === b.loop && a.roundFrom === b.roundFrom && a.roundLength === b.roundLength && a.fit === b.fit && a.fps === b.fps;
