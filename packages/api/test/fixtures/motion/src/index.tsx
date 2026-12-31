import { AnimatePresence as OlderPresence, motion as older } from "framer-motion";
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, motion, motionValue, useAnimation } from "motion/react";
import * as m from "motion/react-m";
import { type CSSProperties, createContext, createElement, Fragment, type ReactNode, useEffect, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";

const Box = motion.create((props: { style?: CSSProperties; children?: ReactNode }) => <b style={props.style}>{props.children}</b>);
/** Draws no element until it is shown. */
const Quiet = motion.create(({ shown, instead = null, style }: { shown: boolean; instead?: string | null; style?: CSSProperties }) => (shown ? <b style={style} /> : <>{instead}</>));
/** Three rounds: nothing, nothing, and then an element, with a new x in the second round only. */
function Twice({ value }: { value: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => void (value === 2 && setShown(true)), [value]);
  return <Quiet shown={shown} style={{ x: value }} />;
}
const LINES = [motionValue("M0 0"), motionValue("M1 1")];
const NUMBER = motionValue(0.5);
/** Counts its calls. */
const called: string[] = [];
(globalThis as { called?: unknown }).called = called;
let handlerNames: string[] = [];
const handlers = () => Object.fromEntries(handlerNames.map((name) => [name, () => void called.push(name)]));
/** As many projects find out that they run in a browser. */
function Again() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <motion.p onClick={() => {}} onUpdate={() => {}} style={{ opacity: 0.5, flexDirection: mounted ? "row" : "column" }} />;
}
const V = { hidden: { opacity: 0 }, shown: { opacity: 1 } };
/** Not of the packages, but with the same names. */
const Other = createContext<object | null>(null);
const NOT_LEAVING = { isPresent: false, onExitComplete: null };
/** Nobody but the project may read these. */
const refuses = () => {
  throw new Error("read");
};
const GETTERS = Object.defineProperties({}, Object.fromEntries(["isPresent", "onExitComplete", "isStatic", "reducedMotion"].map((name) => [name, { get: refuses, enumerable: true }])));
const CLOSED = new Proxy({}, { get: refuses, has: refuses, getPrototypeOf: refuses, getOwnPropertyDescriptor: refuses });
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
  "exit without AnimatePresence": (f) => <motion.p exit={{ opacity: 0 }} style={{ opacity: f / 30, x: f }} />,
  "exit in another context": (f) => <Other.Provider value={NOT_LEAVING}><motion.p exit={{ opacity: 0 }} style={{ opacity: f / 30, x: f }} /></Other.Provider>,
  "exit below a context with getters": (f) => <Other.Provider value={GETTERS}><motion.p exit={{ opacity: 0 }} style={{ opacity: f / 30, x: f }} /></Other.Provider>,
  "exit below a closed context": (f) => <Other.Provider value={CLOSED}><motion.p exit={{ opacity: 0 }} style={{ opacity: f / 30, x: f }} /></Other.Provider>,
  "exit beside AnimatePresence": (f) => <><AnimatePresence><i key="a" /></AnimatePresence><motion.p initial={false} animate="now" exit="hidden" variants={{ ...V, now: { opacity: f / 30, x: f } }} /></>,
  "a component that comes later": (f) => <><i />{f >= 15 && <motion.p style={{ opacity: f / 30, x: f }} />}</>,
  "late opacity": () => <Late show={(value) => <motion.p style={{ opacity: value / 4 }} />} />,
  "late, but shown only then": () => <Late show={(value) => value === 2 && <motion.p initial={false} animate={{ opacity: value / 4 }} />} />,
  "late, with equal values": () => <Late show={(value) => <motion.p title={`${value}`} initial={false} animate={{ opacity: [0.25, 0.5] }} style={{ x: 5 }} />} />,

  "late, and read anew": () => <Late show={(value) => <motion.p {...anew(value)}>{`text ${value}`}</motion.p>} />,
  "late, and read anew in svg": () => <Late show={(value) => <motion.svg {...anew(value)}>{`text ${value}`}</motion.svg>} />,
  "late, and read anew in path": () => <Late show={(value) => <motion.path {...anew(value)}>{`text ${value}`}</motion.path>} />,
  "late handlers": () => <Late show={() => <motion.p {...handlers()} initial={false} animate={{ opacity: 0.5 }} />} />,
  "rendered again without a wait": () => <Again />,
  "a component that draws nothing at first": (f) => <><i /><Quiet shown={f >= 15} style={{ opacity: f / 30, x: f }} /></>,
  "a component that draws only text at first": (f) => <><i /><Quiet shown={f >= 15} instead="text" style={{ opacity: f / 30, x: f }} /></>,
  "late, without a prototype": () => <Late show={() => <motion.p initial={false} animate={Object.assign(Object.create(null) as object, { opacity: 0.5 })} />} />,
  "late in isStatic": () => <MotionConfig isStatic><Late show={(value) => <motion.p style={{ x: value * 10 }} />} /></MotionConfig>,
  "animate in isStatic": () => <MotionConfig isStatic><motion.p initial={{ opacity: 0.3 }} animate={{ opacity: 1 }} /></MotionConfig>,
  "a child like its parent": (f) => <motion.div initial={false} animate="now"><motion.p variants={{ now: { opacity: f / 30, x: f } }} /></motion.div>,
  "a child with initial=false": (f) => <motion.div initial={false} animate="now"><motion.p initial={false} variants={{ now: { opacity: f / 30, x: f } }} /></motion.div>,
  "a child without that variant": (f) => <motion.div initial={false} animate="now"><motion.p initial={{ opacity: f / 30, x: f }} variants={{ other: { opacity: 0 } }} /></motion.div>,
  "a child with animate=false": (f) => <motion.div initial={false} animate="now"><motion.p animate={false} initial={{ opacity: f / 30, x: f }} variants={{ now: { opacity: 0 } }} /></motion.div>,
  "a child with a variant named like a method": (f) => <motion.div initial={false} animate="toString"><motion.p initial={{ opacity: f / 30, x: f }} variants={{ other: { opacity: 0 } }} /></motion.div>,
  "a child with inherit=false": (f) => <motion.div initial={false} animate="now"><motion.p inherit={false} initial={{ opacity: f / 30, x: f }} variants={{ now: { opacity: 0 } }} /></motion.div>,

  // They move by real time.
  "initial and animate": () => <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} />,
  "in framer-motion": () => <older.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} />,
  "in createElement": () => createElement(motion.p, { initial: { opacity: 0 }, animate: { opacity: 1 } }),
  "in motion.create": () => <Box initial={{ opacity: 0 }} animate={{ opacity: 1 }} />,
  "in LazyMotion": () => <LazyMotion features={domAnimation}><m.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} /></LazyMotion>,
  "in MotionConfig": () => <MotionConfig reducedMotion="always"><motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} /></MotionConfig>,
  "duration 0": () => <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0 }} />,
  "from -20 to 5": () => <motion.p initial={{ width: "1px", x: -20 }} animate={{ width: "9px", x: 5 }} />,
  "from 0 to 0 and 3 to 7": () => <motion.p initial={{ x: 0, y: 3 }} animate={{ x: 0, y: 7 }} />,
  "from a text": () => <motion.p initial={{ width: "1px" }} animate={{ width: 9 }} />,
  "animate alone": (f) => <motion.p animate={{ opacity: f / 30 }} />,
  "initial=true": () => <motion.p initial animate={{ opacity: 1 }} />,
  "variants on a child": () => <motion.div initial="hidden" animate="shown"><motion.b variants={V} /></motion.div>,
  "a child with its own initial": () => <motion.div initial={false} animate="shown"><motion.b initial={{ opacity: 0.2 }} variants={V} /></motion.div>,
  "a child with initial=true": () => <motion.div initial={false} animate={["shown"]}><motion.i><motion.b initial variants={V} /></motion.i></motion.div>,
  "a child with a named initial": () => <motion.div initial={false} animate="shown"><motion.b initial="hidden" variants={V} /></motion.div>,
  "a child with a named gesture": () => <motion.div initial={false} animate="shown"><motion.b {...{ whilePinch: "hidden" }} variants={V} /></motion.div>,
  "controls": () => <Controls initial={{ opacity: 0 }} />,
  "controls with initial=false": () => <Controls initial={false} />,
  "first in AnimatePresence": () => <AnimatePresence initial={false}><motion.p key="a" initial={{ opacity: 0 }} animate={{ opacity: 1 }} /></AnimatePresence>,
  whileInView: () => <motion.p initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} />,
  exit: () => <AnimatePresence><motion.p key="a" exit={{ opacity: 0 }} /></AnimatePresence>,
  "exit in framer-motion": () => <OlderPresence><older.p key="a" exit={{ opacity: 0 }} /></OlderPresence>,
  "exit in both": () => <AnimatePresence><Other.Provider key="a" value={NOT_LEAVING}><motion.p exit={{ opacity: 0 }} /></Other.Provider></AnimatePresence>,
  "exit in both, with getters": () => <AnimatePresence><Other.Provider key="a" value={GETTERS}><motion.p exit={{ opacity: 0 }} /></Other.Provider></AnimatePresence>,
  "exit deep inside": () => <AnimatePresence><div key="a"><motion.div><motion.p exit={{ opacity: 0 }} /></motion.div></div></AnimatePresence>,
  // In a browser, frame 20 may still show the first one. This frame alone has only the second, and nothing in it leaves.
  "exit when the key changes": (f) => <AnimatePresence><motion.p key={f < 10 ? "a" : "b"} exit={{ opacity: 0 }} /></AnimatePresence>,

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
  "late ref": () => <Late show={() => <motion.p ref={() => {}} />} />,
  "late d of useMotionValue": () => <Late show={(value) => <motion.path d={value === 1 ? LINES[0] : LINES[1]} />} />,
  "late opacity of useMotionValue": () => <Late show={(value) => <motion.p style={{ opacity: value === 1 ? 0.2 : NUMBER }} />} />,
  "late x after nothing": () => <Late show={(value) => <Quiet shown={value === 2} style={{ x: value }} />} />,
  "late x after text": () => <Late show={(value) => <Quiet shown={value === 2} instead="text" style={{ x: value }} />} />,
  "late x after nothing twice": () => <Late show={(value) => <Twice value={value} />} />,
  "late onClick that is text": () => <Late show={(value) => <motion.p {...{ onClick: `${value}` as never }} />} />,
  "late unknown": () => <Late show={(value) => <motion.p {...{ "new-prop": value }} />} />,
  "late unknown style": () => <Late show={(value) => <motion.p style={{ newStyle: value } as never} />} />,
  "late loop": () => <Late show={() => <motion.p initial={false} animate="now" variants={loop()} />} />,
  "late x": () => <Late show={(value) => <motion.p style={{ x: value }} />} />,
  "late originX": () => <Late show={(value) => <motion.p style={{ originX: value / 4 }} />} />,

  // They are at their place at once.
  layout: (f) => <motion.p layout style={{ width: f }} />,
  layoutId: () => <motion.p layoutId="a" />,
};
const Use = ({ name, props = [], styles = [], on = [] }: { name: string; props?: string[]; styles?: string[]; on?: string[] }) => {
  handlerNames = on;
  anew = (value) => ({ ...Object.fromEntries(props.map((prop) => [prop, `${prop} ${value}`])), style: Object.fromEntries(styles.map((style) => [style, `${style} ${value}`])) });
  return <Fragment>{uses[name]!(useCurrentFrame())}</Fragment>;
};

(globalThis as { marks?: unknown }).marks = [motion.p, older.p, m.p, Box].map((type) => Symbol.for("motionComponentSymbol") in (type as object));
registerRoot(() => Object.keys(uses).map((name, at) => <Composition key={name} id={`Use-${at}`} component={Use as never} defaultProps={{ name } as never} width={6} height={4} fps={30} durationInFrames={60} />));
