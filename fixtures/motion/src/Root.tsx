import { Composition } from "remotion";
import { MotionBoxes } from "./MotionBoxes";

export const Root = () => <Composition id="MotionBoxes" component={MotionBoxes} width={640} height={360} fps={30} durationInFrames={60} />;
