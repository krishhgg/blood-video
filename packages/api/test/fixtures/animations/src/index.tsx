// Animations that a browser runs: what `motion` hands to it, and what a project hands to it by itself. Each one is a composition of 24 frames.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

const BOX = { position: "absolute", left: 10, top: 10, width: 40, height: 40, backgroundColor: "red" } as const;
/** `motion` with one start and one goal. */
const go = (props: object) => () => <motion.div style={BOX} {...props} />;
/** `motion` with a goal for each frame. The last one stays. */
const goals = (of: (frame: number) => object, transition?: object) => () => {
  const frame = useCurrentFrame();
  return <motion.div style={BOX} initial={false} animate={of(frame) as { x: number }} {...(transition ? { transition } : {})} />;
};
const at = (list: number[]) => (frame: number) => ({ x: list[Math.min(frame, list.length - 1)] });
const loop = { repeat: Infinity, duration: 0.2 };
const SPRINGS = {
  Spring: go({ initial: { x: 0 }, animate: { x: 100 } }),
  Stiff: go({ initial: { x: 0 }, animate: { x: 100 }, transition: { type: "spring", stiffness: 900, damping: 12 } }),
  Bounce: go({ initial: { opacity: 0, scale: 0.3 }, animate: { opacity: 1, scale: 1 }, transition: { type: "spring", bounce: 0.6, duration: 0.5 } }),
  Blur: go({ initial: { filter: "blur(10px)" }, animate: { filter: "blur(0px)" }, transition: { type: "spring", stiffness: 300, damping: 8 } }),
  NewGoal: goals(at([0, 100, 100, 100, 150])),
  NewGoals: goals(at([0, 35, 75, 145, 0, 35, 75, 145])),
  ThereAndBack: goals(at([0, 100, 100, 100, 100, 0])),
  TweenGoals: goals(at([0, 35, 75, 145, 0, 35, 75, 145]), { duration: 0.3, ease: "linear" }),
  FadeBack: goals((frame) => ({ opacity: frame < 2 || frame > 5 ? 0.2 : 0.9 })),
  TwoValues: goals((frame) => ({ x: frame < 1 ? 0 : 100, y: frame < 3 ? 0 : 50 })),
  Many: go({ initial: { x: 0, rotate: 0, scale: 1, width: 40 }, animate: { x: 100, rotate: 90, scale: 2, width: 80 } }),
  Clip: go({ initial: { clipPath: "inset(0 100% 0 0)" }, animate: { clipPath: "inset(0 0% 0 0)" } }),
  Transform: go({ initial: { transform: "translateX(0px) rotate(0deg)" }, animate: { transform: "translateX(100px) rotate(45deg)" } }),
  Late: go({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.1, duration: 0.25 } }),
  Pulse: go({ animate: { opacity: [0, 1, 0.3] }, transition: { ...loop, times: [0, 0.3, 1], ease: ["easeIn", "circOut"] } }),
  Mirror: go({ animate: { x: [0, 60] }, transition: { ...loop, repeatType: "mirror" } }),
  Reverse: go({ animate: { x: [0, 60], opacity: [0.2, 1] }, transition: { repeat: 2, duration: 0.15, repeatType: "reverse", repeatDelay: 0.05 } }),
};

type Start = (element: HTMLElement, say: (what: string) => void) => (() => void) | void;
/** A project that calls element.animate() itself. What it says is the text of the element. */
const own = (start: Start, style: object = {}) => () => {
  const ref = useRef<HTMLParagraphElement>(null);
  const [said, setSaid] = useState<string[]>([]);
  useEffect(() => start(ref.current!, (what) => setSaid((before) => [...before, what])), []);
  return <p ref={ref} style={{ ...BOX, ...style }}>{said.join(" ")}</p>;
};
const FADE = { opacity: [0.2, 0.8] };
const plain = (options: object | number, keyframes: object = FADE) => own((element) => void element.animate(keyframes as PropertyIndexedKeyframes, options));
const OWN = {
  AsNumber: plain(200),
  NoFill: plain({ duration: 200, delay: 100 }),
  Backwards: plain({ duration: 200, delay: 100, fill: "backwards" }),
  Forwards: plain({ duration: 200, delay: 100, fill: "forwards" }),
  NegativeDelay: plain({ duration: 400, delay: -150, fill: "both" }),
  Rounds: plain({ duration: 130, iterations: 2.5, fill: "both" }),
  Alternate: plain({ duration: 130, iterations: 3.5, direction: "alternate", fill: "both" }),
  AlternateReverse: plain({ duration: 130, iterations: 2, direction: "alternate-reverse", fill: "both" }),
  Backward: plain({ duration: 300, direction: "reverse", easing: "ease-in", fill: "both" }),
  Zero: plain({ duration: 0, fill: "both" }),
  NoRounds: plain({ duration: 200, iterations: 0, fill: "both" }),
  Offsets: plain({ duration: 500, fill: "both", easing: "ease-in-out" }, { opacity: [0, 1, 0.5], offset: [0, 0.2, 1], easing: ["ease-out", "cubic-bezier(0.3, 0, 0.7, 1.5)"] }),
  PastEnds: plain({ duration: 500, fill: "both", easing: "linear(0, 1.4, -0.3, 1)" }, { opacity: [0.2, 0.9], filter: ["blur(2px) brightness(0.5)", "blur(6px) brightness(1)"], transform: ["translate(0px, 10%) rotate(-10deg)", "translate(40px, 50%) rotate(20deg)"] }),
  TwoOfOne: own((element) => {
    element.animate({ opacity: [0, 0.5] }, { duration: 600, fill: "both" });
    const second = element.animate({ opacity: [1, 0.6] }, { duration: 200 });
    const id = setTimeout(() => second.cancel(), 150);
    return () => clearTimeout(id);
  }),
  StyleBelow: own((element) => {
    const one = element.animate(FADE, { duration: 1000, fill: "both" });
    const ids = [setTimeout(() => (element.style.opacity = "0.33"), 100), setTimeout(() => one.cancel(), 300)];
    return () => ids.forEach(clearTimeout);
  }, { opacity: 0.9 }),
  StartInPast: own((element) => {
    const one = new Animation(new KeyframeEffect(element, FADE, { duration: 400, fill: "both" }));
    one.startTime = performance.now() - 100;
  }),
  StartLater: own((element) => {
    const one = new Animation(new KeyframeEffect(element, FADE, { duration: 200, fill: "both" }));
    one.startTime = performance.now() + 200;
  }),
  FromTimer: own((element) => {
    const id = setTimeout(() => element.animate(FADE, { duration: 300, fill: "both" }), 130);
    return () => clearTimeout(id);
  }),
  Order: own((element, say) => {
    const one = element.animate(FADE, 100);
    one.startTime = performance.now();
    one.onfinish = () => (say("finish"), void Promise.resolve().then(() => say("job")));
    const two = element.animate(FADE, 90);
    two.startTime = performance.now();
    two.onfinish = () => say("earlier");
    const id = setTimeout(() => say("timer"), 100);
    return () => clearTimeout(id);
  }),
  Cancelled: own((element, say) => {
    const one = element.animate(FADE, { duration: 300, fill: "both" });
    one.oncancel = () => say("cancel");
    one.onfinish = () => say("finish");
    const id = setTimeout(() => (say(one.playState), one.cancel(), say(one.playState)), 100);
    return () => clearTimeout(id);
  }),
  Asked: own((element, say) => {
    const one = element.animate(FADE, { duration: 100, fill: "forwards" });
    one.startTime = performance.now();
    const ask = () => say(`${one.playState},${Math.round(one.currentTime as number)}`);
    const ids = [50, 150].map((time) => setTimeout(ask, time));
    return () => ids.forEach(clearTimeout);
  }),
  InLayoutEffect: () => {
    const ref = useRef<HTMLParagraphElement>(null);
    useLayoutEffect(() => void ref.current!.animate(FADE, { duration: 300, fill: "both" }), []);
    return <p ref={ref} style={BOX} />;
  },
};
/** Our recorder makes one picture for each frame of the video, and a browser more. So these two were asked of a page with Chrome's own clock. */
const BETWEEN = {
  BeforeFrame: own((element, say) => {
    element.animate(FADE, 103).onfinish = () => (say("first"), void Promise.resolve().then(() => say("job")));
    element.animate(FADE, 101).onfinish = () => say("second");
    let id = requestAnimationFrame(function next() {
      if (performance.now() >= 103) say("frame");
      else id = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(id);
  }),
  NextFrame: own((element) => {
    const id = setTimeout(() => element.animate(FADE, { duration: 300, fill: "both" }), 110);
    return () => clearTimeout(id);
  }),
};
const scenes: Record<string, () => ReactNode> = { ...SPRINGS, ...OWN, ...BETWEEN };
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={320} height={180} fps={30} durationInFrames={24} />)}</>);
