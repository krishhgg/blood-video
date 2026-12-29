import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { SANS, SERIF } from "./fonts";

type Props = { series: string; episode: string; title: string };

export const Headline = ({ series, episode, title }: Props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const label = spring({ frame, fps, config: { damping: 200 } });
  const heading = spring({ frame: frame - 5, fps, config: { damping: 18, stiffness: 110 } });

  return (
    <div style={{ position: "absolute", left: 130, top: 150, width: 920 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 24,
          fontFamily: SANS,
          fontSize: 30,
          lineHeight: "44px",
          opacity: label,
        }}
      >
        <div
          style={{
            backgroundColor: "#e8a35c",
            color: "#0b1f24",
            fontWeight: 700,
            borderRadius: 30,
            padding: "8px 26px",
          }}
        >
          {episode}
        </div>
        <div style={{ color: "#a9c5c4" }}>{series}</div>
      </div>
      <div
        style={{
          marginTop: 36,
          fontFamily: SERIF,
          fontWeight: 700,
          fontSize: 116,
          lineHeight: 1.1,
          color: "#f4ead8",
          opacity: interpolate(heading, [0, 0.6], [0, 1], { extrapolateRight: "clamp" }),
          transform: `translateY(${interpolate(heading, [0, 1], [64, 0])}px)`,
        }}
      >
        {title}
      </div>
    </div>
  );
};
