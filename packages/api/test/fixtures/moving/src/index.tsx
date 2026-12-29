import { AbsoluteFill, Composition, interpolate, registerRoot, spring, useCurrentFrame, useVideoConfig } from "remotion";

// 500 elements, each its own component. In every frame each one gets a new transform, opacity and color.
const Item = ({ index }: { index: number }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const enter = spring({ frame, fps, delay: index % 20, config: { damping: 12, mass: 1 + (index % 5) / 5 } });
  const x = interpolate(frame, [0, 299], [0, width - 40]) * ((index % 7) / 7);
  const y = (index / 500) * height + enter * 20;
  const opacity = interpolate((frame + index) % 60, [0, 30, 59], [0.2, 1, 0.2]);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: 40, height: 20, borderRadius: 4, transform: `translate(${x}px, ${y}px) rotate(${frame + index}deg)`, opacity, backgroundColor: `hsl(${(frame * 2 + index) % 360}, 70%, 50%)` }}>
      {index}
    </div>
  );
};
const Moving = () => (
  <AbsoluteFill style={{ backgroundColor: "white" }}>
    {Array.from({ length: 500 }, (_, index) => (
      <Item key={index} index={index} />
    ))}
  </AbsoluteFill>
);

registerRoot(() => <Composition id="Moving" component={Moving} width={1920} height={1080} fps={30} durationInFrames={300} />);
