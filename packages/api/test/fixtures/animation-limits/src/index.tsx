// Springs that go past their end, where CSS allows nothing below 0, and animations that begin in later frames. Compared with Chrome.
import { motion } from "motion/react";
import { type CSSProperties, type ReactNode } from "react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

const SPRING = { type: "spring", stiffness: 300, damping: 8 } as const;
const box: CSSProperties = { width: 40, height: 20, background: "#17414a" };
/** From the first value to the second one, on a spring that goes far past its end. */
const past = (from: Record<string, string | number>, to: Record<string, string | number>, style: CSSProperties = {}) => () => <motion.div initial={from} animate={to} transition={SPRING} style={{ ...box, ...style } as object} />;
const from = (first: number, Inside: () => ReactNode) => () => (useCurrentFrame() < first ? null : <Inside />);
const Loop = () => <motion.div initial={{ x: 0 }} animate={{ x: 300 }} transition={{ duration: 0.2, ease: "linear", repeat: Infinity }} style={box as object} />;

const scenes: Record<string, () => ReactNode> = {
  Circle: past({ clipPath: "circle(20px at 5px 5px)" }, { clipPath: "circle(0px at 5px 5px)" }),
  Inset: past({ clipPath: "inset(4px round 9px)" }, { clipPath: "inset(0px round 0px)" }),
  Blur: past({ filter: "blur(4px)" }, { filter: "blur(0px)" }),
  BlurHue: past({ filter: "blur(4px) hue-rotate(0deg)" }, { filter: "blur(0px) hue-rotate(90deg)" }),
  Gray: past({ filter: "grayscale(0)" }, { filter: "grayscale(1)" }),
  Width: past({ width: 40 }, { width: 0 }),
  Height: past({ height: 20 }, { height: 0 }),
  MaxWidth: past({ maxWidth: 40 }, { maxWidth: 0 }),
  Radius: past({ borderRadius: 10 }, { borderRadius: 0 }),
  Padding: past({ padding: 10 }, { padding: 0 }),
  PaddingLeft: past({ paddingLeft: 10 }, { paddingLeft: 0 }),
  Border: past({ borderWidth: 6 }, { borderWidth: 0 }, { borderStyle: "solid", borderColor: "#aa2020" }),
  Letters: past({ fontSize: "20px" }, { fontSize: "0px" }),
  Gap: past({ gap: 8 }, { gap: 0 }, { display: "flex" }),
  Left: past({ left: 20 }, { left: 0 }, { position: "absolute" }),
  Margin: past({ marginLeft: 20 }, { marginLeft: 0 }),
  Opacity: past({ opacity: 1 }, { opacity: 0 }),
  Loop4: from(4, Loop),
  Loop7: from(7, Loop),
  Loop16: from(16, Loop),
};
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={320} height={180} fps={30} durationInFrames={30} />)}</>);
