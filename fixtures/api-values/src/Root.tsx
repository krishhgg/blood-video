import { Composition } from "remotion";
import { MotionFrames } from "./MotionFrames";
import { PageDefaults } from "./PageDefaults";
import { SequenceTiming } from "./SequenceTiming";
import { Values } from "./Values";

const size = { width: 64, height: 64, fps: 30 };

export const Root = () => (
  <>
    <Composition id="Values" component={Values} {...size} durationInFrames={1} />
    <Composition id="SequenceTiming" component={SequenceTiming} {...size} durationInFrames={60} />
    <Composition id="PageDefaults" component={PageDefaults} {...size} durationInFrames={1} />
    <Composition id="MotionFrames" component={MotionFrames} width={640} height={360} fps={30} durationInFrames={60} defaultProps={{ order: Array.from({ length: 60 }, (_, frame) => frame) }} />
  </>
);
