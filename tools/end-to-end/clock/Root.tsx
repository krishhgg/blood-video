import { useEffect, useState } from "react";
import { AbsoluteFill, Composition } from "remotion";

const Box = ({ left }: { left: number }) => (
  <AbsoluteFill style={{ backgroundColor: "#ffffff" }}>
    <div style={{ position: "absolute", left, top: 10, width: 10, height: 10, backgroundColor: "#ff0000" }} />
  </AbsoluteFill>
);

/** A box that a timer moves by 10 px in every tenth of a second. It never asks for the number of the frame. */
const Clock = () => {
  const [steps, setSteps] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSteps((n) => n + 1), 100);
    return () => clearInterval(timer);
  }, []);
  return <Box left={steps * 10} />;
};

const Now = () => <Box left={(Date.now() / 100) % 50} />;

const Random = () => <Box left={Math.random() * 50} />;

export const Root = () => (
  <>
    <Composition id="Clock" component={Clock} width={64} height={32} fps={30} durationInFrames={12} />
    <Composition id="Now" component={Now} width={64} height={32} fps={30} durationInFrames={12} />
    <Composition id="Random" component={Random} width={64} height={32} fps={30} durationInFrames={12} />
  </>
);
