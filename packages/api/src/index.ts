// What `import … from "remotion"` gives a project. A name that is missing here is reported by the bundler.
import { projectFor } from "./connect.ts";
import { engine } from "./engine.ts";
import { afterHostJobs } from "./environment.ts";

export { AbsoluteFill, Audio, Img, Sequence } from "./components.ts";
export type { AbsoluteFillProps, ImgProps, SequenceProps } from "./components.ts";
export { Composition, registerRoot } from "./composition.ts";
export type { CompositionProps } from "./composition.ts";
export { cancelRender, continueRender, delayRender } from "./delay.ts";
export { Easing } from "./easing.ts";
export type { EasingFunction } from "./easing.ts";
export { interpolate } from "./interpolate.ts";
export type { ExtrapolateType, InterpolateOptions } from "./interpolate.ts";
export { measureSpring, spring } from "./spring.ts";
export type { SpringConfig } from "./spring.ts";
export { staticFile } from "./static-file.ts";
export { useCurrentFrame, useVideoConfig } from "./timeline.ts";
export type { VideoConfig } from "./timeline.ts";

// How the host reaches the bundle: through its own bloodVideo.connect(), or else through this global.
const host = (globalThis as { bloodVideo?: { connect?: (project: object) => void } }).bloodVideo;
if (typeof host?.connect === "function") host.connect(projectFor(afterHostJobs));
else Object.defineProperty(globalThis, "bloodVideo", { value: engine, configurable: true });
