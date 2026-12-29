import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export const Picture = ({ file }: { file: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 90, mass: 0.9 } });
  const x = interpolate(enter, [0, 1], [260, 0]);
  const tilt = interpolate(enter, [0, 1], [7, 2]);
  const opacity = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const zoom = interpolate(frame, [0, 120], [1.14, 1.02], {
    easing: Easing.bezier(0.22, 0.61, 0.36, 1),
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ alignItems: "flex-end", justifyContent: "center", paddingRight: 130 }}>
      <div
        style={{
          width: 640,
          height: 800,
          borderRadius: 36,
          overflow: "hidden",
          boxShadow: "0 36px 80px rgba(3, 12, 15, 0.55)",
          opacity,
          transform: `translateX(${x}px) rotate(${tilt}deg)`,
        }}
      >
        <Img
          src={staticFile(file)}
          style={{ display: "block", width: 640, height: 800, transform: `scale(${zoom})` }}
        />
      </div>
    </AbsoluteFill>
  );
};
