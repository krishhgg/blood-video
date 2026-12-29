import { motion as older } from "framer-motion";
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, motion, useAnimation } from "motion/react";
import * as m from "motion/react-m";
import { type CSSProperties, createElement, Fragment, type ReactNode, useEffect, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";

const Box = motion.create((props: { style?: CSSProperties; children?: ReactNode }) => <b style={props.style}>{props.children}</b>);
const V = { hidden: { opacity: 0 }, shown: { opacity: 1 } };
const BY_CUSTOM = { now: (value: number) => ({ opacity: value / 4 }) };
const loop = () => {
  const variants: Record<string, unknown> = { now: { opacity: 0.5 } };
  variants["self"] = variants;
  return variants as never;
};
/** The names come from the test, which has them from the list that it checks. */
let anew = (_: number): object => ({});
const Controls = ({ initial }: { initial: false | { opacity: number } }) => <motion.p initial={initial} animate={useAnimation()} />;

/** As data that arrives while the frame waits: 1 in the first render, and then 2. */
function useLate() {
  const [value, setValue] = useState(1);
  const [handle] = useState(() => delayRender("data"));
  useEffect(() => void setTimeout(() => (setValue(2), continueRender(handle)), 10), [handle]);
  return value;
}
const Late = ({ show }: { show: (value: number) => ReactNode }) => show(useLate());

/** Each one is a composition. `f` is the frame. */
const uses: Record<string, (f: number) => ReactNode> = {
  // Right in every frame, and without a report.
  "initial=false": (f) => <motion.p initial={false} animate={{ opacity: f / 30, x: f }} />,
  "initial=false in framer-motion": (f) => <older.p initial={false} animate={{ opacity: f / 30, x: f }} />,
  "initial=false in createElement": (f) => createElement(motion.p, { initial: false, animate: { opacity: f / 30, x: f } }),
  "initial=false in motion.create": (f) => <Box initial={false} animate={{ opacity: f / 30, x: f }} />,
  "initial=false and variants": (f) => <motion.p initial={false} animate="now" variants={{ now: { opacity: f / 30, x: f } }} />,
  style: (f) => <motion.p style={{ opacity: f / 30, x: f }} />,
  "style in LazyMotion": (f) => <LazyMotion features={domAnimation}><m.p style={{ opacity: f / 30, x: f }} /></LazyMotion>,
  "initial alone": (f) => <motion.p initial={{ opacity: f / 30, x: f }} />,
  "whileHover and whileTap": (f) => <motion.p whileHover={{ opacity: 0.1 }} whileTap={{ scale: 2 }} style={{ opacity: f / 30, x: f }} />,
  "a component that comes later": (f) => <><i />{f >= 15 && <motion.p style={{ opacity: f / 30, x: f }} />}</>,
  "late opacity": () => <Late show={(value) => <motion.p style={{ opacity: value / 4 }} />} />,
  "late, but shown only then": () => <Late show={(value) => value === 2 && <motion.p initial={false} animate={{ opacity: value / 4 }} />} />,
  "late, with equal values": () => <Late show={(value) => <motion.p title={`${value}`} initial={false} animate={{ opacity: [0.25, 0.5] }} style={{ x: 5 }} />} />,

  "late, and read anew": () => <Late show={(value) => <motion.p {...anew(value)}>{`text ${value}`}</motion.p>} />,
  "late, without a prototype": () => <Late show={() => <motion.p initial={false} animate={Object.assign(Object.create(null) as object, { opacity: 0.5 })} />} />,
  "late in isStatic": () => <MotionConfig isStatic><Late show={(value) => <motion.p style={{ x: value * 10 }} />} /></MotionConfig>,
  "animate in isStatic": () => <MotionConfig isStatic><motion.p initial={{ opacity: 0.3 }} animate={{ opacity: 1 }} /></MotionConfig>,
  "a child like its parent": (f) => <motion.div initial={false} animate="now"><motion.p variants={{ now: { opacity: f / 30, x: f } }} /></motion.div>,
  "a child with initial=false": (f) => <motion.div initial={false} animate="now"><motion.p initial={false} variants={{ now: { opacity: f / 30, x: f } }} /></motion.div>,
  "a child without that variant": (f) => <motion.div initial={false} animate="now"><motion.p initial={{ opacity: f / 30, x: f }} variants={{ other: { opacity: 0 } }} /></motion.div>,
  "a child with inherit=false": (f) => <motion.div initial={false} animate="now"><motion.p inherit={false} initial={{ opacity: f / 30, x: f }} variants={{ now: { opacity: 0 } }} /></motion.div>,

  // They move by real time.
  "initial and animate": () => <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} />,
  "in framer-motion": () => <older.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} />,
  "in createElement": () => createElement(motion.p, { initial: { opacity: 0 }, animate: { opacity: 1 } }),
  "in motion.create": () => <Box initial={{ opacity: 0 }} animate={{ opacity: 1 }} />,
  "in LazyMotion": () => <LazyMotion features={domAnimation}><m.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} /></LazyMotion>,
  "in MotionConfig": () => <MotionConfig reducedMotion="always"><motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} /></MotionConfig>,
  "duration 0": () => <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0 }} />,
  "animate alone": (f) => <motion.p animate={{ opacity: f / 30 }} />,
  "initial=true": () => <motion.p initial animate={{ opacity: 1 }} />,
  "variants on a child": () => <motion.div initial="hidden" animate="shown"><motion.b variants={V} /></motion.div>,
  "a child with its own initial": () => <motion.div initial={false} animate="shown"><motion.b initial={{ opacity: 0.2 }} variants={V} /></motion.div>,
  "a child with initial=true": () => <motion.div initial={false} animate={["shown"]}><motion.i><motion.b initial variants={V} /></motion.i></motion.div>,
  "controls": () => <Controls initial={{ opacity: 0 }} />,
  "controls with initial=false": () => <Controls initial={false} />,
  "first in AnimatePresence": () => <AnimatePresence initial={false}><motion.p key="a" initial={{ opacity: 0 }} animate={{ opacity: 1 }} /></AnimatePresence>,
  whileInView: () => <motion.p initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} />,
  exit: () => <AnimatePresence><motion.p key="a" exit={{ opacity: 0 }} /></AnimatePresence>,

  // They keep the first value of the frame.
  "late animate": () => <Late show={(value) => <motion.p initial={false} animate={{ opacity: value / 4 }} />} />,
  "late initial": () => <Late show={(value) => <motion.p initial={{ opacity: value / 4 }} />} />,
  "late initial=false": () => <Late show={(value) => <motion.p initial={value === 1 ? { opacity: 0.25 } : false} />} />,
  "late variants": () => <Late show={(value) => <motion.p initial={false} animate="now" variants={{ now: { opacity: value / 4 } }} />} />,
  "late variants on a child": () => <Late show={(value) => <motion.div initial={false} animate="now"><motion.b variants={{ now: { opacity: value / 4 } }} /></motion.div>} />,
  "late custom": () => <Late show={(value) => <motion.p initial={false} animate="now" custom={value} variants={BY_CUSTOM} />} />,
  "late transformTemplate": () => <Late show={(value) => <motion.p style={{ x: 5 }} transformTemplate={(_, all) => `${all} scale(${value})`} />} />,
  "late translateX": () => <Late show={(value) => <motion.p style={{ translateX: value * 10 }} />} />,
  "late pathRotation": () => <Late show={(value) => <motion.path style={{ pathRotation: value * 10 } as never} />} />,
  "late opacity with layout": () => <Late show={(value) => <motion.p layout style={{ opacity: value / 4 }} />} />,
  "late borderRadius with layoutId": () => <Late show={(value) => <motion.p layoutId="a" style={{ borderRadius: value }} />} />,
  "late unknown": () => <Late show={(value) => <motion.p {...{ "new-prop": value }} />} />,
  "late unknown style": () => <Late show={(value) => <motion.p style={{ newStyle: value } as never} />} />,
  "late loop": () => <Late show={() => <motion.p initial={false} animate="now" variants={loop()} />} />,
  "late x": () => <Late show={(value) => <motion.p style={{ x: value }} />} />,
  "late originX": () => <Late show={(value) => <motion.p style={{ originX: value / 4 }} />} />,

  // They are at their place at once.
  layout: (f) => <motion.p layout style={{ width: f }} />,
  layoutId: () => <motion.p layoutId="a" />,
};
const Use = ({ name, props = [], styles = [] }: { name: string; props?: string[]; styles?: string[] }) => {
  anew = (value) => ({ ...Object.fromEntries(props.map((prop) => [prop, `${prop} ${value}`])), style: Object.fromEntries(styles.map((style) => [style, `${style} ${value}`])) });
  return <Fragment>{uses[name]!(useCurrentFrame())}</Fragment>;
};

(globalThis as { marks?: unknown }).marks = [motion.p, older.p, m.p, Box].map((type) => Symbol.for("motionComponentSymbol") in (type as object));
registerRoot(() => Object.keys(uses).map((name, at) => <Composition key={name} id={`Use-${at}`} component={Use as never} defaultProps={{ name } as never} width={6} height={4} fps={30} durationInFrames={60} />));
