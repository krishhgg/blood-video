import { Easing, interpolate, useCurrentFrame } from "remotion";
import { SERIF } from "./fonts";

export const Summary = ({ text }: { text: string }) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [0, 22], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: 130,
        top: 530,
        width: 860,
        fontFamily: SERIF,
        fontSize: 36,
        lineHeight: 1.5,
        color: "#d5dfdb",
        opacity: progress,
        transform: `translateY(${(1 - progress) * 28}px)`,
      }}
    >
      {text}
    </div>
  );
};
