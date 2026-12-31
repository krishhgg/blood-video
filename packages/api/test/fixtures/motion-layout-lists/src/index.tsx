// Lists whose newest item comes in on top. The numbers were drawn by chance.
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

const lists = [
  { gap: 7, width: 33, heights: [26, 17, 17, 17], at: [1, 3, 6], scale: 0.8, opacity: 0, top: true, move: { type: "spring", stiffness: 350, damping: 40 } },
  { gap: 0, width: 20, heights: [17, 20, 20, 20], at: [3, 4, 5], scale: 0.5, opacity: 0, top: true, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 10, width: 20, heights: [17, 17, 26, 17], at: [1, 3], scale: 0.8, opacity: 0.3, top: false, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 4, width: 71, heights: [17, 12, 12, 12], at: [1], scale: 0.2, opacity: 0, top: true, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 3, width: 20, heights: [26, 12, 17, 12], at: [2], scale: 0.5, opacity: 0, top: false, move: { type: "spring", stiffness: 350, damping: 40 } },
  { gap: 0, width: 20, heights: [17, 20, 12, 26], at: [1], scale: 0.2, opacity: 0.3, top: true, move: { type: "spring", stiffness: 200, damping: 14 } },
  { gap: 7, width: 20, heights: [17, 17, 12, 20], at: [4], scale: 0.8, opacity: 0, top: false, move: { type: "spring", stiffness: 200, damping: 14 } },
  { gap: 10, width: 71, heights: [20, 17, 12, 12], at: [3, 5], scale: 0.5, opacity: 0, top: true, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 7, width: 20, heights: [26, 20, 20, 20], at: [2], scale: 0, opacity: 0, top: true, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 10, width: 71, heights: [26, 12, 20, 17], at: [1, 5], scale: 0.2, opacity: 0, top: true, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 4, width: 20, heights: [26, 20, 26, 17], at: [3, 4], scale: 0.5, opacity: 0, top: false, move: { duration: 0.4, ease: "easeOut" } },
  { gap: 10, width: 48, heights: [20, 26, 20, 17], at: [2], scale: 0.5, opacity: 0, top: false, move: { type: "spring", stiffness: 200, damping: 14 } },
  { gap: 0, width: 33, heights: [20, 26, 26, 20], at: [1], scale: 0.8, opacity: 0, top: false, move: { duration: 0.4, ease: "easeOut" } },
  { gap: 3, width: 48, heights: [26, 17, 26, 20], at: [2], scale: 0.8, opacity: 0, top: false, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 3, width: 48, heights: [26, 20, 17, 17], at: [5, 6], scale: 0.5, opacity: 0, top: true, move: { type: "spring", stiffness: 600, damping: 30, mass: 1.5 } },
  { gap: 10, width: 48, heights: [12, 12, 12, 20], at: [3, 6], scale: 0.8, opacity: 0.3, top: false, move: { type: "spring", stiffness: 350, damping: 40 } },
  { gap: 7, width: 20, heights: [17, 20, 20, 20], at: [2, 3], scale: 0.8, opacity: 0, top: false, move: { duration: 0.4, ease: "easeOut" } },
  { gap: 10, width: 71, heights: [12, 26, 20, 26], at: [1, 2, 3], scale: 0.2, opacity: 0.3, top: true, move: { duration: 0.25, ease: "linear" } },
  { gap: 10, width: 48, heights: [17, 17, 20, 20], at: [1, 2, 6], scale: 0, opacity: 0.3, top: false, move: { type: "spring", stiffness: 200, damping: 14 } },
  { gap: 4, width: 71, heights: [26, 12, 17, 20], at: [5], scale: 0.8, opacity: 0, top: true, move: { duration: 0.4, ease: "easeOut" } },
] as const;
const colors = ["#17414a", "#aa2020", "#2a7a3c", "#6a4fb0"];

/** `at` has the frames in which another item comes. */
function List({ gap, width, heights, at, scale, opacity, top, move }: (typeof lists)[number]): ReactNode {
  const frame = useCurrentFrame();
  const count = 1 + at.filter((from) => frame >= from).length;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap, padding: 5 }}>
      <AnimatePresence>
        {heights.slice(0, count).map((height, i) => <motion.div key={i} layout initial={{ scale, opacity }} animate={{ scale: 1, opacity: 1, ...(top ? { originY: 0 } : {}) }} transition={move} style={{ width, height, background: colors[i]! }} />).reverse()}
      </AnimatePresence>
    </div>
  );
}
registerRoot(() => <>{lists.map((list, i) => <Composition key={i} id={`List${i + 1}`} component={() => <List {...list} />} width={200} height={100} fps={30} durationInFrames={9} />)}</>);
