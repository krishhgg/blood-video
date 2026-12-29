import { AbsoluteFill, Composition, interpolate, registerRoot, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";

const Bar = ({ index }: { index: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const grow = spring({ frame, fps, delay: index * 5, config: { damping: 14 } });
  return <div style={{ flexGrow: 1, height: `${20 + 70 * grow}%`, borderRadius: 24, backgroundColor: `hsl(${20 + index * 40}, 70%, 55%)` }} />;
};

const First = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: "#0b1f24" }}>
      <AbsoluteFill style={{ display: "flex", flexDirection: "row", alignItems: "flex-end", gap: 40, padding: 120 }}>
        {[0, 1, 2, 3, 4].map((index) => <Bar key={index} index={index} />)}
      </AbsoluteFill>
      <Sequence from={30}>
        <div style={{ position: "absolute", left: 1400, top: 80, width: 300, height: 300, overflow: "hidden", borderRadius: "50%", backgroundColor: "#17414a", transform: `rotate(${frame * 3}deg)` }}>
          <div style={{ width: interpolate(frame, [30, 89], [0, 300]), height: 150, backgroundColor: "#e8a35c" }} />
        </div>
      </Sequence>
    </AbsoluteFill>
  );
};

registerRoot(() => <Composition id="First" component={First} width={1920} height={1080} fps={30} durationInFrames={90} />);
