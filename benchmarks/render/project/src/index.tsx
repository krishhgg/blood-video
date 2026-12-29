import { AbsoluteFill, Composition, interpolate, registerRoot, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";

// Twelve seconds of boxes in three scenes. `items` says how many animated elements a scene has.

const Bar = ({ index }: { index: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const grow = spring({ frame, fps, delay: index, config: { damping: 14 } });
  return (
    <div style={{ flexGrow: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
      <div style={{ width: "100%", height: `${10 + (30 + ((index * 37) % 60)) * grow}%`, borderRadius: 6, backgroundColor: `hsl(${(index * 23) % 360}, 65%, 55%)` }} />
    </div>
  );
};

const Bars = ({ items }: { items: number }) => (
  <AbsoluteFill style={{ display: "flex", flexDirection: "row", gap: 4, padding: 100 }}>
    {Array.from({ length: items }, (_, index) => <Bar key={index} index={index} />)}
  </AbsoluteFill>
);

const Tile = ({ index, size }: { index: number; size: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, delay: (index * 7) % 40 });
  return (
    <div style={{ width: size, height: size, borderRadius: 12, overflow: "hidden", backgroundColor: "#17414a", transform: `translateY(${(1 - enter) * 300}px) rotate(${(1 - enter) * 45}deg)` }}>
      <div style={{ width: `${interpolate(frame, [20, 110], [5, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}%`, height: "50%", backgroundColor: "#e8a35c" }} />
    </div>
  );
};

const Tiles = ({ items }: { items: number }) => {
  const columns = Math.ceil(Math.sqrt((items * 16) / 9));
  const size = Math.floor(1700 / columns) - 10;
  return (
    <AbsoluteFill style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", alignContent: "flex-start", gap: 10, padding: 100 }}>
      {Array.from({ length: items }, (_, index) => <Tile key={index} index={index} size={size} />)}
    </AbsoluteFill>
  );
};

const Dot = ({ index, items }: { index: number; items: number }) => {
  const frame = useCurrentFrame();
  const angle = (index / items) * Math.PI * 2 + frame / 40;
  const distance = 150 + 280 * Math.abs(Math.sin(index + frame / 60));
  return <div style={{ position: "absolute", left: 945 + Math.cos(angle) * distance, top: 525 + Math.sin(angle) * distance, width: 30, height: 30, borderRadius: "50%", backgroundColor: `hsl(${(index * 11) % 360}, 70%, 60%)` }} />;
};

const Dots = ({ items }: { items: number }) => (
  <AbsoluteFill>
    {Array.from({ length: items }, (_, index) => <Dot key={index} index={index} items={items} />)}
  </AbsoluteFill>
);

const Scenes = ({ items }: { items: number }) => (
  <AbsoluteFill style={{ backgroundColor: "#0b1f24" }}>
    <Sequence durationInFrames={120}><Bars items={items} /></Sequence>
    <Sequence from={120} durationInFrames={120}><Tiles items={items} /></Sequence>
    <Sequence from={240}><Dots items={items} /></Sequence>
  </AbsoluteFill>
);

registerRoot(() => <Composition id="Scenes" component={Scenes} width={1920} height={1080} fps={30} durationInFrames={360} defaultProps={{ items: 40 }} />);
