import { AbsoluteFill, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { SANS, useFonts } from "./fonts";

/**
 * The plain look leaves out what docs/css.md and docs/drawing.md list as known differences: round corners,
 * gradients, scales, turns and places between two pixels. The rich look has them.
 */
export type HarbourNotesProps = { look: "plain" | "rich" };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const HarbourNotes = ({ look }: HarbourNotesProps) => {
  useFonts();
  const { width, height, durationInFrames } = useVideoConfig();
  // The page is planned at 640 by 360. Every length becomes whole pixels.
  const across = (length: number) => Math.round((length * width) / 640);
  const down = (length: number) => Math.round((length * height) / 360);
  const rich = look === "rich";

  return (
    <AbsoluteFill style={{ backgroundColor: "#e9e2d3", fontFamily: SANS, color: "#1d2f38" }}>
      {rich ? <AbsoluteFill style={{ backgroundImage: "linear-gradient(160deg, #f2ecdf 0%, #cfdcd8 100%)" }} /> : null}
      <Card rich={rich} across={across} down={down} />
      <Lantern rich={rich} across={across} down={down} />
      <Sequence from={durationInFrames / 2}>
        <Tide rich={rich} across={across} down={down} />
      </Sequence>
    </AbsoluteFill>
  );
};

type PartProps = { rich: boolean; across: (length: number) => number; down: (length: number) => number };

/** A box with a shadow and wrapped text. It fades in and rises. */
const Card = ({ rich, across, down }: PartProps) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [0, 24], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const rise = (1 - progress) * across(28);

  return (
    <div
      style={{
        position: "absolute",
        left: across(32),
        top: down(36),
        width: across(392),
        padding: `${across(18)}px ${across(22)}px`,
        backgroundColor: "#fffdf8",
        borderRadius: rich ? across(18) : 0,
        boxShadow: `0 ${across(6)}px ${across(20)}px rgba(29, 47, 56, 0.35)`,
        opacity: progress,
        transform: rich ? `translateY(${rise}px) scale(${0.96 + progress * 0.04})` : `translateY(${Math.round(rise)}px)`,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: across(26), lineHeight: `${across(34)}px` }}>Harbour notes</div>
      <div style={{ marginTop: across(8), fontSize: across(15), lineHeight: `${across(23)}px` }}>
        The <span style={{ fontWeight: 700, color: "#a4472a" }}>north light</span> was repaired on Tuesday. Two boats came in
        before noon, one with a torn sail and one with nothing but good news. We counted eleven seals on the outer wall, and
        nobody could say where the twelfth had gone.
      </div>
    </div>
  );
};

/** A picture with see-through parts. The plain one keeps its size of 160 by 120. */
const Lantern = ({ rich, across, down }: PartProps) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const drift = interpolate(frame, [0, durationInFrames - 1], [0, across(14)], clamp);
  const [w, h] = rich ? [across(160), across(120)] : [160, 120];

  return (
    <div
      style={{
        position: "absolute",
        left: across(448),
        top: down(48),
        width: w,
        height: h,
        overflow: "hidden",
        backgroundColor: "#24424d",
        borderRadius: rich ? across(14) : 0,
        transform: rich ? `translateX(${drift}px) rotate(${interpolate(frame, [0, durationInFrames - 1], [-3, 3])}deg)` : `translateX(${Math.round(drift)}px)`,
      }}
    >
      <Img src={staticFile("lantern.png")} style={{ display: "block", width: w, height: h }} />
    </div>
  );
};

/** Is only there in the second half. */
const Tide = ({ rich, across, down }: PartProps) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 12], [across(-300), 0], { ...clamp, easing: Easing.out(Easing.quad) });

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: down(302),
        width: across(300),
        height: across(38),
        paddingLeft: across(32),
        backgroundColor: "#24424d",
        borderRadius: rich ? `0 ${across(19)}px ${across(19)}px 0` : 0,
        color: "#f4ead8",
        fontSize: across(15),
        lineHeight: `${across(38)}px`,
        transform: `translateX(${rich ? enter : Math.round(enter)}px)`,
      }}
    >
      High water at 18:42
    </div>
  );
};
