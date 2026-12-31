// Ways in which the place or the size of a `motion` component with `layout` changes, in frame 2.
import { memo, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

const box = { width: 20, height: 20, background: "#17414a" };
const late = () => useCurrentFrame() >= 2;
const Still = memo(() => <motion.p layout style={box} />);
/** Pushes what comes after it, and only this renders again. */
const Push = () => <div style={{ height: late() ? 40 : 10 }} />;
const Moving = () => <motion.p layout style={{ ...box, marginLeft: late() ? 40 : 0 }} />;
const Deep = ({ children }: { children: ReactNode }) => <div><div><div>{children}</div></div></div>;
const Pushed = memo(() => <Deep><Still /></Deep>);
function ByState() {
  const now = late();
  const [left, setLeft] = useState(0);
  useEffect(() => { if (now) setLeft(40); }, [now]);
  return <motion.p layout style={{ ...box, marginLeft: left }} />;
}
function ByRef() {
  const now = late();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (now) ref.current!.style.paddingLeft = "40px"; }, [now]);
  return <div ref={ref}><Pushed /></div>;
}

const scenes: Record<string, () => ReactNode> = {
  Own: () => <Moving />,
  Size: () => <motion.p layout style={{ ...box, width: late() ? 80 : 20 }} />,
  OnlyPosition: () => <motion.p layout="position" style={{ ...box, marginLeft: late() ? 40 : 0 }} />,
  OnlySize: () => <motion.p layout="size" style={{ ...box, width: late() ? 80 : 20 }} />,
  ParentOfSame: () => <div style={{ paddingLeft: late() ? 40 : 0 }}><motion.p layout style={box} /></div>,
  ParentOfStill: () => <div style={{ paddingLeft: late() ? 40 : 0 }}><Still /></div>,
  ParentOfPushed: () => <div style={{ paddingLeft: late() ? 40 : 0 }}><Pushed /></div>,
  Beside: () => <><Push /><Pushed /></>,
  BesideInGroup: () => <LayoutGroup><Push /><Pushed /></LayoutGroup>,
  BesideMoving: () => <><Push /><Pushed /><Moving /></>,
  ByState,
  ByRef,
  Order: () => <div>{(late() ? ["b", "a"] : ["a", "b"]).map((key) => <motion.p key={key} layout style={box} />)}</div>,
  // What is inside of a box that changes its size keeps its own form.
  Inside: () => <motion.p layout style={{ ...box, width: late() ? 80 : 20 }}><motion.span layout style={{ display: "block", width: 10, height: 10, background: "#aa2020" }} /></motion.p>,
  InsidePlain: () => <motion.p layout style={{ ...box, width: late() ? 80 : 20 }}><span style={{ display: "block", width: 10, height: 10, background: "#aa2020" }} /></motion.p>,
  Round: () => <motion.p layout style={{ ...box, width: late() ? 80 : 20, borderRadius: 6, boxShadow: "0px 4px 0px 0px #aa2020" }} />,
  Spring: () => <motion.p layout transition={{ type: "spring", stiffness: 350, damping: 40 }} style={{ ...box, marginLeft: late() ? 40 : 0 }} />,
  OwnTime: () => <motion.p layout transition={{ layout: { duration: 0.2, ease: "linear" } }} style={{ ...box, marginLeft: late() ? 40 : 0 }} />,
  // The place changes again while it is still on its way.
  Again: () => { const f = useCurrentFrame(); return <motion.p layout style={{ ...box, marginLeft: f >= 5 ? 0 : f >= 2 ? 40 : 0 }} />; },
  // As in a list whose newest item comes in on top.
  OnTop: () => <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><AnimatePresence>{(late() ? ["b", "a"] : ["a"]).map((key) => <motion.div key={key} layout initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1, originY: 0 }} transition={{ type: "spring", stiffness: 350, damping: 40 }} style={box} />)}</AnimatePresence></div>,
  Leaves: () => <div><AnimatePresence>{!late() && <motion.p key="a" style={box} />}</AnimatePresence><Pushed /></div>,
};
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={200} height={100} fps={30} durationInFrames={9} />)}</>);
