// What a component of `motion` cannot do yet if the time follows the video.
import type { ReactNode } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

const scenes: Record<string, () => ReactNode> = {
  // Something leaves in frame 2.
  Exit: () => <AnimatePresence>{useCurrentFrame() < 2 && <motion.p key="a" exit={{ opacity: 0 }} />}</AnimatePresence>,
  ExitWait: () => <AnimatePresence mode="wait"><motion.p key={useCurrentFrame() < 2 ? "a" : "b"} exit={{ opacity: 0 }} /></AnimatePresence>,
  ExitPop: () => <AnimatePresence mode="popLayout"><motion.p key={useCurrentFrame() < 2 ? "a" : "b"} exit={{ opacity: 0 }} /></AnimatePresence>,
  ExitOfParent: () => <AnimatePresence>{useCurrentFrame() < 2 && <motion.div key="a" exit="gone"><motion.p variants={{ gone: { opacity: 0 } }} /></motion.div>}</AnimatePresence>,
  ExitNever: () => <AnimatePresence><motion.p key="a" exit={{ opacity: 0 }}>{useCurrentFrame()}</motion.p></AnimatePresence>,
  InView: () => <motion.p whileInView={{ opacity: 1 }} />,
  Layout: () => <motion.p layout />,
  LayoutId: () => <motion.p layoutId="a" />,
  // The end has to be measured.
  Auto: () => <motion.p initial={{ height: 0 }} animate={{ height: "auto" }}>Text</motion.p>,
  // These two do nothing in a browser either.
  ExitAlone: () => <motion.p exit={{ opacity: 0 }} />,
  Static: () => <MotionConfig isStatic><motion.p layout whileInView={{ opacity: 1 }} /></MotionConfig>,
};
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={9} />)}</>);
