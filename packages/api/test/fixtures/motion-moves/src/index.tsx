// Ways in which `motion` moves something by itself. Each one is a composition of 60 frames.
import { useEffect, type ReactNode } from "react";
import { animate, motion, useMotionValue, useSpring, useTime, useTransform } from "motion/react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

const BOX = { position: "absolute", left: 20, top: 20, width: 40, height: 40, backgroundColor: "red" } as const;
const V = { hidden: { opacity: 0, y: 30 }, shown: { opacity: 1, y: 0 } };
const scenes: Record<string, () => ReactNode> = {
  // The value itself.
  Time: () => <motion.div style={{ ...BOX, x: useTransform(useTime(), [0, 2000], [0, 200]) }} />,
  SetValue: () => {
    const [x, frame] = [useMotionValue(0), useCurrentFrame()];
    useEffect(() => x.set(frame), [x, frame]);
    return <motion.div style={{ ...BOX, x }} />;
  },
  Tween: () => {
    const x = useMotionValue(0);
    useEffect(() => animate(x, 100, { duration: 1, ease: "easeInOut" }).stop, [x]);
    return <motion.div style={{ ...BOX, x }} />;
  },
  Springy: () => {
    const x = useMotionValue(0);
    useEffect(() => animate(x, 100, { type: "spring", stiffness: 120, damping: 14 }).stop, [x]);
    return <motion.div style={{ ...BOX, x }} />;
  },
  Defaults: () => {
    const x = useMotionValue(0);
    useEffect(() => animate(x, 100).stop, [x]);
    return <motion.div style={{ ...BOX, x }} />;
  },
  Later: () => {
    const x = useMotionValue(0);
    useEffect(() => animate(x, [0, 80, 20], { delay: 0.35, duration: 0.8, repeat: 1, repeatType: "reverse" }).stop, [x]);
    return <motion.div style={{ ...BOX, x, rotate: useTransform(x, (v) => v / 2) }} />;
  },
  Follows: () => {
    const x = useMotionValue(0);
    const y = useSpring(x, { stiffness: 100, damping: 20 });
    useEffect(() => { const id = setTimeout(() => x.set(120), 200); return () => clearTimeout(id); }, [x]);
    return <motion.div style={{ ...BOX, x, y }} />;
  },
  FrameStyle: () => <motion.div style={{ ...BOX, x: useCurrentFrame() * 2, opacity: useCurrentFrame() / 60 }} />,
  // The element.
  Enter: () => <motion.div style={BOX} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8 }} />,
  EnterDefaults: () => <motion.div style={BOX} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} />,
  Variants: () => <motion.div initial="hidden" animate="shown" transition={{ staggerChildren: 0.1 }}>{[0, 1, 2].map((i) => <motion.i key={i} variants={V} style={{ display: "block", height: 20, backgroundColor: "red" }} />)}</motion.div>,
  Loop: () => <motion.div style={BOX} animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: "linear" }} />,
};
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={320} height={180} fps={30} durationInFrames={60} />)}</>);
