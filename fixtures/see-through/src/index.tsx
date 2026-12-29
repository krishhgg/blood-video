import { AbsoluteFill, Composition, registerRoot, useCurrentFrame } from "remotion";

// Nothing is behind these boxes, so the frames are not opaque.
const Boxes = () => {
  const left = 40 + 8 * useCurrentFrame();
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left, top: 40, width: 160, height: 120, backgroundColor: "rgba(255, 0, 0, 0.5)" }} />
      <div style={{ position: "absolute", left, top: 200, width: 160, height: 120, backgroundColor: "rgba(255, 255, 255, 0.5)" }} />
      <div style={{ position: "absolute", left: 420, top: 40, width: 160, height: 280, backgroundColor: "#17a34a" }} />
    </AbsoluteFill>
  );
};

/** What a video of SeeThrough must look like. */
const OnBlack = () => (
  <AbsoluteFill style={{ backgroundColor: "black" }}>
    <Boxes />
  </AbsoluteFill>
);

const size = { width: 640, height: 360, fps: 30, durationInFrames: 15 };

registerRoot(() => (
  <>
    <Composition id="SeeThrough" component={Boxes} {...size} />
    <Composition id="OnBlack" component={OnBlack} {...size} />
  </>
));
