import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { SERIF } from "./fonts";

export const Opening = ({ series }: { series: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rise = spring({ frame, fps, config: { damping: 200 } });
  const opacity = interpolate(frame, [0, 10, 26, 35], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const line = interpolate(frame, [6, 24], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity }}>
      <div
        style={{
          fontFamily: SERIF,
          fontWeight: 700,
          fontSize: 148,
          lineHeight: 1.2,
          color: "#f4ead8",
          transform: `translateY(${interpolate(rise, [0, 1], [36, 0])}px)`,
        }}
      >
        {series}
      </div>
      <div
        style={{
          width: 320,
          height: 6,
          marginTop: 28,
          backgroundColor: "#e8a35c",
          transform: `scaleX(${line})`,
        }}
      />
    </AbsoluteFill>
  );
};
