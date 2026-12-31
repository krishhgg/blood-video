// What `import … from "remotion"` gives a project. A name that is missing here is reported by the bundler.
import { projectFor } from "./connect.ts";
import { engine } from "./engine.ts";
import { afterHostJobs } from "./environment.ts";
import { connect } from "./host.ts";

// Docs, html5-audio: `Html5Audio` was called `Audio` before.
export { AbsoluteFill, Img, Sequence } from "./components.ts";
export { Html5Audio as Audio, Html5Audio } from "./sound.ts";
export type { AbsoluteFillProps, ImgProps, SequenceProps } from "./components.ts";
export { Composition, Folder, registerRoot, Still } from "./composition.ts";
export type { CompositionProps } from "./composition.ts";
export { Freeze, Loop, Series, Track } from "./scenes.ts";
export type { FreezeProps, LoopProps, SeriesProps, SeriesSequenceProps, TrackProps } from "./scenes.ts";
export { interpolateColors } from "./colors.ts";
export type { InterpolateColorsOptions } from "./colors.ts";
export { cancelRender, continueRender, delayRender, useDelayRender } from "./delay.ts";
export { Easing } from "./easing.ts";
export type { EasingFunction } from "./easing.ts";
export { getInputProps } from "./input-props.ts";
export { interpolate } from "./interpolate.ts";
export type { ExtrapolateType, InterpolateOptions } from "./interpolate.ts";
export { random } from "./random.ts";
export { measureSpring, spring } from "./spring.ts";
export type { SpringConfig } from "./spring.ts";
export { staticFile } from "./static-file.ts";
export { useCurrentFrame, useVideoConfig } from "./timeline.ts";
export type { VideoConfig } from "./timeline.ts";
export { getRemotionEnvironment, useRemotionEnvironment } from "./where.ts";
export type { RemotionEnvironment } from "./where.ts";

// How the host reaches the bundle: through its own bloodVideo.connect(), or else through this global.
if (connect) connect(projectFor(afterHostJobs));
else Object.defineProperty(globalThis, "bloodVideo", { value: engine, configurable: true });
