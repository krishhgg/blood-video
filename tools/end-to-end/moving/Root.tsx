// Every frame is clearly another one, so that a frame that is missing, doubled or swapped in a video shows.
import { AbsoluteFill, Composition, useCurrentFrame } from "remotion";

const Moving = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: "#f2efe6" }}>
      <div style={{ position: "absolute", left: 8 * frame, top: 30, width: 120, height: 120, backgroundColor: "#14323b" }} />
      <div style={{ position: "absolute", right: 8 * frame, bottom: 30, width: 120, height: 120, backgroundColor: "#d9822b" }} />
      <div style={{ position: "absolute", left: 260, top: 4 * frame, width: 120, height: 40, backgroundColor: "#4a8c7f" }} />
    </AbsoluteFill>
  );
};

export const Root = () => <Composition id="Moving" component={Moving} width={640} height={360} fps={30} durationInFrames={60} />;
