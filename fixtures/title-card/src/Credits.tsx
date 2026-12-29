import type { ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { SANS } from "./fonts";

const Credit = ({ label, children, delay }: { label: string; children: ReactNode; delay: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: 20 });

  return (
    <div style={{ opacity: enter, transform: `translateY(${interpolate(enter, [0, 1], [20, 0])}px)` }}>
      <div style={{ fontSize: 24, lineHeight: "36px", color: "#8fb0b0" }}>{label}</div>
      <div style={{ fontSize: 32, lineHeight: "48px", fontWeight: 700, color: "#f4ead8" }}>{children}</div>
    </div>
  );
};

export const Credits = ({ director, runtime }: { director: string; runtime: string }) => (
  <div style={{ position: "absolute", left: 130, top: 854, display: "flex", gap: 72, fontFamily: SANS }}>
    <Credit label="Directed by" delay={0}>
      {director}
    </Credit>
    <Credit label="Running time" delay={6}>
      {runtime}
    </Credit>
  </div>
);
