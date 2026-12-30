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

/** One timer of `wait` ms. If it fires, the box moves to `to`. */
const once = (wait: number, from: number, to: number) => () => {
  const [left, setLeft] = useState(from);
  useEffect(() => {
    const timer = setTimeout(() => setLeft(to), wait);
    return () => clearTimeout(timer);
  }, []);
  return <Box left={left} />;
};
const Later = once(60000, 0, 40);
const Unseen = once(5000, 20, 20);
const AtOnce = once(0, 0, 40);

const Now = () => <Box left={(Date.now() / 100) % 50} />;

const Random = () => <Box left={Math.random() * 50} />;

export const Root = () => (
  <>
    <Composition id="Clock" component={Clock} width={64} height={32} fps={30} durationInFrames={12} />
    {Object.entries({ Later, Unseen, AtOnce }).map(([id, component]) => (
      <Composition key={id} id={id} component={component} width={64} height={32} fps={30} durationInFrames={12} />
    ))}
    {[0, 20, 40].map((left) => (
      <Composition key={left} id={`Still${left}`} component={Box} defaultProps={{ left }} width={64} height={32} fps={30} durationInFrames={1} />
    ))}
    <Composition id="Now" component={Now} width={64} height={32} fps={30} durationInFrames={12} />
    <Composition id="Random" component={Random} width={64} height={32} fps={30} durationInFrames={12} />
  </>
);
