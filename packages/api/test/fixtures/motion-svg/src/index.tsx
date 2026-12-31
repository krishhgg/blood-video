// Attributes and styles of SVG elements that `motion` moves by itself. Each one is a composition of 24 frames.
import { useEffect, type ReactNode } from "react";
import { motion, useMotionValue, useTransform, animate } from "motion/react";
import { Composition, registerRoot } from "remotion";

const Svg = ({ children }: { children: ReactNode }) => <svg width={200} height={100} viewBox="0 0 200 100" fill="none">{children}</svg>;
const T = { duration: 0.6 };
const Stops = () => <><stop stopColor="red" /><stop offset="100%" stopColor="blue" /></>;
const scenes: Record<string, () => ReactNode> = {
  // As in a beam of light that runs along a path.
  Gradient: () => <Svg><motion.linearGradient id="g" gradientUnits="userSpaceOnUse" initial={{ x1: "0%", x2: "0%", y1: "0%", y2: "0%" }} animate={{ x1: ["10%", "110%"], x2: ["0%", "100%"], y1: ["0%", "0%"], y2: ["0%", "0%"] }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1], repeat: Infinity }}><Stops /></motion.linearGradient></Svg>,
  GradientNumbers: () => <Svg><motion.linearGradient id="g" gradientUnits="userSpaceOnUse" initial={{ x1: 0, y2: 10 }} animate={{ x1: 100, y2: 50 }} transition={T}><Stops /></motion.linearGradient></Svg>,
  Radial: () => <Svg><motion.radialGradient id="g" initial={{ cx: "10%", r: "20%", fx: 0.1 }} animate={{ cx: "90%", r: "60%", fx: 0.8 }} transition={T}><Stops /></motion.radialGradient></Svg>,
  Stop: () => <Svg><linearGradient id="g"><motion.stop initial={{ offset: "0%", stopColor: "#ff0000", stopOpacity: 0 }} animate={{ offset: "80%", stopColor: "#0000ff", stopOpacity: 1 }} transition={T} /></linearGradient></Svg>,
  Circle: () => <Svg><motion.circle cy={50} fill="red" initial={{ cx: 20, r: 5 }} animate={{ cx: 150, r: 30 }} transition={T} /></Svg>,
  CircleSpring: () => <Svg><motion.circle cx={50} cy={50} fill="red" initial={{ r: 0 }} animate={{ r: 30 }} transition={{ type: "spring", stiffness: 200, damping: 10 }} /></Svg>,
  Ellipse: () => <Svg><motion.ellipse cx={90} cy={50} fill="red" initial={{ rx: 5, ry: 30 }} animate={{ rx: 60, ry: 10 }} transition={T} /></Svg>,
  Rect: () => <Svg><motion.rect x={10} y={10} fill="#ff0000" initial={{ width: 10, height: 20, rx: 0 }} animate={{ width: 120, height: 60, rx: 8, fill: "#00ff00" }} transition={T} /></Svg>,
  RectAttr: () => <Svg><motion.rect width={20} height={20} fill="red" initial={{ attrX: 0, attrY: 10 }} animate={{ attrX: 100, attrY: 40 }} transition={T} /></Svg>,
  RectMoves: () => <Svg><motion.rect width={20} height={20} fill="red" initial={{ x: 0, opacity: 0.2 }} animate={{ x: 100, opacity: 1 }} transition={T} /></Svg>,
  RectTurns: () => <Svg><motion.rect x={40} y={20} width={20} height={20} fill="red" initial={{ rotate: 0, scale: 0.5 }} animate={{ rotate: 90, scale: 1 }} transition={T} /></Svg>,
  Line: () => <Svg><motion.line x1={10} y1={10} stroke="red" initial={{ x2: 10, y2: 10, strokeWidth: 1 }} animate={{ x2: 180, y2: 90, strokeWidth: 6 }} transition={T} /></Svg>,
  Dash: () => <Svg><motion.path d="M10 50 L190 50" stroke="red" strokeDasharray="180" initial={{ strokeDashoffset: 180, strokeOpacity: 0 }} animate={{ strokeDashoffset: 0, strokeOpacity: 1 }} transition={T} /></Svg>,
  PathLength: () => <Svg><motion.path d="M10 50 L190 50" stroke="red" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={T} /></Svg>,
  PathPart: () => <Svg><motion.path d="M10 50 L190 50" stroke="red" initial={{ pathLength: 0.2, pathOffset: 0, pathSpacing: 1 }} animate={{ pathLength: 0.5, pathOffset: 0.4 }} transition={T} /></Svg>,
  PathShape: () => <Svg><motion.path fill="red" initial={{ d: "M10 10 L50 10 L30 50 Z" }} animate={{ d: "M10 90 L150 90 L80 20 Z" }} transition={T} /></Svg>,
  Points: () => <Svg><motion.polygon fill="red" initial={{ points: "10,10 50,10 30,50" }} animate={{ points: "10,90 150,90 80,20" }} transition={T} /></Svg>,
  ViewBox: () => <motion.svg width={200} height={100} initial={{ viewBox: "0 0 100 50" }} animate={{ viewBox: "20 10 200 100" }} transition={T}><circle cx={50} cy={30} r={10} fill="red" /></motion.svg>,
  Value: () => {
    const at = useMotionValue(0);
    useEffect(() => animate(at, 100, { duration: 0.6, ease: "linear" }).stop, [at]);
    return <Svg><motion.circle cx={at} cy={50} r={useTransform(at, (v) => 5 + v / 10)} fill="red" /></Svg>;
  },
  Group: () => <Svg><motion.g initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={T}><rect width={20} height={20} fill="red" /></motion.g></Svg>,
  Blur: () => <Svg><filter id="f"><motion.feGaussianBlur initial={{ stdDeviation: 0 }} animate={{ stdDeviation: 5 }} transition={T} /></filter></Svg>,
  Words: () => <Svg><motion.text fill="red" initial={{ x: 0, letterSpacing: "0px", fontSize: 10 }} animate={{ x: 50, letterSpacing: "4px", fontSize: 20 }} transition={T}>Word</motion.text></Svg>,
};
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={320} height={180} fps={30} durationInFrames={24} />)}</>);
