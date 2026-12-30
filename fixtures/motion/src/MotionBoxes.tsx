import { motion } from "motion/react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";

const box = { position: "absolute", top: 140, width: 80, height: 80 } as const;

/**
 * Four boxes of 80x80 that move by the frame only. In a browser, motion moves to a new value of `animate` by real time, and
 * reads `initial` only once. So the last two boxes have the frame as their key: each frame has a new box, which starts at its values.
 */
export const MotionBoxes = () => {
  const frame = useCurrentFrame();
  const to = (start: number, end: number) => interpolate(frame, [0, 59], [start, end]);
  return (
    <AbsoluteFill style={{ backgroundColor: "#101820" }}>
      <motion.div style={{ ...box, left: 40, backgroundColor: "#f2aa4c", y: to(-100, 100) }} />
      <motion.div style={{ ...box, left: 200, backgroundColor: "#5bc0be", rotate: to(0, 90), scale: to(0.5, 1.25) }} />
      <motion.div key={`animate ${frame}`} initial={false} animate={{ x: to(-20, 40), opacity: to(0.2, 1) }} style={{ ...box, left: 360, backgroundColor: "#e84855" }} />
      <motion.div key={`initial ${frame}`} initial={{ y: to(80, -80), rotate: to(-45, 0) }} style={{ ...box, left: 520, backgroundColor: "#c5d86d" }} />
    </AbsoluteFill>
  );
};
