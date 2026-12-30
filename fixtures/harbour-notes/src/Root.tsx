import { Composition } from "remotion";
import { HarbourNotes } from "./HarbourNotes";

// Three sizes and rates that the title card does not have. 29.97 stands for 30000/1001.
const formats = [
  { id: "Wide", width: 1280, height: 720, fps: 29.97 },
  { id: "Tall", width: 1080, height: 1920, fps: 60 },
  { id: "Small", width: 640, height: 360, fps: 24 },
];

export const Root = () => (
  <>
    {formats.flatMap(({ id, ...format }) => [
      <Composition key={id} id={id} component={HarbourNotes} durationInFrames={60} defaultProps={{ look: "plain" as const }} {...format} />,
      <Composition key={`${id}Rich`} id={`${id}Rich`} component={HarbourNotes} durationInFrames={60} defaultProps={{ look: "rich" as const }} {...format} />,
    ])}
  </>
);
