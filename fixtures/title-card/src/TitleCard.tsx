import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Credits } from "./Credits";
import { useFonts } from "./fonts";
import { Headline } from "./Headline";
import { Opening } from "./Opening";
import { Picture } from "./Picture";
import { Summary } from "./Summary";

export type TitleCardProps = {
  series: string;
  episode: string;
  title: string;
  summary: string;
  director: string;
  runtime: string;
  picture: string;
};

export const TitleCard = (props: TitleCardProps) => {
  useFonts();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const fadeOut = interpolate(frame, [durationInFrames - 14, durationInFrames - 1], [1, 0], {
    easing: Easing.in(Easing.quad),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#0b1f24" }}>
      <AbsoluteFill
        style={{
          backgroundImage: "linear-gradient(135deg, #17414a 0%, #102d35 48%, #0b1f24 100%)",
          opacity: fadeOut,
        }}
      >
        <Sequence durationInFrames={36}>
          <Opening series={props.series} />
        </Sequence>
        <Sequence from={30}>
          <Picture file={props.picture} />
        </Sequence>
        <Sequence from={36}>
          <Headline series={props.series} episode={props.episode} title={props.title} />
        </Sequence>
        <Sequence from={54}>
          <Summary text={props.summary} />
        </Sequence>
        <Sequence from={72}>
          <Credits director={props.director} runtime={props.runtime} />
        </Sequence>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
