import { Composition } from "remotion";
import { TitleCard, type TitleCardProps } from "./TitleCard";

const defaultProps: TitleCardProps = {
  series: "Slow Water",
  episode: "Episode 4",
  title: "The River Keeps Its Own Time",
  summary:
    "For eighty years the ferry at Marrow Bend has crossed the same two hundred metres of water. We spent a week on board with the last pilot who knows the channel by memory, and asked what happens when the new bridge opens in spring.",
  director: "Nora Elling",
  runtime: "24 min",
  picture: "river.png",
};

export const Root = () => (
  <Composition
    id="TitleCard"
    component={TitleCard}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={150}
    defaultProps={defaultProps}
  />
);
