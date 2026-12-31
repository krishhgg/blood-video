import { fills, looks, writes } from "asks-window";
import { useEffect, useState } from "react";
import { AbsoluteFill, Composition, getInputProps, useCurrentFrame } from "remotion";

/** Ways to ask whether there is a browser. In one, each is true. */
const GUARDS: Record<string, () => boolean> = {
  window: () => typeof window !== "undefined",
  document: () => typeof document !== "undefined",
  canvas: () => typeof HTMLCanvasElement !== "undefined",
  in: () => "matchMedia" in window,
  global: () => Boolean((globalThis as { window?: unknown }).window),
  package: () => looks(),
  create: () => typeof document !== "undefined" && typeof document.createElement === "function",
  method: () => "createElement" in document,
  key: () => "window" in globalThis,
  frames: () => typeof requestAnimationFrame !== "undefined",
  // The package gives itself a window. In a browser it has the real one all the same.
  fills: () => fills(),
  writes: () => writes(),
};
const asked = getInputProps() as { guard?: string; place?: string };
const ask = (place: string) => asked.place === place && GUARDS[asked.guard!]!();
const atLoad = ask("module");

const Box = ({ is, left = 0 }: { is: boolean; left?: number }) => (
  <AbsoluteFill style={{ backgroundColor: "#ffffff" }}>
    <div style={{ position: "absolute", left, top: 10, width: 10, height: 10, backgroundColor: is ? "#00aa00" : "#ff0000" }} />
  </AbsoluteFill>
);
const Guard = () => {
  const inBody = ask("body");
  const [inEffect, setInEffect] = useState(false);
  useEffect(() => {
    if (ask("effect")) setInEffect(true);
  }, []);
  return <Box is={atLoad || inBody || inEffect} />;
};

/** A box that moves in every frame if the time follows the video, because state then stays from frame to frame. Otherwise it stands still. */
const Made = () => {
  const frame = useCurrentFrame();
  const [made, setMade] = useState(0);
  useEffect(() => setMade((n) => n + 1), [frame]);
  return <Box is left={made * 5} />;
};
/** Asks for a window only in frame 5. */
const Late = () => {
  if (useCurrentFrame() === 5) GUARDS["window"]!();
  return <Made />;
};
/** Like shiki: it only looks for something that would be an error if it were used. */
const Blobs = () => (typeof Blob === "undefined" ? <Made /> : <Box is={false} />);
/** No name of a browser. It has to stay an error. */
const Misspelled = () => <Box is={new Function("return mispelt")()} />;
const Yes = () => <Box is />;
const No = () => <Box is={false} />;

export const Root = () => (
  <>
    {Object.entries({ Guard, Late, Blobs, Made, Misspelled, Yes, No }).map(([id, component]) => (
      <Composition key={id} id={id} component={component} width={80} height={30} fps={30} durationInFrames={id === "Late" ? 12 : 2} />
    ))}
  </>
);
